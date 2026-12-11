
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Response,
    status
)

from fastapi.security import OAuth2PasswordRequestForm

from sqlalchemy.orm import Session
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from typing import Annotated

from app.database import get_db

from app.models.user import User, UserRole
from app.models.customer import Customer

from app.schemas.auth import (
    UserRegister,
    UserResponse,
    TokenResponse
)

from app.core.security import (
    hash_password,
    verify_password,
    create_access_token
)

from app.core.config import (
    ACCESS_TOKEN_EXPIRE_MINUTES,
    AUTH_COOKIE_NAME,
    AUTH_COOKIE_SAMESITE,
    AUTH_COOKIE_SECURE,
)
from app.core.dependencies import get_current_active_user
from app.core.rate_limit import rate_limit_login


router = APIRouter()


# Customer registration
@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED
)
def register_user(
    user_data: UserRegister,
    db: Session = Depends(get_db)
):

    email = str(user_data.email).lower()

    existing_user = db.scalar(
        select(User).where(User.email == email)
    )

    if existing_user:
        raise HTTPException(
            status_code=409,
            detail="Email is already registered"
        )

    customer = Customer(
        full_name=user_data.full_name,
        email=email
    )

    try:

        db.add(customer)

        # Get customer ID before creating user
        db.flush()

        user = User(
            full_name=user_data.full_name,
            email=email,
            hashed_password=hash_password(user_data.password),
            role=UserRole.CUSTOMER.value,
            is_active=True,
            customer_id=customer.id
        )

        db.add(user)

        db.commit()

        db.refresh(user)

        return user

    except IntegrityError:

        db.rollback()

        raise HTTPException(
            status_code=409,
            detail="Account already exists"
        )


# User login (rate-limited; sets HttpOnly cookie and returns Bearer token)
@router.post(
    "/token",
    response_model=TokenResponse
)
def login(
    form_data: Annotated[
        OAuth2PasswordRequestForm,
        Depends()
    ],
    db: Session = Depends(get_db),
    response: Response = None,
    _: None = Depends(rate_limit_login),
):

    email = form_data.username.lower()

    user = db.scalar(
        select(User).where(User.email == email)
    )

    if user is None or not verify_password(
        form_data.password,
        user.hashed_password
    ):

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"}
        )

    if not user.is_active:

        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive"
        )

    access_token = create_access_token(user.id)

    if response is not None:
        response.set_cookie(
            key=AUTH_COOKIE_NAME,
            value=access_token,
            httponly=True,
            secure=AUTH_COOKIE_SECURE,
            samesite=AUTH_COOKIE_SAMESITE,
            max_age=ACCESS_TOKEN_EXPIRE_MINUTES * 60,
            path="/",
        )

    return {
        "access_token": access_token,
        "token_type": "bearer"
    }


# Logout and clear HttpOnly auth cookie
@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(
        key=AUTH_COOKIE_NAME,
        httponly=True,
        secure=AUTH_COOKIE_SECURE,
        samesite=AUTH_COOKIE_SAMESITE,
        path="/",
    )
    return {"message": "Logged out successfully"}


# Get current logged-in user
@router.get(
    "/me",
    response_model=UserResponse
)
def get_me(
    current_user: Annotated[
        User,
        Depends(get_current_active_user)
    ]
):

    return current_user
