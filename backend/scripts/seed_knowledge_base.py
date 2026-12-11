import argparse
from pathlib import Path

from sqlalchemy import select

from app.database import SessionLocal
from app.models.document import Document
from app.rag.ingestion import extract_text
from app.rag.retrieval import ingest_document

DOCS_DIR = Path(__file__).resolve().parents[2] / "documents"

POLICY_METADATA = {
    "refund_policy.md": ("Refund & Return Policy", "REFUND"),
    "shipping_and_delivery_policy.md": ("Shipping & Delivery Policy", "SHIPPING"),
    "payment_and_billing_policy.md": ("Payment, Billing & Cancellation Policy", "PAYMENT"),
    "account_and_security_policy.md": ("Account & Security Policy", "ACCOUNT"),
}


def seed_documents(db, docs_dir: Path = DOCS_DIR, *, replace: bool = False) -> dict:
    """
    Load policy files from `docs_dir` into the knowledge base idempotently.
    """
    if not docs_dir.exists():
        raise FileNotFoundError(f"Documents directory not found: {docs_dir}")

    created = 0
    skipped = 0
    replaced = 0

    for file_path in sorted(docs_dir.iterdir()):
        if not file_path.is_file() or file_path.suffix.lower() not in {".md", ".txt", ".pdf"}:
            continue

        filename = file_path.name
        default_title = file_path.stem.replace("_", " ").title()
        title, category = POLICY_METADATA.get(filename, (default_title, None))

        existing = db.scalar(select(Document).where(Document.filename == filename))
        if existing is not None:
            if not replace:
                skipped += 1
                print(f"[SKIP] {filename} already indexed (id={existing.id})")
                continue
            db.delete(existing)
            db.commit()
            replaced += 1

        raw_bytes = file_path.read_bytes()
        content_type = "application/pdf" if file_path.suffix.lower() == ".pdf" else "text/markdown"
        text = extract_text(raw_bytes, filename, content_type)
        doc = ingest_document(
            db,
            title=title,
            filename=filename,
            content_type=content_type,
            text=text,
            category=category,
        )
        created += 1
        print(
            f"[OK] Indexed '{doc.title}' ({filename}) -> {len(doc.chunks)} chunks "
            f"[{doc.embedding_model}]"
        )

    return {"created": created, "skipped": skipped, "replaced": replaced}


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Seed company policy documents into the Knowledge Base."
    )
    parser.add_argument(
        "--replace",
        action="store_true",
        help="Replace existing documents that share the same filename.",
    )
    args = parser.parse_args()

    with SessionLocal() as db:
        summary = seed_documents(db, replace=args.replace)
        print(
            f"\nSummary: created={summary['created']}, "
            f"replaced={summary['replaced']}, skipped={summary['skipped']}"
        )


if __name__ == "__main__":
    main()
