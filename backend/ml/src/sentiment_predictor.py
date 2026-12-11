import os
import re
from functools import lru_cache
from pathlib import Path

import joblib

MODEL_PATH = (
    Path(__file__).resolve().parents[1]
    / "models"
    / "sentiment_classifier.pkl"
)

DEFAULT_TRANSFORMER_MODEL = "cardiffnlp/twitter-roberta-base-sentiment-latest"
VALID_SENTIMENTS = {"negative", "neutral", "positive"}


def preprocess_text(text: str) -> str:
    """Preprocess text for the baseline TF-IDF + LinearSVC sentiment model."""
    text = text.lower()
    text = re.sub(r"https?://\S+|www\.\S+", " ", text)
    text = re.sub(r"@\w+", " USER ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def preprocess_for_transformer(text: str) -> str:
    """Light cased normalization matching twitter-roberta-base-sentiment-latest."""
    text = re.sub(r"https?://\S+|www\.\S+", "http", text)
    text = re.sub(r"@\w+", "@user", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


@lru_cache(maxsize=1)
def load_sentiment_model():
    """
    Load the sentiment model once. Defaults to the pretrained 3-class
    RoBERTa transformer when available, falling back to the saved LinearSVC
    bundle if SENTIMENT_PROVIDER=sklearn or transformers/torch are unavailable.
    """
    provider = os.getenv("SENTIMENT_PROVIDER", "auto").strip().lower()
    model_id = os.getenv("SENTIMENT_MODEL_NAME", DEFAULT_TRANSFORMER_MODEL).strip()

    if provider in ("auto", "transformer"):
        try:
            import torch
            from transformers import AutoModelForSequenceClassification, AutoTokenizer

            try:
                tokenizer = AutoTokenizer.from_pretrained(
                    model_id, local_files_only=True
                )
                model = AutoModelForSequenceClassification.from_pretrained(
                    model_id, local_files_only=True
                )
            except Exception:
                tokenizer = AutoTokenizer.from_pretrained(model_id)
                model = AutoModelForSequenceClassification.from_pretrained(model_id)

            model.eval()
            return ("transformer", tokenizer, model, torch, model_id)
        except Exception:
            if provider == "transformer":
                raise

    if not MODEL_PATH.exists():
        raise FileNotFoundError(f"Sentiment model not found: {MODEL_PATH}")

    bundle = joblib.load(MODEL_PATH)
    return ("sklearn", bundle, None, None, "LinearSVC")


def predict_sentiment(message: str) -> dict:
    """Predict customer message sentiment ('negative', 'neutral', or 'positive')."""
    if not isinstance(message, str) or not message.strip():
        raise ValueError("Message cannot be empty.")

    loaded = load_sentiment_model()
    kind = loaded[0]

    if kind == "transformer":
        _, tokenizer, model, torch, _ = loaded
        cleaned = preprocess_for_transformer(message)
        inputs = tokenizer(
            cleaned,
            return_tensors="pt",
            truncation=True,
            max_length=512,
        )
        with torch.inference_mode():
            logits = model(**inputs).logits[0]
            pred_idx = int(torch.argmax(logits).item())

        raw_label = str(model.config.id2label[pred_idx]).strip().lower()
        if raw_label not in VALID_SENTIMENTS:
            label_map = {"label_0": "negative", "label_1": "neutral", "label_2": "positive"}
            raw_label = label_map.get(raw_label, "neutral")

        return {"sentiment": raw_label}

    _, bundle, _, _, _ = loaded
    vectorizer = bundle["vectorizer"]
    model = bundle["model"]
    cleaned_message = preprocess_text(message)
    features = vectorizer.transform([cleaned_message])
    prediction = model.predict(features)[0]
    return {"sentiment": str(prediction)}
