
"""add ticket human review tracking

Revision ID: 370cee3477b9
Revises: a4f36b3058e9
Create Date: 2026-12-03 23:00:45.934928
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "370cee3477b9"
down_revision: Union[str, Sequence[str], None] = "a4f36b3058e9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add new columns
    op.add_column(
        "tickets",
        sa.Column("predicted_category", sa.String(length=100), nullable=True)
    )

    op.add_column(
        "tickets",
        sa.Column("reviewed_intent", sa.String(length=100), nullable=True)
    )

    op.add_column(
        "tickets",
        sa.Column(
            "is_reviewed",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false()
        )
    )

    op.add_column(
        "tickets",
        sa.Column("reviewed_by_user_id", sa.Integer(), nullable=True)
    )

    op.add_column(
        "tickets",
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True)
    )

    op.add_column(
        "tickets",
        sa.Column("review_notes", sa.Text(), nullable=True)
    )

    # Preserve existing category values as the original prediction
    op.execute(
        """
        UPDATE tickets
        SET predicted_category = category
        WHERE category IS NOT NULL
        """
    )

    # Remove the database-level default after existing rows are populated
    op.alter_column(
        "tickets",
        "is_reviewed",
        server_default=None
    )

    # Index for reviewer lookups
    op.create_index(
        "ix_tickets_reviewed_by_user_id",
        "tickets",
        ["reviewed_by_user_id"],
        unique=False
    )

    # Foreign key to users table
    op.create_foreign_key(
        "fk_tickets_reviewed_by_user_id_users",
        "tickets",
        "users",
        ["reviewed_by_user_id"],
        ["id"],
        ondelete="SET NULL"
    )


def downgrade() -> None:
    op.drop_constraint(
        "fk_tickets_reviewed_by_user_id_users",
        "tickets",
        type_="foreignkey"
    )

    op.drop_index(
        "ix_tickets_reviewed_by_user_id",
        table_name="tickets"
    )

    op.drop_column("tickets", "review_notes")
    op.drop_column("tickets", "reviewed_at")
    op.drop_column("tickets", "reviewed_by_user_id")
    op.drop_column("tickets", "is_reviewed")
    op.drop_column("tickets", "reviewed_intent")
    op.drop_column("tickets", "predicted_category")
