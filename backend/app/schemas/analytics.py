from pydantic import BaseModel

class TicketAnalyticsResponse(BaseModel):
    total_tickets: int
    needs_review_count: int

    status_counts: dict[str, int]
    priority_counts: dict[str, int]
    category_counts: dict[str, int]
    sentiment_counts: dict[str, int]
    sla_counts: dict[str, int]