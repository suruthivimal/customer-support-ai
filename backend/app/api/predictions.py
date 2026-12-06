
from fastapi import APIRouter, Depends, HTTPException

from app.core.dependencies import get_current_active_user
from app.models.user import User

from app.schemas.prediction import (
    PredictionRequest,
    PredictionResponse
)

from ml.src.predictor import predict_ticket
from ml.src.sentiment_predictor import predict_sentiment


router = APIRouter()


# --------------------------------------------------
# CLASSIFY CUSTOMER MESSAGE
# --------------------------------------------------

@router.post(
    "/classify",
    response_model=PredictionResponse
)
def classify_message(
    request: PredictionRequest,
    current_user: User = Depends(get_current_active_user)
):

    try:

        # Run ML predictions
        result = predict_ticket(request.message)
        sentiment_result = predict_sentiment(request.message)

        return {
            **result,
            "sentiment": sentiment_result["sentiment"]
        }

    except (FileNotFoundError, ValueError) as error:

        raise HTTPException(
            status_code=503,
            detail=f"Prediction service unavailable: {str(error)}"
        )

    except Exception:

        raise HTTPException(
            status_code=500,
            detail="An unexpected prediction error occurred."
        )
