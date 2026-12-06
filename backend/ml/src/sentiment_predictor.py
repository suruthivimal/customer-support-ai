
import re
import joblib

from pathlib import Path
from functools import lru_cache


MODEL_PATH = (
    Path(__file__).resolve().parents[1]
    / "models"
    / "sentiment_classifier.pkl"
)


def preprocess_text(text: str) -> str:
    """Preprocess text using the same logic as model training."""

    text = text.lower()

    # Remove URLs
    text = re.sub(
        r"https?://\S+|www\.\S+",
        " ",
        text
    )

    # Replace user mentions
    text = re.sub(
        r"@\w+",
        " USER ",
        text
    )

    # Remove extra whitespace
    text = re.sub(
        r"\s+",
        " ",
        text
    ).strip()

    return text


@lru_cache(maxsize=1)
def load_sentiment_model():
    """Load the trained model only once."""

    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Sentiment model not found: {MODEL_PATH}"
        )

    return joblib.load(MODEL_PATH)


def predict_sentiment(message: str) -> dict:
    """Predict customer message sentiment."""

    if not isinstance(message, str) or not message.strip():
        raise ValueError("Message cannot be empty.")

    bundle = load_sentiment_model()

    vectorizer = bundle["vectorizer"]
    model = bundle["model"]

    cleaned_message = preprocess_text(message)

    features = vectorizer.transform([cleaned_message])

    prediction = model.predict(features)[0]

    return {
        "sentiment": str(prediction)
    }
