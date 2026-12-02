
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


class TicketResponse(BaseModel):

    id: int

    title: str

    description: str

    customer_id: int

    category: Optional[str]

    status: TicketStatus

    priority: TicketPriority

    created_at: datetime

    updated_at: datetime

    predicted_intent: str | None = None

    prediction_margin: float | None = None

    needs_review: bool = False

    model_config = ConfigDict(from_attributes=True)
