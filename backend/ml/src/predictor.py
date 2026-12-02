
"""
Customer Support Intelligence Platform
ML Prediction Service

Responsibilities:
1. Load the trained hierarchical intent classifier.
2. Predict customer ticket intent.
3. Map predicted intent to its category.
4. Calculate a decision-score margin.
"""

import joblib
import numpy as np

from functools import lru_cache
from pathlib import Path

REVIEW_MARGIN_THRESHOLD = 0.75
# --------------------------------------------------
# MODEL CONFIGURATION
# --------------------------------------------------

MODEL_PATH = (
    Path(__file__).resolve().parents[1]
    / "models"
    / "hierarchical_intent_classifier.pkl"
)


# --------------------------------------------------
# LOAD TRAINED MODEL
# --------------------------------------------------

@lru_cache(maxsize=1)
def load_model():
    """
    Load the trained model bundle only once.
    """

    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Model file not found: {MODEL_PATH}"
        )

    bundle = joblib.load(MODEL_PATH)

    if not isinstance(bundle, dict):
        raise ValueError("Invalid model bundle format.")

    required_keys = {"model", "intent_to_category"}

    if not required_keys.issubset(bundle.keys()):
        raise ValueError(
            "Model bundle is missing required components."
        )

    model = bundle["model"]
    intent_to_category = bundle["intent_to_category"]

    return model, intent_to_category


# --------------------------------------------------
# PREDICT CUSTOMER TICKET
# --------------------------------------------------

def predict_ticket(message: str) -> dict:
    """
    Predict the intent and category of a customer ticket.

    Args:
        message: Customer's ticket description.

    Returns:
        Dictionary containing predicted intent,
        category and decision-score margin.
    """

    # Validate input
    if not isinstance(message, str):
        raise TypeError("Message must be a string.")

    message = message.strip()

    if not message:
        raise ValueError("Message cannot be empty.")

    # Load model
    model, intent_to_category = load_model()

    # Predict intent
    predicted_intent = model.predict([message])[0]

    # Map intent to category
    predicted_category = intent_to_category.get(
        predicted_intent
    )

    if predicted_category is None:
        raise ValueError(
            f"No category mapping found for: {predicted_intent}"
        )

    # Calculate decision-score margin
    classifier = model.named_steps["classifier"]

    decision_scores = model.decision_function([message])

    if decision_scores.ndim == 2:
        scores = decision_scores[0]

        sorted_scores = np.sort(scores)

        if len(sorted_scores) >= 2:
            decision_margin = float(
                sorted_scores[-1] - sorted_scores[-2]
            )
        else:
            decision_margin = None
    else:
        decision_margin = None

    needs_review = (
        decision_margin is None
        or decision_margin < REVIEW_MARGIN_THRESHOLD
    )

    # Return prediction
    return {
        "predicted_intent": str(predicted_intent),
        "predicted_category": str(predicted_category),
        "decision_margin": decision_margin,
        "needs_review": needs_review
    }
