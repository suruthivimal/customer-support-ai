
import joblib
from pathlib import Path

# Path to the trained model
MODEL_PATH = Path("ml/models/hierarchical_intent_classifier.pkl")

print("=" * 60)
print("HIERARCHICAL INTENT CLASSIFIER - MODEL INSPECTION")
print("=" * 60)

# Load model bundle
bundle = joblib.load(MODEL_PATH)

# Inspect bundle
print("\n1. Bundle type:")
print(type(bundle))

if isinstance(bundle, dict):

    print("\n2. Available keys:")
    for key in bundle.keys():
        print("-", key)

    print("\n3. Component details:")

    for key, value in bundle.items():
        print(f"\n{key}:")
        print("Type:", type(value))

        if key == "intent_to_category":
            print("Number of mappings:", len(value))
            print("\nIntent mappings:")
            for intent, category in value.items():
                print(f"{intent} -> {category}")

        elif key == "metadata":
            print(value)

        elif key == "model":
            print("Model pipeline:")
            print(value)

else:
    print("\nUnexpected bundle structure.")
    print(bundle)
