
from datetime import datetime, timezone
from enum import Enum

from sqlalchemy import (
    String,
    Text,
    DateTime,
    Enum as SQLAlchemyEnum,
    ForeignKey,
    Float,
    Boolean
)

from sqlalchemy.orm import (
    Mapped,
    mapped_column,
    relationship
)

from app.database import Base


class TicketStatus(str, Enum):

    OPEN = "open"
    IN_PROGRESS = "in_progress"
    RESOLVED = "resolved"
    CLOSED = "closed"


class TicketPriority(str, Enum):

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    URGENT = "urgent"


class Ticket(Base):

    __tablename__ = "tickets"

    # Primary key
    id: Mapped[int] = mapped_column(
        primary_key=True,
        index=True
    )

    # Foreign key
    customer_id: Mapped[int] = mapped_column(
        ForeignKey("customers.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    # Ticket information
    title: Mapped[str] = mapped_column(
        String(200),
        nullable=False
    )

    description: Mapped[str] = mapped_column(
        Text,
        nullable=False
    )

    category: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True
    )

    # ML prediction information
    predicted_intent: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True
    )

    prediction_margin: Mapped[float | None] = mapped_column(
        Float,
        nullable=True
    )

    # Status
    status: Mapped[TicketStatus] = mapped_column(
        SQLAlchemyEnum(TicketStatus),
        default=TicketStatus.OPEN,
        nullable=False
    )

    # Priority
    priority: Mapped[TicketPriority] = mapped_column(
        SQLAlchemyEnum(TicketPriority),
        default=TicketPriority.MEDIUM,
        nullable=False
    )

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False
    )

    # Relationship with customer
    customer: Mapped["Customer"] = relationship(
        back_populates="tickets"
    )

    needs_review: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False
    )
