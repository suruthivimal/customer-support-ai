import os
import sys
from pathlib import Path

import pandas as pd
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.database import Base  # noqa: E402
from app.rag import embeddings as rag_embeddings  # noqa: E402
from app.rag.retrieval import search_chunks  # noqa: E402
from scripts.seed_knowledge_base import seed_documents  # noqa: E402

DOCS_DIR = REPO_ROOT / "documents"
REPORT_PATH = BACKEND_DIR / "ml" / "reports" / "rag_evaluation.csv"

# Paraphrased & factual e-commerce queries covering all 4 policy documents
BENCHMARK_QUERIES = [
    {
        "query": "I want my money back for a broken item I bought last week",
        "expected_doc": "Refund & Return Policy",
        "expected_fact": "30 calendar days",
    },
    {
        "query": "How long will it take for the money to show up on my Visa card?",
        "expected_doc": "Refund & Return Policy",
        "expected_fact": "5 to 7 business days",
    },
    {
        "query": "Can I get a refund on a gift card I purchased?",
        "expected_doc": "Refund & Return Policy",
        "expected_fact": "non-refundable",
    },
    {
        "query": "When do digital wallet refunds arrive?",
        "expected_doc": "Refund & Return Policy",
        "expected_fact": "24 to 48 hours",
    },
    {
        "query": "How many days does standard domestic delivery take?",
        "expected_doc": "Shipping & Delivery Policy",
        "expected_fact": "3 to 5 business days",
    },
    {
        "query": "My parcel tracking hasn't moved in 4 days, what happens now?",
        "expected_doc": "Shipping & Delivery Policy",
        "expected_fact": "72 hours",
    },
    {
        "query": "Can I update my delivery address after the carrier picked it up?",
        "expected_doc": "Shipping & Delivery Policy",
        "expected_fact": "Shipped",
    },
    {
        "query": "What is the cutoff time for express 1-2 day delivery?",
        "expected_doc": "Shipping & Delivery Policy",
        "expected_fact": "2:00 PM",
    },
    {
        "query": "Do you accept PayPal or Apple Pay at checkout?",
        "expected_doc": "Payment, Billing & Cancellation Policy",
        "expected_fact": "Apple Pay",
    },
    {
        "query": "My payment failed but money is missing from my bank account",
        "expected_doc": "Payment, Billing & Cancellation Policy",
        "expected_fact": "authorization hold",
    },
    {
        "query": "Will I be charged a penalty if I cancel my order right away?",
        "expected_doc": "Payment, Billing & Cancellation Policy",
        "expected_fact": "60 minutes",
    },
    {
        "query": "How do I avoid getting billed again for my subscription?",
        "expected_doc": "Payment, Billing & Cancellation Policy",
        "expected_fact": "next billing cycle",
    },
    {
        "query": "Someone broke into my profile and placed orders I didn't make",
        "expected_doc": "Account & Security Policy",
        "expected_fact": "URGENT",
    },
    {
        "query": "I entered the wrong password too many times and got locked out",
        "expected_doc": "Account & Security Policy",
        "expected_fact": "30 minutes",
    },
    {
        "query": "How long is the forgot password email link valid?",
        "expected_doc": "Account & Security Policy",
        "expected_fact": "15 minutes",
    },
    {
        "query": "How many days does it take to erase my user account?",
        "expected_doc": "Account & Security Policy",
        "expected_fact": "7 days",
    },
]


def evaluate_provider(provider_name: str) -> dict:
    os.environ["EMBEDDING_PROVIDER"] = provider_name
    rag_embeddings._load_embedder.cache_clear()
    info = rag_embeddings.get_embedder_info()

    engine = create_engine("sqlite:///:memory:")
    Session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    Base.metadata.create_all(bind=engine)

    with Session() as db:
        seed_documents(db, docs_dir=DOCS_DIR)

        hit_at_1 = 0
        hit_at_3 = 0
        fact_found_at_3 = 0
        mrr_sum = 0.0
        misses = []

        for item in BENCHMARK_QUERIES:
            results = search_chunks(db, item["query"], top_k=3, min_score=0.0)
            titles = [r["document_title"] for r in results]
            combined_text = " ".join(r["content"].lower() for r in results)

            if titles and titles[0] == item["expected_doc"]:
                hit_at_1 += 1
            else:
                misses.append((item["query"], item["expected_doc"], titles[:1]))

            if item["expected_doc"] in titles:
                hit_at_3 += 1
                rank = titles.index(item["expected_doc"]) + 1
                mrr_sum += 1.0 / rank

            if item["expected_fact"].lower() in combined_text:
                fact_found_at_3 += 1

    total = len(BENCHMARK_QUERIES)
    return {
        "Embedder": info["model_name"],
        "Queries": total,
        "Hit@1": round(hit_at_1 / total, 4),
        "Hit@3": round(hit_at_3 / total, 4),
        "MRR@3": round(mrr_sum / total, 4),
        "Fact_Recall@3": round(fact_found_at_3 / total, 4),
        "misses": misses,
    }


def main() -> None:
    print("=" * 65)
    print("RAG RETRIEVAL BENCHMARK (16 Paraphrased Policy Queries)")
    print("=" * 65)

    rows = []
    for provider in ["hashing", "sentence_transformers"]:
        result = evaluate_provider(provider)
        misses = result.pop("misses")
        rows.append(result)
        print(f"\nEmbedder: {result['Embedder']}")
        print(
            f"  Hit@1: {result['Hit@1']:.2%} | Hit@3: {result['Hit@3']:.2%} | "
            f"MRR@3: {result['MRR@3']:.4f} | Fact Recall@3: {result['Fact_Recall@3']:.2%}"
        )
        if misses:
            print("  Top-1 Misses:")
            for q, exp, got in misses:
                print(f"    - '{q}' (expected {exp}, got {got})")

    df = pd.DataFrame(rows)
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(REPORT_PATH, index=False)
    print("\nSaved benchmark report to:", REPORT_PATH)
    print(df.to_string(index=False))


if __name__ == "__main__":
    main()
