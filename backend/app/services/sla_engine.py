
from datetime import datetime, timedelta, timezone

from app.models.ticket import TicketPriority, TicketStatus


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


def ensure_utc(dt: datetime | None) -> datetime | None:
    """Ensure a datetime is timezone-aware in UTC."""
    if dt is None:
        return None
    if dt.tzinfo is None or dt.utcoffset() is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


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


def evaluate_ticket_sla(ticket, now: datetime | None = None) -> dict:
    """
    Evaluate first-response, resolution, and overall SLA status for a ticket.
    """
    ref_now = ensure_utc(now) or datetime.now(timezone.utc)
    fr_due = ensure_utc(getattr(ticket, "first_response_due_at", None))
    fr_at = ensure_utc(getattr(ticket, "first_responded_at", None))
    res_due = ensure_utc(getattr(ticket, "resolution_due_at", None))
    res_at = ensure_utc(getattr(ticket, "resolved_at", None))
    status = getattr(ticket, "status", None)

    if fr_due is None and res_due is None:
        return {
            "overall": "untracked",
            "first_response": "untracked",
            "resolution": "untracked",
            "is_breached": False,
        }

    if fr_due is None:
        fr_status = "untracked"
    elif fr_at is not None:
        fr_status = "met" if fr_at <= fr_due else "breached"
    elif status in (TicketStatus.RESOLVED, TicketStatus.CLOSED):
        # Closed/resolved without a logged first_responded_at falls back to resolved_at/now
        done_at = res_at or ref_now
        fr_status = "met" if done_at <= fr_due else "breached"
    else:
        fr_status = "breached" if ref_now > fr_due else "pending"

    if res_due is None:
        res_status = "untracked"
    elif res_at is not None:
        res_status = "met" if res_at <= res_due else "breached"
    elif status == TicketStatus.CLOSED:
        res_status = "breached" if ref_now > res_due else "met"
    else:
        res_status = "breached" if ref_now > res_due else "pending"

    is_breached = fr_status == "breached" or res_status == "breached"

    if is_breached:
        overall = "breached"
    elif res_status == "met" or status in (TicketStatus.RESOLVED, TicketStatus.CLOSED):
        overall = "met"
    else:
        overall = "on_track"

    return {
        "overall": overall,
        "first_response": fr_status,
        "resolution": res_status,
        "is_breached": is_breached,
    }
