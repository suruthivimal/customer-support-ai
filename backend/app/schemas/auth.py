
from pydantic import (
    BaseModel,
    EmailStr,
    Field,
    ConfigDict
)

from datetime import datetime


# Registration request
class UserRegister(BaseModel):

    full_name: str = Field(
        min_length=2,
        max_length=150
    )

    email: EmailStr

    password: str = Field(
        min_length=12,
        max_length=128
    )


# Login token response
class TokenResponse(BaseModel):

    access_token: str

    token_type: str = "bearer"


# Current logged-in user response
class UserResponse(BaseModel):

    id: int

    full_name: str

    email: EmailStr

    role: str

    is_active: bool

    customer_id: int | None

    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
