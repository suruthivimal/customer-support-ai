import unittest
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api.analytics import get_ticket_analytics
from app.api.predictions import classify_message
from app.api.tickets import (
    create_ticket,
    get_review_queue,
    get_ticket,
    get_tickets,
    review_ticket,
    update_ticket,
)
from app.database import Base
from app.models.customer import Customer
from app.models.ticket import TicketPriority, TicketStatus
from app.models.user import User
from app.schemas.prediction import PredictionRequest
from app.schemas.ticket import TicketCreate, TicketReviewRequest, TicketUpdate


class TestTicketsAndAnalytics(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        self.Session = sessionmaker(
            bind=self.engine, autoflush=False, expire_on_commit=False
        )
        Base.metadata.create_all(bind=self.engine)
        self.db = self.Session()

        self.c1 = Customer(full_name="Customer One", email="c1@example.com")
        self.c2 = Customer(full_name="Customer Two", email="c2@example.com")
        self.db.add_all([self.c1, self.c2])
        self.db.flush()

        self.customer_user = User(
            full_name="Customer One",
            email="c1@example.com",
            hashed_password="x",
            role="customer",
            is_active=True,
            customer_id=self.c1.id,
        )
        self.agent_user = User(
            full_name="Agent User",
            email="agent@example.com",
            hashed_password="x",
            role="agent",
            is_active=True,
            customer_id=None,
        )
        self.db.add_all([self.customer_user, self.agent_user])
        self.db.commit()
        self.db.refresh(self.customer_user)
        self.db.refresh(self.agent_user)

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_classify_message_includes_sentiment(self):
        resp = classify_message(
            PredictionRequest(message="I am very disappointed with my order refund delay!"),
            current_user=self.customer_user,
        )
        self.assertIn(resp["sentiment"], ("positive", "neutral", "negative"))
        self.assertIn("predicted_intent", resp)
        self.assertIn("predicted_category", resp)
        self.assertIn("needs_review", resp)

    def test_ticket_lifecycle_sla_review_and_analytics(self):
        # Customer cannot create a ticket for another customer
        with self.assertRaises(HTTPException) as ctx:
            create_ticket(
                TicketCreate(
                    title="Cannot access account",
                    description="Trying to file a ticket for someone else.",
                    customer_id=self.c2.id,
                ),
                current_user=self.customer_user,
                db=self.db,
            )
        self.assertEqual(ctx.exception.status_code, 403)

        # Customer creates own ticket
        t1 = create_ticket(
            TicketCreate(
                title="URGENT: payment failed",
                description="I am very disappointed because my card failed and money was deducted.",
            ),
            current_user=self.customer_user,
            db=self.db,
        )
        self.assertEqual(t1.customer_id, self.c1.id)
        self.assertEqual(t1.priority, TicketPriority.URGENT)
        self.assertIsNotNone(t1.first_response_due_at)
        self.assertIsNotNone(t1.resolution_due_at)
        self.assertIn(t1.sentiment, ("positive", "neutral", "negative"))

        # Staff creates a second ticket for c2
        t2 = create_ticket(
            TicketCreate(
                title="Ambiguous help question",
                description="Could you possibly help me check something about my options?",
                customer_id=self.c2.id,
            ),
            current_user=self.agent_user,
            db=self.db,
        )

        # Customer only sees their own ticket
        cust_tickets = get_tickets(
            current_user=self.customer_user,
            search=None,
            status=None,
            priority=None,
            category=None,
            sentiment=None,
            needs_review=None,
            skip=0,
            limit=20,
            db=self.db,
        )
        self.assertEqual([t.id for t in cust_tickets], [t1.id])

        with self.assertRaises(HTTPException) as hidden_ctx:
            get_ticket(t2.id, current_user=self.customer_user, db=self.db)
        self.assertEqual(hidden_ctx.exception.status_code, 404)

        # Sentiment filter works
        filtered = get_tickets(
            current_user=self.agent_user,
            search=None,
            status=None,
            priority=None,
            category=None,
            sentiment=t1.sentiment,
            needs_review=None,
            skip=0,
            limit=20,
            db=self.db,
        )
        self.assertIn(t1.id, [t.id for t in filtered])

        # Direct OPEN -> RESOLVED stamps both first_responded_at and resolved_at
        # and priority change recalculates SLA deadlines
        old_res_due = t1.resolution_due_at
        updated = update_ticket(
            t1.id,
            TicketUpdate(status=TicketStatus.RESOLVED, priority=TicketPriority.LOW),
            current_user=self.agent_user,
            db=self.db,
        )
        self.assertIsNotNone(updated.first_responded_at)
        self.assertIsNotNone(updated.resolved_at)
        self.assertNotEqual(updated.resolution_due_at, old_res_due)

        # Force needs_review=True on t2 and exercise review queue + review submission
        t2.needs_review = True
        self.db.commit()
        queue = get_review_queue(skip=0, limit=20, db=self.db, current_user=self.agent_user)
        self.assertIn(t2.id, [t.id for t in queue])

        # Verify review-queue ordering: highest priority first, then oldest first
        t_low_old = create_ticket(
            TicketCreate(
                title="Low priority older question",
                description="Just wondering about shipping options.",
                customer_id=self.c1.id,
            ),
            current_user=self.agent_user,
            db=self.db,
        )
        t_urgent_new = create_ticket(
            TicketCreate(
                title="URGENT: double charge on card",
                description="My card was charged twice right now!",
                customer_id=self.c1.id,
            ),
            current_user=self.agent_user,
            db=self.db,
        )
        t_urgent_old = create_ticket(
            TicketCreate(
                title="URGENT: account locked",
                description="Unauthorized login detected on my account.",
                customer_id=self.c2.id,
            ),
            current_user=self.agent_user,
            db=self.db,
        )
        now = datetime.now(timezone.utc)
        t_low_old.priority = TicketPriority.LOW
        t_low_old.needs_review = True
        t_low_old.created_at = now - timedelta(hours=5)

        t_urgent_old.priority = TicketPriority.URGENT
        t_urgent_old.needs_review = True
        t_urgent_old.created_at = now - timedelta(hours=3)

        t_urgent_new.priority = TicketPriority.URGENT
        t_urgent_new.needs_review = True
        t_urgent_new.created_at = now - timedelta(minutes=10)

        t2.priority = TicketPriority.MEDIUM
        t2.created_at = now - timedelta(hours=1)
        t1.needs_review = False
        self.db.commit()

        ordered_queue = get_review_queue(
            skip=0, limit=20, db=self.db, current_user=self.agent_user
        )
        self.assertEqual(
            [t.id for t in ordered_queue],
            [t_urgent_old.id, t_urgent_new.id, t2.id, t_low_old.id],
        )

        # Staff can filter tickets by customer_id
        c2_tickets = get_tickets(
            current_user=self.agent_user,
            search=None,
            status=None,
            priority=None,
            category=None,
            sentiment=None,
            needs_review=None,
            customer_id=self.c2.id,
            skip=0,
            limit=20,
            db=self.db,
        )
        self.assertEqual({t.customer_id for t in c2_tickets}, {self.c2.id})

        # Clean up extra tickets from review queue test before analytics count check
        for extra in (t_low_old, t_urgent_new, t_urgent_old):
            self.db.delete(extra)
        self.db.commit()

        reviewed = review_ticket(
            t2.id,
            TicketReviewRequest(
                category="payment",
                reviewed_intent="payment_issue",
                review_notes="Clarified by agent.",
            ),
            current_user=self.agent_user,
            db=self.db,
        )
        self.assertTrue(reviewed.is_reviewed)
        self.assertFalse(reviewed.needs_review)
        self.assertEqual(reviewed.category, "PAYMENT")

        with self.assertRaises(HTTPException) as dup_rev:
            review_ticket(
                t2.id,
                TicketReviewRequest(category="ORDER"),
                current_user=self.agent_user,
                db=self.db,
            )
        self.assertEqual(dup_rev.exception.status_code, 409)

        # Analytics includes sentiment_counts and sla_counts
        analytics = get_ticket_analytics(db=self.db, current_user=self.agent_user)
        self.assertEqual(analytics["total_tickets"], 2)
        self.assertIn("sentiment_counts", analytics)
        self.assertIn("sla_counts", analytics)
        self.assertEqual(sum(analytics["sla_counts"].values()), 2)
