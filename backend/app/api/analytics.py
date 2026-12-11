from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.ticket import (
    Ticket,
    TicketStatus,
    TicketPriority
)
from app.models.user import User
from app.core.dependencies import require_roles
from app.schemas.analytics import TicketAnalyticsResponse
from app.services.sla_engine import evaluate_ticket_sla


router = APIRouter(
    prefix="/analytics",
    tags=["Analytics"]
)


@router.get(
    "/tickets",
    response_model=TicketAnalyticsResponse
)
def get_ticket_analytics(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles("admin", "agent")
    )
):

    # 1. Total number of tickets
    total_tickets = db.scalar(
        select(func.count(Ticket.id))
    ) or 0

    # 2. Count tickets by status
    status_rows = db.execute(
        select(
            Ticket.status,
            func.count(Ticket.id)
        ).group_by(Ticket.status)
    ).all()

    status_counts = {
        status.value: 0 for status in TicketStatus
    }

    for status, count in status_rows:
        status_counts[status.value] = count

    # 3. Count tickets by priority
    priority_rows = db.execute(
        select(
            Ticket.priority,
            func.count(Ticket.id)
        ).group_by(Ticket.priority)
    ).all()

    priority_counts = {
        priority.value: 0 for priority in TicketPriority
    }

    for priority, count in priority_rows:
        priority_counts[priority.value] = count

    # 4. Count tickets by predicted category
    category_rows = db.execute(
        select(
            Ticket.category,
            func.count(Ticket.id)
        )
        .group_by(Ticket.category)
    ).all()

    category_counts = {}

    for category, count in category_rows:
        category_name = category or "UNCATEGORIZED"
        category_counts[category_name] = count

    # 5. Count tickets by sentiment
    sentiment_rows = db.execute(
        select(
            Ticket.sentiment,
            func.count(Ticket.id)
        ).group_by(Ticket.sentiment)
    ).all()

    sentiment_counts = {
        "positive": 0,
        "neutral": 0,
        "negative": 0
    }

    for sentiment, count in sentiment_rows:
        if sentiment:
            sentiment_counts[sentiment] = count
        else:
            sentiment_counts["unknown"] = count

    # 6. Evaluate SLA compliance across tickets (project only SLA/status columns)
    sla_rows = db.execute(
        select(
            Ticket.first_response_due_at,
            Ticket.first_responded_at,
            Ticket.resolution_due_at,
            Ticket.resolved_at,
            Ticket.status,
        )
    ).all()
    sla_counts = {
        "on_track": 0,
        "breached": 0,
        "met": 0,
    }
    eval_now = datetime.now(timezone.utc)
    for row in sla_rows:
        sla_status = evaluate_ticket_sla(row, now=eval_now)["overall"]
        sla_counts[sla_status] = sla_counts.get(sla_status, 0) + 1

    # 7. Count tickets requiring human review
    needs_review_count = db.scalar(
        select(func.count(Ticket.id))
        .where(
            Ticket.needs_review.is_(True),
            Ticket.is_reviewed.is_(False)
        )
    ) or 0

    return {
        "total_tickets": total_tickets,
        "needs_review_count": needs_review_count,
        "status_counts": status_counts,
        "priority_counts": priority_counts,
        "category_counts": category_counts,
        "sentiment_counts": sentiment_counts,
        "sla_counts": sla_counts
    }