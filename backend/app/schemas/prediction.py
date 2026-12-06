
from pydantic import BaseModel, Field, field_validator


class PredictionRequest(BaseModel):

    message: str = Field(
        min_length=1,
        max_length=5000,
        description="Customer support message to classify"
    )

    @field_validator("message")
    @classmethod
    def validate_message(cls, value: str) -> str:

        value = value.strip()

        if not value:
            raise ValueError("Message cannot be empty.")

        return value


class PredictionResponse(BaseModel):

    predicted_intent: str

    predicted_category: str

    decision_margin: float | None

    needs_review: bool

    sentiment: str
