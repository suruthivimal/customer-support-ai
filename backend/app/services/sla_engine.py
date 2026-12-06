
from datetime import datetime, timedelta, timezone

from app.models.ticket import TicketPriority


# SLA targets for each ticket priority.
# These are elapsed-time targets (24/7), not business hours.
SLA_TARGETS = {
    TicketPriority.URGENT: {
        "first_response": timedelta(minutes=15),
        "resolution": timedelta(hours=4),
    },
    TicketPriority.HIGH: {
        "first_response": timedelta(hours=1),
        "resolution": timedelta(hours=8),
    },
    TicketPriority.MEDIUM: {
        "first_response": timedelta(hours=4),
        "resolution": timedelta(hours=24),
    },
    TicketPriority.LOW: {
        "first_response": timedelta(hours=8),
        "resolution": timedelta(hours=72),
    },
}


def calculate_sla_deadlines(
    priority: TicketPriority,
    created_at: datetime | None = None,
) -> dict:
    """
    Calculate first-response and resolution deadlines
    based on the ticket priority.
    """

    if priority not in SLA_TARGETS:
        raise ValueError(f"Unsupported ticket priority: {priority}")

    if created_at is None:
        created_at = datetime.now(timezone.utc)

    if created_at.tzinfo is None or created_at.utcoffset() is None:
        raise ValueError("created_at must be timezone-aware.")

    targets = SLA_TARGETS[priority]

    first_response_due_at = (
        created_at + targets["first_response"]
    )

    resolution_due_at = (
        created_at + targets["resolution"]
    )

    return {
        "first_response_due_at": first_response_due_at,
        "resolution_due_at": resolution_due_at,
    }
