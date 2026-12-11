import sys
from pathlib import Path
from types import SimpleNamespace

import pandas as pd
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
sys.path.insert(0, str(BACKEND_DIR))

load_dotenv(BACKEND_DIR / ".env")

from app.database import Base  # noqa: E402
from app.models.ticket import TicketPriority  # noqa: E402
from app.rag.evaluation import evaluate_draft_grounding  # noqa: E402
from app.rag.generation import generate_ticket_reply  # noqa: E402
from app.rag.retrieval import search_chunks  # noqa: E402
from scripts.seed_knowledge_base import seed_documents  # noqa: E402

DOCS_DIR = REPO_ROOT / "documents"
REPORT_PATH = BACKEND_DIR / "ml" / "reports" / "generation_evaluation.csv"

SAMPLE_TICKETS = [
    {
        "id": 101,
        "title": "Damaged item refund request",
        "description": "My item arrived broken and I want a full refund back to my credit card.",
        "category": "REFUND",
        "predicted_intent": "get_refund",
        "sentiment": "negative",
        "priority": TicketPriority.HIGH,
    },
    {
        "id": 102,
        "title": "Package tracking stuck for 4 days",
        "description": "My parcel has shown no movement for over 72 hours. What are the next steps?",
        "category": "SHIPPING",
        "predicted_intent": "track_order",
        "sentiment": "negative",
        "priority": TicketPriority.HIGH,
    },
    {
        "id": 103,
        "title": "Duplicate charge on my order",
        "description": "My card payment failed first and then I was charged twice. Can you help?",
        "category": "PAYMENT",
        "predicted_intent": "payment_issue",
        "sentiment": "negative",
        "priority": TicketPriority.HIGH,
    },
    {
        "id": 104,
        "title": "Locked out of my account",
        "description": "I entered the wrong password 5 times and cannot sign in anymore.",
        "category": "ACCOUNT",
        "predicted_intent": "recover_password",
        "sentiment": "neutral",
        "priority": TicketPriority.HIGH,
    },
]


def main() -> None:
    engine = create_engine("sqlite:///:memory:")
    Session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    Base.metadata.create_all(bind=engine)

    rows = []
    with Session() as db:
        seed_documents(db, docs_dir=DOCS_DIR)

        print("=" * 72)
        print("DRAFT GENERATION & GROUNDING EVALUATION")
        print("=" * 72)

        for item in SAMPLE_TICKETS:
            ticket = SimpleNamespace(**item)
            query = f"{ticket.title} {ticket.description}"
            chunks = search_chunks(db, query, top_k=3, category=ticket.category)
            gen = generate_ticket_reply(ticket, chunks)
            report = evaluate_draft_grounding(gen["draft"], chunks, ticket=ticket)

            print(
                f"\nTicket #{ticket.id} ({ticket.category}) -> Model: {gen['model']} | "
                f"Status: {report['status']} ({report['grounding_score']:.2%}) | "
                f"Supported: {report['supported_sentences']}/{report['total_sentences']}"
            )
            if report["unverified_numbers"]:
                print("  Unverified Numbers:", report["unverified_numbers"])

            rows.append({
                "ticket_id": ticket.id,
                "category": ticket.category,
                "model": gen["model"],
                "grounding_status": report["status"],
                "grounding_score": report["grounding_score"],
                "supported_sentences": report["supported_sentences"],
                "total_sentences": report["total_sentences"],
                "cited_sources": ", ".join(report["cited_sources"]),
                "unverified_numbers": ", ".join(report["unverified_numbers"]),
            })

    df = pd.DataFrame(rows)
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(REPORT_PATH, index=False)
    print("\nAverage Grounding Score:", round(df["grounding_score"].mean(), 4))
    print("Saved report to:", REPORT_PATH)


if __name__ == "__main__":
    main()
