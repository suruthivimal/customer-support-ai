"""add sentiment to tickets

Revision ID: e8a1c4f92b3d
Revises: 370cee3477b9
Create Date: 2026-12-06 23:05:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "e8a1c4f92b3d"
down_revision: Union[str, Sequence[str], None] = "370cee3477b9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        "tickets",
        sa.Column("sentiment", sa.String(length=20), nullable=True)
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column("tickets", "sentiment")
