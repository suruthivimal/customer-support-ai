import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from app.models.ticket import TicketPriority, TicketStatus
from app.services.priority_engine import assess_priority, predict_priority
from app.services.sla_engine import calculate_sla_deadlines, evaluate_ticket_sla
from ml.src.sentiment_predictor import predict_sentiment


class TestPriorityAndSLA(unittest.TestCase):
    def test_priority_rules_and_ml_signals(self):
        cases = [
            (("Help", "My account was hacked yesterday"), {}, TicketPriority.URGENT),
            (("URGENT: payment failed", "Card declined at checkout"), {}, TicketPriority.URGENT),
            (("Payment failed", "Card declined, not urgent at all"), {}, TicketPriority.HIGH),
            (("Billing issue", "I was billed twice for the same purchase"), {}, TicketPriority.HIGH),
            (
                ("Refund status", "Still waiting for my refund from 5 days ago"),
                {"sentiment": "negative", "category": "REFUND"},
                TicketPriority.HIGH,
            ),
            (
                ("Payment trouble", "My card keeps getting rejected"),
                {"sentiment": "negative", "intent": "payment_issue"},
                TicketPriority.HIGH,
            ),
            (
                ("Payment options", "What payment methods do you support?"),
                {"sentiment": "neutral", "intent": "check_payment_methods"},
                TicketPriority.LOW,
            ),
            (("General question", "Just curious how does this work, no rush"), {}, TicketPriority.LOW),
            (
                ("Shipping address", "Please update my delivery address for order 123"),
                {"sentiment": "neutral", "category": "SHIPPING"},
                TicketPriority.MEDIUM,
            ),
        ]

        for args, kwargs, expected in cases:
            assessed = assess_priority(*args, **kwargs)
            self.assertEqual(assessed["priority"], expected)
            self.assertTrue(len(assessed["reasons"]) >= 1)
            self.assertEqual(predict_priority(*args, **kwargs), expected)

    def test_calculate_sla_deadlines(self):
        created = datetime(2026, 12, 6, 10, 0, tzinfo=timezone.utc)
        urgent = calculate_sla_deadlines(TicketPriority.URGENT, created)
        self.assertEqual(urgent["first_response_due_at"], created + timedelta(minutes=15))
        self.assertEqual(urgent["resolution_due_at"], created + timedelta(hours=4))

        with self.assertRaises(ValueError):
            calculate_sla_deadlines(TicketPriority.LOW, datetime(2026, 12, 6, 10, 0))

    def test_evaluate_ticket_sla(self):
        base = datetime(2026, 12, 6, 10, 0, tzinfo=timezone.utc)
        on_track = SimpleNamespace(
            first_response_due_at=base + timedelta(hours=1),
            first_responded_at=None,
            resolution_due_at=base + timedelta(hours=8),
            resolved_at=None,
            status=TicketStatus.OPEN,
        )
        self.assertEqual(
            evaluate_ticket_sla(on_track, now=base + timedelta(minutes=30))["overall"],
            "on_track",
        )
        self.assertEqual(
            evaluate_ticket_sla(on_track, now=base + timedelta(hours=2))["overall"],
            "breached",
        )

        met = SimpleNamespace(
            first_response_due_at=base + timedelta(hours=1),
            first_responded_at=base + timedelta(minutes=20),
            resolution_due_at=base + timedelta(hours=8),
            resolved_at=base + timedelta(hours=3),
            status=TicketStatus.RESOLVED,
        )
        self.assertEqual(
            evaluate_ticket_sla(met, now=base + timedelta(hours=12))["overall"],
            "met",
        )

    def test_transformer_sentiment_on_support_messages(self):
        self.assertEqual(
            predict_sentiment("Thank you so much for resolving my issue quickly!")["sentiment"],
            "positive",
        )
        self.assertEqual(
            predict_sentiment("What payment methods do you accept on your store?")["sentiment"],
            "neutral",
        )
        self.assertEqual(
            predict_sentiment(
                "Could you please help? I was charged twice and still have not received my refund."
            )["sentiment"],
            "negative",
        )
