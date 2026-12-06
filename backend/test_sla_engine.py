
from datetime import datetime, timezone

from app.models.ticket import TicketPriority
from app.services.sla_engine import calculate_sla_deadlines


# Fixed timestamp makes the test results predictable.
created_at = datetime(2026, 12, 6, 10, 0, tzinfo=timezone.utc)


priorities = [
    TicketPriority.URGENT,
    TicketPriority.HIGH,
    TicketPriority.MEDIUM,
    TicketPriority.LOW,
]


for priority in priorities:

    deadlines = calculate_sla_deadlines(
        priority=priority,
        created_at=created_at,
    )

    print(f"\nPriority: {priority.value.upper()}")

    print(
        "First response deadline:",
        deadlines["first_response_due_at"]
    )

    print(
        "Resolution deadline:",
        deadlines["resolution_due_at"]
    )

    print("-" * 50)
