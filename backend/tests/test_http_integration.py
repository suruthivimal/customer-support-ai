import os
import unittest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.knowledge_base import MAX_UPLOAD_BYTES
from app.core.config import AUTH_COOKIE_NAME, CORS_ORIGINS
from app.core.rate_limit import SlidingWindowRateLimiter, login_rate_limiter
from app.core.security import hash_password
from app.database import Base, get_db
from app.main import app
from app.models.customer import Customer
from app.models.ticket import Ticket, TicketPriority, TicketStatus
from app.models.user import User


class TestHTTPIntegration(unittest.TestCase):
    """
    End-to-end FastAPI TestClient HTTP tests.

    Uses TEST_DATABASE_URL (e.g., PostgreSQL in CI or local Postgres test DB)
    when set, and falls back to an isolated SQLite StaticPool DB otherwise.
    """

    @classmethod
    def setUpClass(cls):
        test_db_url = os.getenv("TEST_DATABASE_URL", "").strip()
        if test_db_url:
            cls.engine = create_engine(test_db_url, pool_pre_ping=True)
            cls.using_postgres = cls.engine.dialect.name == "postgresql"
        else:
            cls.engine = create_engine(
                "sqlite:///:memory:",
                connect_args={"check_same_thread": False},
                poolclass=StaticPool,
            )
            cls.using_postgres = False

        cls.SessionLocal = sessionmaker(
            bind=cls.engine,
            autoflush=False,
            expire_on_commit=False,
        )

    @classmethod
    def tearDownClass(cls):
        cls.engine.dispose()

    def setUp(self):
        Base.metadata.drop_all(bind=self.engine)
        Base.metadata.create_all(bind=self.engine)
        login_rate_limiter.reset()

        def override_get_db():
            db = self.SessionLocal()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        self.client = TestClient(app)

        # Seed an admin user for staff HTTP workflows
        with self.SessionLocal() as db:
            admin = User(
                full_name="HTTP Admin",
                email="http_admin@example.com",
                hashed_password=hash_password("AdminPassword123!"),
                role="admin",
                is_active=True,
                customer_id=None,
            )
            db.add(admin)
            db.commit()

    def tearDown(self):
        self.client.close()
        app.dependency_overrides.clear()
        login_rate_limiter.reset()
        Base.metadata.drop_all(bind=self.engine)

    def test_cors_and_health(self):
        origin = CORS_ORIGINS[0]
        res = self.client.get("/health", headers={"Origin": origin})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.headers.get("access-control-allow-origin"), origin)
        self.assertEqual(res.headers.get("access-control-allow-credentials"), "true")

        bad_res = self.client.get(
            "/health", headers={"Origin": "https://evil.example.com"}
        )
        self.assertEqual(bad_res.status_code, 200)
        self.assertIsNone(bad_res.headers.get("access-control-allow-origin"))

    def test_register_cookie_auth_logout_and_validation(self):
        # Pydantic rejects short passwords with 422
        invalid = self.client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Bad User",
                "email": "bad@example.com",
                "password": "short",
            },
        )
        self.assertEqual(invalid.status_code, 422)

        # Register customer (201) and duplicate returns 409
        payload = {
            "full_name": "Alice HTTP",
            "email": "alice_http@example.com",
            "password": "StrongPassword123!",
        }
        reg = self.client.post("/api/v1/auth/register", json=payload)
        self.assertEqual(reg.status_code, 201)
        dup = self.client.post("/api/v1/auth/register", json=payload)
        self.assertEqual(dup.status_code, 409)

        # Wrong password returns 401
        bad_login = self.client.post(
            "/api/v1/auth/token",
            data={"username": "alice_http@example.com", "password": "WrongPassword123!"},
        )
        self.assertEqual(bad_login.status_code, 401)

        # Valid OAuth2 form login sets HttpOnly cookie and returns bearer token
        login_res = self.client.post(
            "/api/v1/auth/token",
            data={"username": "alice_http@example.com", "password": "StrongPassword123!"},
        )
        self.assertEqual(login_res.status_code, 200)
        body = login_res.json()
        self.assertEqual(body["token_type"], "bearer")
        set_cookie_header = login_res.headers.get("set-cookie", "")
        self.assertIn(f"{AUTH_COOKIE_NAME}=", set_cookie_header)
        self.assertIn("HttpOnly", set_cookie_header)

        # Cookie-authenticated /me works without Authorization header
        me_res = self.client.get("/api/v1/auth/me")
        self.assertEqual(me_res.status_code, 200)
        self.assertEqual(me_res.json()["email"], "alice_http@example.com")

        # Customer receives 403 on staff endpoints
        self.assertEqual(self.client.get("/api/v1/customers/").status_code, 403)
        self.assertEqual(
            self.client.get("/api/v1/tickets/review-queue").status_code, 403
        )
        self.assertEqual(
            self.client.get("/api/v1/analytics/tickets").status_code, 403
        )

        # Logout clears cookie and subsequent /me returns 401
        logout_res = self.client.post("/api/v1/auth/logout")
        self.assertEqual(logout_res.status_code, 200)
        self.assertEqual(self.client.get("/api/v1/auth/me").status_code, 401)

    def test_login_rate_limiter_returns_429(self):
        strict_limiter = SlidingWindowRateLimiter(max_attempts=3, window_seconds=60)
        orig_max = login_rate_limiter.max_attempts
        orig_window = login_rate_limiter.window_seconds
        try:
            login_rate_limiter.max_attempts = strict_limiter.max_attempts
            login_rate_limiter.window_seconds = strict_limiter.window_seconds
            login_rate_limiter.reset()

            for _ in range(3):
                r = self.client.post(
                    "/api/v1/auth/token",
                    data={"username": "nobody@example.com", "password": "WrongPassword123!"},
                )
                self.assertEqual(r.status_code, 401)

            blocked = self.client.post(
                "/api/v1/auth/token",
                data={"username": "nobody@example.com", "password": "WrongPassword123!"},
            )
            self.assertEqual(blocked.status_code, 429)
            self.assertIn("retry-after", blocked.headers)
        finally:
            login_rate_limiter.max_attempts = orig_max
            login_rate_limiter.window_seconds = orig_window
            login_rate_limiter.reset()

    def test_staff_customers_pagination_review_queue_analytics_and_upload_limit(self):
        # Sign in as admin via OAuth2 form
        login_res = self.client.post(
            "/api/v1/auth/token",
            data={"username": "http_admin@example.com", "password": "AdminPassword123!"},
        )
        self.assertEqual(login_res.status_code, 200)

        # Create 3 customers and test skip/limit/search pagination
        created_ids = []
        for idx, (name, email) in enumerate(
            [
                ("Alice One", "one@example.com"),
                ("Bob Two", "two@example.com"),
                ("Carol Three", "three@example.com"),
            ],
            start=1,
        ):
            r = self.client.post(
                "/api/v1/customers/",
                json={"full_name": name, "email": email},
            )
            self.assertEqual(r.status_code, 201)
            created_ids.append(r.json()["id"])

        p1 = self.client.get("/api/v1/customers/?skip=0&limit=2")
        p2 = self.client.get("/api/v1/customers/?skip=2&limit=2")
        self.assertEqual(p1.status_code, 200)
        self.assertEqual([c["id"] for c in p1.json()], created_ids[:2])
        self.assertEqual([c["id"] for c in p2.json()], created_ids[2:])

        search_res = self.client.get("/api/v1/customers/?search=carol")
        self.assertEqual(search_res.status_code, 200)
        self.assertEqual([c["id"] for c in search_res.json()], [created_ids[2]])

        # Create tickets over HTTP (exercises ML classifier, sentiment, priority, SLA)
        t_low = self.client.post(
            "/api/v1/tickets/",
            json={
                "title": "Question about shipping options",
                "description": "Could you share your standard delivery timeline?",
                "customer_id": created_ids[0],
            },
        )
        t_urgent = self.client.post(
            "/api/v1/tickets/",
            json={
                "title": "URGENT: double charge on my card",
                "description": "My card was charged twice and I need immediate help!",
                "customer_id": created_ids[1],
            },
        )
        self.assertEqual(t_low.status_code, 201)
        self.assertEqual(t_urgent.status_code, 201)

        # Ensure both appear in review queue to verify priority ordering via HTTP
        with self.SessionLocal() as db:
            low_row = db.get(Ticket, t_low.json()["id"])
            urgent_row = db.get(Ticket, t_urgent.json()["id"])
            low_row.priority = TicketPriority.LOW
            low_row.needs_review = True
            urgent_row.priority = TicketPriority.URGENT
            urgent_row.needs_review = True
            db.commit()

        queue_res = self.client.get("/api/v1/tickets/review-queue")
        self.assertEqual(queue_res.status_code, 200)
        queue_ids = [t["id"] for t in queue_res.json()]
        self.assertEqual(queue_ids, [t_urgent.json()["id"], t_low.json()["id"]])

        # Analytics endpoint works via HTTP
        analytics_res = self.client.get("/api/v1/analytics/tickets")
        self.assertEqual(analytics_res.status_code, 200)
        analytics_data = analytics_res.json()
        self.assertEqual(analytics_data["total_tickets"], 2)
        self.assertEqual(analytics_data["needs_review_count"], 2)

        # Oversized Knowledge Base upload returns 413 Payload Too Large over HTTP
        oversized = self.client.post(
            "/api/v1/knowledge-base/documents",
            data={"title": "Too Big Policy"},
            files={
                "file": (
                    "huge.txt",
                    b"a" * (MAX_UPLOAD_BYTES + 1),
                    "text/plain",
                )
            },
        )
        self.assertEqual(oversized.status_code, 413)
