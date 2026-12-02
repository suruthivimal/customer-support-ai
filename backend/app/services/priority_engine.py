import re

from app.models.ticket import TicketPriority


# Critical issues that require immediate attention
URGENT_ISSUES = [
    "account hacked",
    "account compromised",
    "unauthorized access",
    "security breach",
    "data breach",
    "identity theft",
    "system outage",
    "service completely down",
]

# High-priority issues
HIGH_ISSUES = [
    "payment failed",
    "charged twice",
    "charged multiple times",
    "duplicate charge",
    "fraudulent transaction",
    "cannot access my account",
    "unable to login",
    "unable to log in",
    "cannot log in",
    "order missing",
    "order not delivered",
    "refund overdue",
    "money deducted",
    "service not working",
]

# Explicit urgency expressions
URGENCY_WORDS = [
    "urgent",
    "emergency",
    "immediately",
    "asap",
    "as soon as possible",
    "right now",
]

# Expressions that indicate the customer is NOT requesting urgent handling
NEGATION_PHRASES = [
    "not urgent",
    "not an emergency",
    "no rush",
    "not immediately",
    "not needed immediately",
]

LOW_PRIORITY_PHRASES = [
    "general question",
    "just curious",
    "feature request",
    "suggestion",
    "information about",
    "how does this work",
]


def contains_phrase(message: str, phrases: list[str]) -> bool:
    """Check whether any configured phrase appears in the message."""

    return any(phrase in message for phrase in phrases)


def predict_priority(title: str, description: str) -> TicketPriority:
    """
    Assign a ticket priority using transparent business rules.

    This is a heuristic engine, not a trained ML model.
    """

    message = f"{title} {description}".lower()
    message = re.sub(r"\s+", " ", message).strip()

    # Critical security and service issues
    if contains_phrase(message, URGENT_ISSUES):
        return TicketPriority.URGENT

    # High-priority operational and payment issues
    if contains_phrase(message, HIGH_ISSUES):
        return TicketPriority.HIGH

    # Explicitly urgent requests, unless urgency is negated
    if contains_phrase(message, URGENCY_WORDS):

        if not contains_phrase(message, NEGATION_PHRASES):
            return TicketPriority.URGENT

    # General informational requests
    if contains_phrase(message, LOW_PRIORITY_PHRASES):
        return TicketPriority.LOW

    # Default priority when no rule matches
    return TicketPriority.MEDIUM