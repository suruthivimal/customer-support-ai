
from src.predictor import predict_ticket


# Sample customer support messages
test_messages = [
    "I haven't received my refund yet.",
    "I want to cancel my order.",
    "I forgot my account password.",
    "How can I track my shipment?",
    "I am unable to make a payment.",
    "I want to speak with a customer service agent.",
    "I would like to delete my account.",
    "I have not received my invoice."
]


print("=" * 65)
print("CUSTOMER SUPPORT - ML PREDICTION TEST")
print("=" * 65)

for index, message in enumerate(test_messages, start=1):

    print(f"\nTest Case {index}")
    print("-" * 50)

    print("Customer Message:", message)

    try:
        result = predict_ticket(message)

        print("Predicted Intent:", result["predicted_intent"])
        print("Predicted Category:", result["predicted_category"])
        print("Decision Margin:", result["decision_margin"])

    except Exception as error:
        print("Prediction Error:", error)

print("\n" + "=" * 65)
print("TESTING COMPLETED")
print("=" * 65)
