
from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, ConfigDict

from app.models.ticket import TicketStatus, TicketPriority
from app.schemas.knowledge_base import KnowledgeChunkResult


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

    # AI draft & agent response tracking
    ai_draft_response: Optional[str] = None
    ai_draft_status: Optional[str] = None
    ai_draft_model: Optional[str] = None
    ai_draft_generated_at: Optional[datetime] = None
    final_response: Optional[str] = None
    responded_by_user_id: Optional[int] = None
    responded_at: Optional[datetime] = None

    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TicketDraftGenerateRequest(BaseModel):
    top_k: int = Field(default=3, ge=1, le=10)
    extra_instructions: Optional[str] = Field(default=None, max_length=500)


class DraftGroundingReport(BaseModel):
    grounding_score: float
    status: Literal["grounded", "partial", "ungrounded"]
    supported_sentences: int
    total_sentences: int
    cited_sources: list[str]
    unverified_numbers: list[str]
    notes: list[str]


class TicketDraftGenerateResponse(BaseModel):
    ticket: TicketResponse
    sources: list[KnowledgeChunkResult]
    grounding: Optional[DraftGroundingReport] = None


class TicketDraftDecisionRequest(BaseModel):
    action: Literal["approve", "edit", "reject"]
    edited_response: Optional[str] = Field(default=None, max_length=5000)
    new_status: Optional[TicketStatus] = None
