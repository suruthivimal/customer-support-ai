
from datetime import datetime

from pydantic import BaseModel, EmailStr, ConfigDict


class CustomerCreate(BaseModel):

    full_name: str

    email: EmailStr


class CustomerResponse(BaseModel):

    id: int

    full_name: str

    email: EmailStr

    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
