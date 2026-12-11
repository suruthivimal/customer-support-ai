import unittest
from types import SimpleNamespace

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api.auth import login, register_user
from app.api.customers import create_customer, get_customer, get_customers
from app.core.dependencies import require_roles
from app.core.security import hash_password, verify_password
from app.database import Base
from app.models.customer import Customer
from app.models.user import User
from app.schemas.auth import UserRegister
from app.schemas.customer import CustomerCreate


class TestAuthAndRBAC(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        self.Session = sessionmaker(
            bind=self.engine, autoflush=False, expire_on_commit=False
        )
        Base.metadata.create_all(bind=self.engine)
        self.db = self.Session()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_register_and_login_customer(self):
        payload = UserRegister(
            full_name="Alice Customer",
            email="Alice@Example.com",
            password="StrongPassword123!",
        )
        user = register_user(user_data=payload, db=self.db)
        self.assertEqual(user.email, "alice@example.com")
        self.assertEqual(user.role, "customer")
        self.assertIsNotNone(user.customer_id)
        self.assertTrue(verify_password("StrongPassword123!", user.hashed_password))

        # Duplicate registration fails with 409
        with self.assertRaises(HTTPException) as ctx:
            register_user(user_data=payload, db=self.db)
        self.assertEqual(ctx.exception.status_code, 409)

        # Valid login returns bearer token
        token_resp = login(
            form_data=SimpleNamespace(
                username="ALICE@example.com", password="StrongPassword123!"
            ),
            db=self.db,
        )
        self.assertEqual(token_resp["token_type"], "bearer")
        self.assertTrue(len(token_resp["access_token"]) > 20)

        # Invalid password fails with 401
        with self.assertRaises(HTTPException) as bad_ctx:
            login(
                form_data=SimpleNamespace(
                    username="alice@example.com", password="WrongPassword123!"
                ),
                db=self.db,
            )
        self.assertEqual(bad_ctx.exception.status_code, 401)

    def test_inactive_user_cannot_login(self):
        user = User(
            full_name="Inactive User",
            email="inactive@example.com",
            hashed_password=hash_password("StrongPassword123!"),
            role="agent",
            is_active=False,
            customer_id=None,
        )
        self.db.add(user)
        self.db.commit()

        with self.assertRaises(HTTPException) as ctx:
            login(
                form_data=SimpleNamespace(
                    username="inactive@example.com", password="StrongPassword123!"
                ),
                db=self.db,
            )
        self.assertEqual(ctx.exception.status_code, 403)

    def test_require_roles_and_customer_endpoints(self):
        checker = require_roles("admin", "agent")
        admin = User(
            full_name="Admin",
            email="admin@example.com",
            hashed_password="x",
            role="admin",
            is_active=True,
        )
        customer_user = User(
            full_name="Cust",
            email="cust@example.com",
            hashed_password="x",
            role="customer",
            is_active=True,
        )
        self.assertIs(checker(admin), admin)
        with self.assertRaises(HTTPException) as ctx:
            checker(customer_user)
        self.assertEqual(ctx.exception.status_code, 403)

        created = create_customer(
            customer_data=CustomerCreate(
                full_name="Bob Buyer", email="Bob@Example.com"
            ),
            db=self.db,
        )
        self.assertEqual(created.email, "bob@example.com")
        self.assertEqual(len(get_customers(db=self.db)), 1)
        self.assertEqual(get_customer(created.id, db=self.db).id, created.id)

        with self.assertRaises(HTTPException) as dup_ctx:
            create_customer(
                customer_data=CustomerCreate(
                    full_name="Bob Dup", email="bob@example.com"
                ),
                db=self.db,
            )
        self.assertEqual(dup_ctx.exception.status_code, 409)

        # Pagination and search on get_customers
        c2 = create_customer(
            customer_data=CustomerCreate(
                full_name="Carol Support", email="carol@example.com"
            ),
            db=self.db,
        )
        c3 = create_customer(
            customer_data=CustomerCreate(
                full_name="Dave Enterprise", email="dave@example.com"
            ),
            db=self.db,
        )
        page1 = get_customers(skip=0, limit=2, db=self.db)
        page2 = get_customers(skip=2, limit=2, db=self.db)
        self.assertEqual([c.id for c in page1], [created.id, c2.id])
        self.assertEqual([c.id for c in page2], [c3.id])

        filtered = get_customers(search="carol", skip=0, limit=10, db=self.db)
        self.assertEqual([c.id for c in filtered], [c2.id])
