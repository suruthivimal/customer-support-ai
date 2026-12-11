
from typing import Annotated

import jwt

from jwt.exceptions import InvalidTokenError

from fastapi import (
    Depends,
    HTTPException,
    Request,
    status
)

from fastapi.security import OAuth2PasswordBearer

from sqlalchemy.orm import Session

from app.database import get_db

from app.core.config import (
    SECRET_KEY,
    ALGORITHM,
    AUTH_COOKIE_NAME,
)

from app.models.user import User


# Extract bearer token from Authorization header (or fall back to HttpOnly cookie)
oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl="/api/v1/auth/token",
    auto_error=False,
)


# Authenticate the current user
def get_current_user(
    request: Request,
    token: Annotated[str | None, Depends(oauth2_scheme)],
    db: Session = Depends(get_db)
):

    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired authentication token",
        headers={"WWW-Authenticate": "Bearer"}
    )

    resolved_token = token or request.cookies.get(AUTH_COOKIE_NAME)
    if not resolved_token:
        raise credentials_exception

    try:

        payload = jwt.decode(
            resolved_token,
            SECRET_KEY,
            algorithms=[ALGORITHM]
        )

        user_id = payload.get("sub")

        if user_id is None:
            raise credentials_exception

        user = db.get(User, int(user_id))

    except (InvalidTokenError, ValueError, TypeError):
        raise credentials_exception

    if user is None:
        raise credentials_exception

    return user


# Verify account is active
def get_current_active_user(
    current_user: Annotated[
        User,
        Depends(get_current_user)
    ]
):

    if not current_user.is_active:

        raise HTTPException(
            status_code=403,
            detail="User account is inactive"
        )

    return current_user


# Role-based access control
def require_roles(*allowed_roles: str):

    def role_checker(
        current_user: Annotated[
            User,
            Depends(get_current_active_user)
        ]
    ):

        if current_user.role not in allowed_roles:

            raise HTTPException(
                status_code=403,
                detail="You do not have permission to access this resource"
            )

        return current_user

    return role_checker
