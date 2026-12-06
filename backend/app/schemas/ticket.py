
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field, ConfigDict

from app.models.ticket import TicketStatus, TicketPriority


class TicketCreate(BaseModel):
    title: str = Field(
        min_length=5,
        max_length=200
    )

    description: str = Field(
        min_length=10
    )

    customer_id: Optional[int] = None


class TicketUpdate(BaseModel):
    title: Optional[str] = Field(
        default=None,
        min_length=5,
        max_length=200
    )

    description: Optional[str] = Field(
        default=None,
        min_length=10
    )

    category: Optional[str] = None

    status: Optional[TicketStatus] = None

    priority: Optional[TicketPriority] = None


class TicketReviewRequest(BaseModel):
    category: str = Field(
        min_length=1,
        max_length=100
    )

    reviewed_intent: Optional[str] = Field(
        default=None,
        max_length=100
    )

    review_notes: Optional[str] = Field(
        default=None,
        max_length=2000
    )


class TicketResponse(BaseModel):
    id: int
    title: str
    description: str
    customer_id: int

    # Current operational classification
    category: Optional[str] = None

    # Original ML prediction
    predicted_category: Optional[str] = None
    predicted_intent: Optional[str] = None
    prediction_margin: Optional[float] = None
    sentiment: Optional[str] = None

    # Human review result
    reviewed_intent: Optional[str] = None
    is_reviewed: bool = False
    reviewed_by_user_id: Optional[int] = None
    reviewed_at: Optional[datetime] = None
    review_notes: Optional[str] = None

    # ML review flag
    needs_review: bool = False

    status: TicketStatus
    priority: TicketPriority

    # SLA tracking
    first_response_due_at: Optional[datetime] = None
    first_responded_at: Optional[datetime] = None
    resolution_due_at: Optional[datetime] = None
    resolved_at: Optional[datetime] = None

    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
