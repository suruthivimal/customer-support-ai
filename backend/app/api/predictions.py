
from fastapi import APIRouter, Depends, HTTPException

from app.core.dependencies import get_current_active_user
from app.models.user import User

from app.schemas.prediction import (
    PredictionRequest,
    PredictionResponse
)

from ml.src.predictor import predict_ticket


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

        # Run ML prediction
        result = predict_ticket(request.message)

        return result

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
