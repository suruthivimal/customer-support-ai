"""add ai draft and response tracking to tickets

Revision ID: c91d4a7e2f10
Revises: f3b9a21d4c8e
Create Date: 2026-12-12 01:35:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "c91d4a7e2f10"
down_revision: Union[str, Sequence[str], None] = "f3b9a21d4c8e"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column("tickets", sa.Column("ai_draft_response", sa.Text(), nullable=True))
    op.add_column(
        "tickets", sa.Column("ai_draft_status", sa.String(length=20), nullable=True)
    )
    op.add_column(
        "tickets", sa.Column("ai_draft_model", sa.String(length=100), nullable=True)
    )
    op.add_column(
        "tickets",
        sa.Column("ai_draft_generated_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column("tickets", sa.Column("final_response", sa.Text(), nullable=True))
    op.add_column(
        "tickets", sa.Column("responded_by_user_id", sa.Integer(), nullable=True)
    )
    op.add_column(
        "tickets", sa.Column("responded_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.create_index(
        op.f("ix_tickets_responded_by_user_id"),
        "tickets",
        ["responded_by_user_id"],
        unique=False,
    )
    op.create_foreign_key(
        "fk_tickets_responded_by_user_id_users",
        "tickets",
        "users",
        ["responded_by_user_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint(
        "fk_tickets_responded_by_user_id_users", "tickets", type_="foreignkey"
    )
    op.drop_index(op.f("ix_tickets_responded_by_user_id"), table_name="tickets")
    op.drop_column("tickets", "responded_at")
    op.drop_column("tickets", "responded_by_user_id")
    op.drop_column("tickets", "final_response")
    op.drop_column("tickets", "ai_draft_generated_at")
    op.drop_column("tickets", "ai_draft_model")
    op.drop_column("tickets", "ai_draft_status")
    op.drop_column("tickets", "ai_draft_response")
