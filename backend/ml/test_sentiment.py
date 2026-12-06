
from ml.src.sentiment_predictor import predict_sentiment


messages = [
    "I am very happy with your customer service!",
    "I am disappointed with the support I received.",
    "Can you tell me how to update my account?"
]

for message in messages:

    result = predict_sentiment(message)

    print("Message:", message)
    print("Prediction:", result["sentiment"])
    print("-" * 50)
