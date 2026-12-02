
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, classification_report


# --------------------------------------------------
# 1. Load the trained model
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent

MODEL_PATH = BASE_DIR / "models" / "hierarchical_intent_classifier.pkl"
TEST_PATH = BASE_DIR / "data" / "processed" / "test_intent_clean.csv"
OUTPUT_DIR = BASE_DIR / "data" / "processed"

bundle = joblib.load(MODEL_PATH)

model = bundle["model"]
intent_to_category = bundle["intent_to_category"]

print("Model loaded successfully.")
print("Number of intents:", len(intent_to_category))


# --------------------------------------------------
# 2. Load the test dataset
# --------------------------------------------------

df = pd.read_csv(TEST_PATH)

required_columns = {
    "instruction",
    "normalized_instruction",
    "category",
    "intent",
}

missing_columns = required_columns - set(df.columns)

if missing_columns:
    raise ValueError(f"Missing columns: {missing_columns}")

print("\nTest dataset shape:", df.shape)


# --------------------------------------------------
# 3. Evaluate each text representation
# --------------------------------------------------

def evaluate_predictions(text_column):

    print("\n" + "=" * 65)
    print(f"EVALUATION USING: {text_column}")
    print("=" * 65)

    messages = df[text_column].fillna("").astype(str).tolist()

    # Predict intents
    predicted_intents = model.predict(messages)

    # Convert predicted intents into categories
    predicted_categories = [
        intent_to_category.get(intent, "UNKNOWN")
        for intent in predicted_intents
    ]

    # Calculate decision margins
    scores = model.decision_function(messages)

    if scores.ndim == 1:
        margins = np.abs(scores)
    else:
        sorted_scores = np.sort(scores, axis=1)
        margins = sorted_scores[:, -1] - sorted_scores[:, -2]

    # Compare with actual labels
    actual_intents = df["intent"].astype(str).to_numpy()
    actual_categories = df["category"].astype(str).to_numpy()

    intent_correct = predicted_intents == actual_intents
    category_correct = (
        np.array(predicted_categories) == actual_categories
    )

    # Intent evaluation
    print("\nINTENT EVALUATION")
    print("-" * 40)

    print(
        "Accuracy:",
        round(accuracy_score(actual_intents, predicted_intents), 4)
    )

    print(
        classification_report(
            actual_intents,
            predicted_intents,
            zero_division=0
        )
    )

    # Category evaluation
    print("\nCATEGORY EVALUATION")
    print("-" * 40)

    print(
        "Accuracy:",
        round(accuracy_score(actual_categories, predicted_categories), 4)
    )

    print(
        classification_report(
            actual_categories,
            predicted_categories,
            zero_division=0
        )
    )

    # Decision margin analysis
    print("\nDECISION MARGIN ANALYSIS")
    print("-" * 40)

    results = pd.DataFrame({
        "message": messages,
        "actual_intent": actual_intents,
        "predicted_intent": predicted_intents,
        "actual_category": actual_categories,
        "predicted_category": predicted_categories,
        "decision_margin": margins,
        "intent_correct": intent_correct,
        "category_correct": category_correct,
    })

    for label, mask in [
        ("Correct intent predictions", intent_correct),
        ("Incorrect intent predictions", ~intent_correct),
    ]:

        selected_margins = results.loc[mask, "decision_margin"]

        print(f"\n{label}:")
        print("Count:", len(selected_margins))

        if len(selected_margins) > 0:
            print(
                selected_margins.describe(
                    percentiles=[0.10, 0.25, 0.50, 0.75, 0.90]
                ).round(4)
            )

    # Save detailed predictions
    output_path = OUTPUT_DIR / f"prediction_quality_{text_column}.csv"

    results.to_csv(output_path, index=False)

    print("\nDetailed results saved to:")
    print(output_path)

    return results


# --------------------------------------------------
# 4. Run both evaluations
# --------------------------------------------------

original_results = evaluate_predictions("instruction")

normalized_results = evaluate_predictions("normalized_instruction")

print("\nEvaluation completed.")
