import os
import sys
import time
from pathlib import Path

import pandas as pd
from sklearn.metrics import accuracy_score, f1_score

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from ml.src import sentiment_predictor as sp  # noqa: E402

TEST_CSV = BACKEND_DIR / "ml" / "data" / "sentiment" / "test.csv"
REPORT_PATH = BACKEND_DIR / "ml" / "reports" / "sentiment_comparison.csv"

# 24 realistic e-commerce customer support messages (including polite-but-frustrated)
SUPPORT_BENCHMARK = [
    ("I am very happy with your customer service!", "positive"),
    ("Thank you so much for resolving my issue so quickly!", "positive"),
    ("Great experience, my replacement arrived early and works perfectly.", "positive"),
    ("Appreciate the fast refund and helpful agent!", "positive"),
    ("Love the product quality and packaging, thank you.", "positive"),
    ("Your team went above and beyond to help me today.", "positive"),
    ("Everything was smooth and my order arrived on time. Thanks!", "positive"),
    ("Super satisfied with how quickly my account was restored.", "positive"),
    ("What payment methods do you accept on your store?", "neutral"),
    ("Can you tell me how to update my account email?", "neutral"),
    ("How many days does standard domestic shipping usually take?", "neutral"),
    ("Where can I download the PDF invoice for my last purchase?", "neutral"),
    ("Do you offer express shipping for international orders?", "neutral"),
    ("How do I subscribe or unsubscribe from your newsletter?", "neutral"),
    ("Could you share the link to check your refund policy?", "neutral"),
    ("I would like to know the status of order #4821.", "neutral"),
    ("I am disappointed with the support I received.", "negative"),
    ("Could you please help? I was charged twice and still have not received my refund.", "negative"),
    ("My package arrived broken and nobody has replied to me for 5 days.", "negative"),
    ("Please help me, I cannot log in and my order is missing.", "negative"),
    ("My card payment failed twice and money was deducted from my bank.", "negative"),
    ("This is the third time my delivery was delayed without any update.", "negative"),
    ("I received the wrong item again and need this fixed immediately.", "negative"),
    ("Kindly cancel my subscription, I was billed even after turning off auto-renew.", "negative"),
]


def eval_provider(provider: str, tweeteval_df: pd.DataFrame) -> dict:
    os.environ["SENTIMENT_PROVIDER"] = provider
    sp.load_sentiment_model.cache_clear()

    # Warm up load
    t0 = time.time()
    sp.load_sentiment_model()
    load_s = round(time.time() - t0, 2)

    # 1. Support-domain benchmark (24 messages)
    sup_texts = [x[0] for x in SUPPORT_BENCHMARK]
    sup_true = [x[1] for x in SUPPORT_BENCHMARK]
    t1 = time.time()
    sup_pred = [sp.predict_sentiment(txt)["sentiment"] for txt in sup_texts]
    sup_s = round(time.time() - t1, 3)

    sup_acc = accuracy_score(sup_true, sup_pred)
    sup_f1 = f1_score(sup_true, sup_pred, average="macro")
    sup_misses = [
        (txt, exp, got)
        for txt, exp, got in zip(sup_texts, sup_true, sup_pred)
        if exp != got
    ]

    # 2. TweetEval stratified sample (1,200 rows)
    te_texts = tweeteval_df["text"].astype(str).tolist()
    te_true = tweeteval_df["sentiment"].astype(str).tolist()
    t2 = time.time()
    te_pred = [sp.predict_sentiment(txt)["sentiment"] for txt in te_texts]
    te_s = round(time.time() - t2, 2)

    te_acc = accuracy_score(te_true, te_pred)
    te_f1 = f1_score(te_true, te_pred, average="macro")

    return {
        "Provider": provider,
        "Support_24_Acc": round(sup_acc, 4),
        "Support_24_MacroF1": round(sup_f1, 4),
        "TweetEval_Sample_Acc": round(te_acc, 4),
        "TweetEval_Sample_MacroF1": round(te_f1, 4),
        "Load_Sec": load_s,
        "TweetEval_Sec": te_s,
        "Support_Sec": sup_s,
        "misses": sup_misses,
    }


def main() -> None:
    df = pd.read_csv(TEST_CSV)
    sample_df = (
        df.groupby("sentiment", group_keys=False)
        .sample(n=400, random_state=42)
        .reset_index(drop=True)
    )

    print("=" * 70)
    print(f"SENTIMENT BENCHMARK (Support 24 msgs + TweetEval {len(sample_df)} stratified sample)")
    print("=" * 70)

    rows = []
    for provider in ["sklearn", "transformer"]:
        res = eval_provider(provider, sample_df)
        misses = res.pop("misses")
        rows.append(res)
        print(f"\nProvider: {provider}")
        print(
            f"  Support Benchmark (24): Acc={res['Support_24_Acc']:.2%} | MacroF1={res['Support_24_MacroF1']:.4f} ({res['Support_Sec']}s)"
        )
        print(
            f"  TweetEval Sample ({len(sample_df)}): Acc={res['TweetEval_Sample_Acc']:.2%} | MacroF1={res['TweetEval_Sample_MacroF1']:.4f} ({res['TweetEval_Sec']}s)"
        )
        if misses:
            print("  Support Benchmark Misses:")
            for txt, exp, got in misses:
                print(f"    - [{exp} -> {got}] {txt}")

    out_df = pd.DataFrame(rows)
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    out_df.to_csv(REPORT_PATH, index=False)
    print("\nSaved benchmark to:", REPORT_PATH)
    print(out_df.to_string(index=False))


if __name__ == "__main__":
    main()
