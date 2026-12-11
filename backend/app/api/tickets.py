
from datetime import datetime, timezone
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Response,
    Query
)

from sqlalchemy.orm import Session
from sqlalchemy import case, func, or_, select

from app.database import get_db

from app.models.ticket import (
    Ticket,
    TicketStatus,
    TicketPriority
)

from app.models.customer import Customer
from app.models.user import User

from app.schemas.knowledge_base import KnowledgeSearchResponse
from app.schemas.ticket import (
    TicketCreate,
    TicketDraftDecisionRequest,
    TicketDraftGenerateRequest,
    TicketDraftGenerateResponse,
    TicketUpdate,
    TicketResponse,
    TicketReviewRequest
)

from app.core.dependencies import (
    get_current_active_user,
    require_roles
)

from app.rag.evaluation import evaluate_draft_grounding
from app.rag.generation import generate_ticket_reply
from app.rag.retrieval import search_chunks

from ml.src.predictor import predict_ticket
from ml.src.sentiment_predictor import predict_sentiment

from app.services.priority_engine import predict_priority
from app.services.sla_engine import calculate_sla_deadlines, ensure_utc


router = APIRouter()


# Create ticket with automatic ML classification
@router.post("", response_model=TicketResponse, status_code=201, include_in_schema=False)
@router.post("/", response_model=TicketResponse, status_code=201)
def create_ticket(
    ticket_data: TicketCreate,
    current_user: Annotated[
        User,
        Depends(get_current_active_user)
    ],
    db: Session = Depends(get_db)
):

    # Customers can only create tickets for themselves
    if current_user.role == "customer":

        if ticket_data.customer_id is not None:
            if ticket_data.customer_id != current_user.customer_id:
                raise HTTPException(
                    status_code=403,
                    detail="You cannot create tickets for another customer"
                )

        customer_id = current_user.customer_id

        if customer_id is None:
            raise HTTPException(
                status_code=400,
                detail="Customer account is not linked"
            )

    # Admins and agents can create tickets for customers
    elif current_user.role in ["admin", "agent"]:

        customer_id = ticket_data.customer_id

        if customer_id is None:
            raise HTTPException(
                status_code=400,
                detail="Customer ID is required"
            )

    else:
        raise HTTPException(
            status_code=403,
            detail="Permission denied"
        )

    customer = db.get(Customer, customer_id)

    if customer is None:
        raise HTTPException(
            status_code=404,
            detail="Customer not found"
        )

    # Combine title and description for ML prediction
    message = f"{ticket_data.title} {ticket_data.description}"

    # Generate ML prediction and sentiment
    try:
        prediction = predict_ticket(message)
        sentiment_result = predict_sentiment(message)

    except (FileNotFoundError, ValueError) as error:
        raise HTTPException(
            status_code=503,
            detail=f"Ticket classification service unavailable: {str(error)}"
        )

    # Predict ticket priority using rules + ML signals
    predicted_priority = predict_priority(
        ticket_data.title,
        ticket_data.description,
        sentiment=sentiment_result["sentiment"],
        category=prediction["predicted_category"],
        intent=prediction["predicted_intent"],
    )

    # Calculate SLA deadlines based on predicted priority
    created_at = datetime.now(timezone.utc)

    sla_deadlines = calculate_sla_deadlines(
        priority=predicted_priority,
        created_at=created_at
    )

    # Create ticket with ML prediction results
    ticket = Ticket(
        title=ticket_data.title,
        description=ticket_data.description,

        # Original ML classification
        category=prediction["predicted_category"],
        predicted_category=prediction["predicted_category"],
        predicted_intent=prediction["predicted_intent"],
        prediction_margin=prediction["decision_margin"],
        sentiment=sentiment_result["sentiment"],

        # Automatic priority assignment
        priority=predicted_priority,

        # SLA tracking
        created_at=created_at,
        first_response_due_at=sla_deadlines["first_response_due_at"],
        resolution_due_at=sla_deadlines["resolution_due_at"],

        # Human review tracking defaults
        needs_review=prediction["needs_review"],
        is_reviewed=False,

        customer_id=customer_id
    )

    db.add(ticket)
    db.commit()
    db.refresh(ticket)

    return ticket


# Retrieve tickets with search, filters, and pagination
@router.get("", response_model=list[TicketResponse], include_in_schema=False)
@router.get("/", response_model=list[TicketResponse])
def get_tickets(
    current_user: Annotated[
        User,
        Depends(get_current_active_user)
    ],
    search: str | None = Query(
        default=None,
        min_length=1,
        max_length=200
    ),
    status: TicketStatus | None = None,
    priority: TicketPriority | None = None,
    category: str | None = Query(
        default=None,
        min_length=1,
        max_length=100
    ),
    sentiment: str | None = Query(
        default=None,
        min_length=1,
        max_length=20
    ),
    needs_review: bool | None = None,
    customer_id: Annotated[int | None, Query(ge=1)] = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db)
):
    statement = select(Ticket)

    # Customers can only see their own tickets
    if current_user.role == "customer":
        statement = statement.where(
            Ticket.customer_id == current_user.customer_id
        )
    elif customer_id is not None:
        statement = statement.where(Ticket.customer_id == customer_id)

    # Search in ticket title and description
    if search and search.strip():
        search_term = f"%{search.strip()}%"

        statement = statement.where(
            or_(
                Ticket.title.ilike(search_term),
                Ticket.description.ilike(search_term)
            )
        )

    # Filter by ticket status
    if status is not None:
        statement = statement.where(
            Ticket.status == status
        )

    # Filter by ticket priority
    if priority is not None:
        statement = statement.where(
            Ticket.priority == priority
        )

    # Filter by category (case-insensitive)
    if category and category.strip():
        statement = statement.where(
            func.lower(Ticket.category) == category.strip().lower()
        )

    # Filter by sentiment (case-insensitive)
    if sentiment and sentiment.strip():
        statement = statement.where(
            func.lower(Ticket.sentiment) == sentiment.strip().lower()
        )

    # Filter tickets requiring manual review
    if needs_review is not None:
        statement = statement.where(
            Ticket.needs_review == needs_review
        )

    # Sort and paginate results
    statement = (
        statement
        .order_by(Ticket.id.desc())
        .offset(skip)
        .limit(limit)
    )

    return db.scalars(statement).all()


# Retrieve tickets that still require human review (highest priority, oldest first)
@router.get("/review-queue", response_model=list[TicketResponse])
def get_review_queue(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles("admin", "agent")
    )
):
    priority_rank = case(
        (Ticket.priority == TicketPriority.URGENT, 0),
        (Ticket.priority == TicketPriority.HIGH, 1),
        (Ticket.priority == TicketPriority.MEDIUM, 2),
        (Ticket.priority == TicketPriority.LOW, 3),
        else_=4,
    )

    tickets = db.scalars(
        select(Ticket)
        .where(
            Ticket.needs_review.is_(True),
            Ticket.is_reviewed.is_(False)
        )
        .order_by(priority_rank.asc(), Ticket.created_at.asc(), Ticket.id.asc())
        .offset(skip)
        .limit(limit)
    ).all()

    return tickets


# Review and correct an ML prediction - Admin and Agent only
@router.post(
    "/{ticket_id}/review",
    response_model=TicketResponse
)
def review_ticket(
    ticket_id: int,
    review_data: TicketReviewRequest,
    current_user: Annotated[
        User,
        Depends(require_roles("admin", "agent"))
    ],
    db: Session = Depends(get_db)
):
    ticket = db.get(Ticket, ticket_id)

    if ticket is None:
        raise HTTPException(
            status_code=404,
            detail="Ticket not found"
        )

    # Prevent accidental duplicate reviews
    if ticket.is_reviewed:
        raise HTTPException(
            status_code=409,
            detail="This ticket has already been reviewed"
        )

    # Save the human-reviewed classification
    ticket.category = review_data.category.strip().upper()

    ticket.reviewed_intent = (
        review_data.reviewed_intent.strip()
        if review_data.reviewed_intent
        else None
    )

    # Record review details
    ticket.is_reviewed = True
    ticket.reviewed_by_user_id = current_user.id
    ticket.reviewed_at = datetime.now(timezone.utc)
    ticket.review_notes = review_data.review_notes
    ticket.needs_review = False

    db.commit()
    db.refresh(ticket)

    return ticket


# Retrieve relevant knowledge base context for a ticket - Admin and Agent only
@router.get("/{ticket_id}/context", response_model=KnowledgeSearchResponse)
def get_ticket_context(
    ticket_id: int,
    current_user: Annotated[
        User,
        Depends(require_roles("admin", "agent"))
    ],
    top_k: int = Query(default=3, ge=1, le=10),
    db: Session = Depends(get_db),
):
    ticket = db.get(Ticket, ticket_id)
    if ticket is None:
        raise HTTPException(status_code=404, detail="Ticket not found")

    query = f"{ticket.title} {ticket.description}".strip()
    results = search_chunks(
        db,
        query,
        top_k=top_k,
        category=ticket.category,
    )
    return KnowledgeSearchResponse(query=query, results=results)


# Generate a policy-grounded AI draft response - Admin and Agent only
@router.post(
    "/{ticket_id}/draft-response",
    response_model=TicketDraftGenerateResponse,
)
def generate_draft_response(
    ticket_id: int,
    current_user: Annotated[
        User,
        Depends(require_roles("admin", "agent"))
    ],
    payload: TicketDraftGenerateRequest | None = None,
    db: Session = Depends(get_db),
):
    ticket = db.get(Ticket, ticket_id)
    if ticket is None:
        raise HTTPException(status_code=404, detail="Ticket not found")

    req = payload or TicketDraftGenerateRequest()
    query = f"{ticket.title} {ticket.description}".strip()
    chunks = search_chunks(
        db,
        query,
        top_k=req.top_k,
        category=ticket.category,
    )

    generated = generate_ticket_reply(
        ticket,
        chunks,
        extra_instructions=req.extra_instructions,
    )

    grounding = evaluate_draft_grounding(
        generated["draft"],
        chunks,
        ticket=ticket,
    )

    ticket.ai_draft_response = generated["draft"]
    ticket.ai_draft_status = "pending"
    ticket.ai_draft_model = generated["model"]
    ticket.ai_draft_generated_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(ticket)

    return TicketDraftGenerateResponse(
        ticket=ticket,
        sources=chunks,
        grounding=grounding,
    )


# Approve, edit, or reject an AI draft response - Admin and Agent only
@router.post(
    "/{ticket_id}/draft-response/decision",
    response_model=TicketResponse,
)
def decide_draft_response(
    ticket_id: int,
    decision: TicketDraftDecisionRequest,
    current_user: Annotated[
        User,
        Depends(require_roles("admin", "agent"))
    ],
    db: Session = Depends(get_db),
):
    ticket = db.get(Ticket, ticket_id)
    if ticket is None:
        raise HTTPException(status_code=404, detail="Ticket not found")

    now = datetime.now(timezone.utc)

    if decision.action == "reject":
        if not ticket.ai_draft_response:
            raise HTTPException(
                status_code=400,
                detail="No AI draft response exists to reject.",
            )
        ticket.ai_draft_status = "rejected"
        db.commit()
        db.refresh(ticket)
        return ticket

    if decision.action == "approve":
        if not ticket.ai_draft_response:
            raise HTTPException(
                status_code=400,
                detail="Generate an AI draft response before approving.",
            )
        ticket.final_response = ticket.ai_draft_response
        ticket.ai_draft_status = "approved"

    elif decision.action == "edit":
        edited = (decision.edited_response or "").strip()
        if not edited:
            raise HTTPException(
                status_code=400,
                detail="edited_response is required when action is 'edit'.",
            )
        ticket.final_response = edited
        ticket.ai_draft_status = "edited"

    ticket.responded_by_user_id = current_user.id
    ticket.responded_at = now

    if ticket.first_responded_at is None:
        ticket.first_responded_at = now

    if decision.new_status is not None:
        ticket.status = decision.new_status
        if decision.new_status == TicketStatus.RESOLVED and ticket.resolved_at is None:
            ticket.resolved_at = now
    elif ticket.status == TicketStatus.OPEN:
        ticket.status = TicketStatus.IN_PROGRESS

    db.commit()
    db.refresh(ticket)
    return ticket


# Retrieve one ticket
@router.get("/{ticket_id}", response_model=TicketResponse)
def get_ticket(
    ticket_id: int,
    current_user: Annotated[
        User,
        Depends(get_current_active_user)
    ],
    db: Session = Depends(get_db)
):

    ticket = db.get(Ticket, ticket_id)

    if ticket is None:
        raise HTTPException(
            status_code=404,
            detail="Ticket not found"
        )

    if current_user.role == "customer":

        if ticket.customer_id != current_user.customer_id:
            raise HTTPException(
                status_code=404,
                detail="Ticket not found"
            )

    return ticket


# Update ticket - Admin and Agent only
@router.patch("/{ticket_id}", response_model=TicketResponse)
def update_ticket(
    ticket_id: int,
    ticket_data: TicketUpdate,
    current_user: Annotated[
        User,
        Depends(require_roles("admin", "agent"))
    ],
    db: Session = Depends(get_db)
):

    ticket = db.get(Ticket, ticket_id)

    if ticket is None:
        raise HTTPException(
            status_code=404,
            detail="Ticket not found"
        )
    
    # Extract only the fields that were provided in the request
    update_data = ticket_data.model_dump(
        exclude_unset=True,
        exclude_none=True
    )

    # Capture the requested status and priority before applying updates
    now = datetime.now(timezone.utc)
    new_status = update_data.get("status")
    new_priority = update_data.get("priority")

    # Record the first response timestamp (covers direct OPEN -> RESOLVED transitions too)
    if (
        new_status in (TicketStatus.IN_PROGRESS, TicketStatus.RESOLVED)
        and ticket.first_responded_at is None
    ):
        ticket.first_responded_at = now

    # Record the first resolution timestamp
    if (
        new_status == TicketStatus.RESOLVED
        and ticket.resolved_at is None
    ):
        ticket.resolved_at = now

    # Recalculate SLA deadlines if priority changes
    if new_priority is not None and new_priority != ticket.priority:
        deadlines = calculate_sla_deadlines(
            priority=new_priority,
            created_at=ensure_utc(ticket.created_at),
        )
        ticket.first_response_due_at = deadlines["first_response_due_at"]
        ticket.resolution_due_at = deadlines["resolution_due_at"]

    # Apply all requested ticket updates
    for key, value in update_data.items():
        setattr(ticket, key, value)

    db.commit()
    db.refresh(ticket)

    return ticket


# Delete ticket - Admin only
@router.delete("/{ticket_id}", status_code=204)
def delete_ticket(
    ticket_id: int,
    current_user: Annotated[
        User,
        Depends(require_roles("admin"))
    ],
    db: Session = Depends(get_db)
):

    ticket = db.get(Ticket, ticket_id)

    if ticket is None:
        raise HTTPException(
            status_code=404,
            detail="Ticket not found"
        )

    db.delete(ticket)
    db.commit()

    return Response(status_code=204)
