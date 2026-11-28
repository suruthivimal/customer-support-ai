
import argparse
from getpass import getpass

from sqlalchemy import select

from app.database import SessionLocal
from app.models.user import User, UserRole
from app.core.security import hash_password


parser = argparse.ArgumentParser()

parser.add_argument(
    "--role",
    choices=["admin", "agent"],
    required=True
)

args = parser.parse_args()


full_name = input("Enter full name: ").strip()
email = input("Enter email: ").strip().lower()

password = getpass("Enter password: ")
confirm_password = getpass("Confirm password: ")

if len(password) < 12:
    raise ValueError("Password must contain at least 12 characters")

if password != confirm_password:
    raise ValueError("Passwords do not match")


db = SessionLocal()

try:

    existing_user = db.scalar(
        select(User).where(User.email == email)
    )

    if existing_user:
        raise ValueError("This email is already registered")

    user = User(
        full_name=full_name,
        email=email,
        hashed_password=hash_password(password),
        role=args.role,
        is_active=True,
        customer_id=None
    )

    db.add(user)
    db.commit()

    print(f"{args.role.capitalize()} account created successfully!")

except Exception:

    db.rollback()
    raise

finally:

    db.close()
