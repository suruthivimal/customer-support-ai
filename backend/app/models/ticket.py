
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
    predicted_category: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True
    )

    predicted_intent: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True
    )

    prediction_margin: Mapped[float | None] = mapped_column(
        Float,
        nullable=True
    )

    sentiment: Mapped[str | None] = mapped_column(
        String(20),
        nullable=True
    )

    # Human-reviewed intent, if corrected
    reviewed_intent: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True
    )

    # ML review flag
    needs_review: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False
    )

    # Human review tracking
    is_reviewed: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False
    )

    reviewed_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True
    )

    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    review_notes: Mapped[str | None] = mapped_column(
        Text,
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

    # SLA tracking
    first_response_due_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    first_responded_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    resolution_due_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    resolved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    # AI draft & agent response tracking
    ai_draft_response: Mapped[str | None] = mapped_column(
        Text,
        nullable=True
    )

    ai_draft_status: Mapped[str | None] = mapped_column(
        String(20),
        nullable=True
    )

    ai_draft_model: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True
    )

    ai_draft_generated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    final_response: Mapped[str | None] = mapped_column(
        Text,
        nullable=True
    )

    responded_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True
    )

    responded_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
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

    reviewer: Mapped["User | None"] = relationship(
        foreign_keys=[reviewed_by_user_id]
    )

    responder: Mapped["User | None"] = relationship(
        foreign_keys=[responded_by_user_id]
    )