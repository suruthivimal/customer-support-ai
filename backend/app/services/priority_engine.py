import re
from typing import Iterable

from app.models.ticket import TicketPriority


def _compile_patterns(patterns: Iterable[str]) -> tuple[re.Pattern[str], ...]:
    """Compile case-insensitive regex patterns once at import time."""
    return tuple(re.compile(pattern, re.IGNORECASE) for pattern in patterns)


# Critical security, outage, and fraud signals -> always URGENT
URGENT_PATTERNS = _compile_patterns([
    r"\b(?:account|profile)\s+(?:was\s+|got\s+|has\s+been\s+)?(?:hacked|compromised|hijacked|taken\s+over)\b",
    r"\bunauthorized\s+(?:access|login|sign[- ]?in|transaction|charge|activity)\b",
    r"\b(?:security|data)\s+breach\b",
    r"\bidentity\s+theft\b",
    r"\b(?:system|platform|website|app)\s+outage\b",
    r"\bservice\s+(?:is\s+)?completely\s+down\b",
    r"\bfraud(?:ulent)?\s+(?:transaction|charge|activity)\b",
])

# Operational, billing, lockout, and fulfillment failures -> HIGH
HIGH_PATTERNS = _compile_patterns([
    r"\bpayment\s+(?:failed|declined|rejected|error|stuck|not\s+working)\b",
    r"\b(?:charged|billed|debited)\s+(?:twice|two\s+times|multiple\s+times)\b",
    r"\bdouble\s+(?:charge|charged|billing|billed)\b",
    r"\bduplicate\s+(?:charge|payment|billing)\b",
    r"\bmoney\s+(?:was\s+)?(?:deducted|debited|taken)\b",
    r"\b(?:cannot|can't|unable\s+to)\s+(?:access\s+(?:my\s+)?account|log\s*in|sign\s*in)\b",
    r"\baccount\s+(?:is\s+)?(?:locked|suspended|blocked|disabled)\b",
    r"\b(?:order|package|parcel|shipment|delivery)\s+(?:is\s+)?(?:missing|lost|not\s+delivered|never\s+arrived)\b",
    r"\b(?:never\s+received|haven't\s+received|have\s+not\s+received)\s+(?:my\s+)?(?:order|package|parcel|refund)\b",
    r"\brefund\s+(?:is\s+)?(?:overdue|delayed|stuck|missing)\b",
    r"\b(?:damaged|broken|defective|wrong)\s+(?:item|product|order|package)\b",
    r"\bservice\s+(?:is\s+)?not\s+working\b",
])

# Explicit urgency cues -> URGENT unless negated
URGENCY_PATTERNS = _compile_patterns([
    r"\burgent(?:ly)?\b",
    r"\bemergency\b",
    r"\bimmediately\b",
    r"\basap\b",
    r"\bas\s+soon\s+as\s+possible\b",
    r"\bright\s+now\b",
    r"\bcritical\b",
    r"\btime[- ]sensitive\b",
])

NEGATION_PATTERNS = _compile_patterns([
    r"\bnot\s+(?:an?\s+)?urgent\b",
    r"\bno\s+(?:urgency|rush|hurry)\b",
    r"\bnot\s+(?:an\s+)?emergency\b",
    r"\bnot\s+(?:needed\s+)?immediately\b",
    r"\bno\s+need\s+to\s+rush\b",
    r"\btake\s+your\s+time\b",
    r"\bwhenever\s+(?:you\s+can|possible)\b",
])

# Signals of repeated failure or prolonged wait -> escalates transactional negative tickets
FRUSTRATION_ESCALATION_PATTERNS = _compile_patterns([
    r"\bstill\s+(?:not|no|haven't|hasn't|waiting)\b",
    r"\b(?:days|weeks)\s+(?:ago|late|overdue|waiting)\b",
    r"\b(?:multiple|several)\s+times\b",
    r"\b(?:second|third)\s+time\b",
    r"\bagain\s+and\s+again\b",
])

# Low-urgency informational / feedback requests -> LOW when not negative
LOW_PATTERNS = _compile_patterns([
    r"\bgeneral\s+question\b",
    r"\bjust\s+(?:curious|wondering|asking)\b",
    r"\bfeature\s+request\b",
    r"\bsuggestion\b",
    r"\binformation\s+about\b",
    r"\bhow\s+(?:does|do)\s+(?:this|it|your)\b",
])

INFORMATIONAL_INTENTS = frozenset({
    "check_payment_methods",
    "check_refund_policy",
    "delivery_options",
    "newsletter_subscription",
    "contact_customer_service",
})

TRANSACTIONAL_CATEGORIES = frozenset({
    "PAYMENT",
    "REFUND",
    "DELIVERY",
    "ORDER",
    "ACCOUNT",
    "SHIPPING",
})


def _matches_any(message: str, patterns: tuple[re.Pattern[str], ...]) -> bool:
    """Return True if any compiled pattern matches the normalized message."""
    return any(pattern.search(message) for pattern in patterns)


def _normalize_message(title: str, description: str) -> str:
    """Combine and normalize title and description for rule matching."""
    combined = f"{title or ''} {description or ''}".lower()
    return re.sub(r"\s+", " ", combined).strip()


def assess_priority(
    title: str,
    description: str,
    *,
    sentiment: str | None = None,
    category: str | None = None,
    intent: str | None = None,
) -> dict:
    """
    Evaluate ticket priority using transparent business rules fused with
    optional ML signals (sentiment, predicted category, predicted intent).

    Returns a dictionary containing the selected `TicketPriority` and
    human-readable `reasons` explaining the decision.
    """
    message = _normalize_message(title, description)
    norm_sentiment = sentiment.strip().lower() if sentiment else None
    norm_category = category.strip().upper() if category else None
    norm_intent = intent.strip().lower() if intent else None

    reasons: list[str] = []

    # 1. Critical security, outage, or fraud issues always take top precedence
    if _matches_any(message, URGENT_PATTERNS):
        reasons.append("Matched critical security/outage/fraud pattern")
        return {"priority": TicketPriority.URGENT, "reasons": reasons}

    # 2. Explicit urgency overrides operational HIGH issues unless explicitly negated
    has_urgency = _matches_any(message, URGENCY_PATTERNS)
    urgency_negated = _matches_any(message, NEGATION_PATTERNS)

    if has_urgency and not urgency_negated:
        reasons.append("Matched explicit non-negated urgency cue")
        return {"priority": TicketPriority.URGENT, "reasons": reasons}

    # 3. High-impact operational, billing, lockout, or delivery issues
    if _matches_any(message, HIGH_PATTERNS):
        reasons.append("Matched high-impact operational or billing issue")
        return {"priority": TicketPriority.HIGH, "reasons": reasons}

    # 4. ML signal escalation for negative sentiment on high-friction issues
    if norm_sentiment == "negative":
        if norm_intent == "payment_issue":
            reasons.append("Negative sentiment combined with payment_issue intent")
            return {"priority": TicketPriority.HIGH, "reasons": reasons}

        if norm_category in TRANSACTIONAL_CATEGORIES and _matches_any(
            message, FRUSTRATION_ESCALATION_PATTERNS
        ):
            reasons.append(
                f"Negative sentiment with prolonged/repeated issue in {norm_category}"
            )
            return {"priority": TicketPriority.HIGH, "reasons": reasons}

    # 5. Low-priority informational queries (only when sentiment is not negative)
    if norm_sentiment != "negative":
        if _matches_any(message, LOW_PATTERNS):
            reasons.append("Matched informational/low-urgency phrasing")
            return {"priority": TicketPriority.LOW, "reasons": reasons}

        if norm_intent in INFORMATIONAL_INTENTS and not has_urgency:
            reasons.append(f"Non-negative informational intent ({norm_intent})")
            return {"priority": TicketPriority.LOW, "reasons": reasons}

    # 6. Default fallback
    reasons.append("Default medium priority")
    return {"priority": TicketPriority.MEDIUM, "reasons": reasons}


def predict_priority(
    title: str,
    description: str,
    *,
    sentiment: str | None = None,
    category: str | None = None,
    intent: str | None = None,
) -> TicketPriority:
    """
    Assign a ticket priority using business rules and optional ML signals.
    """
    return assess_priority(
        title,
        description,
        sentiment=sentiment,
        category=category,
        intent=intent,
    )["priority"]
