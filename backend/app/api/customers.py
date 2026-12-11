from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import or_, select

from app.core.dependencies import require_roles

from app.database import get_db
from app.models.customer import Customer
from app.schemas.customer import (
    CustomerCreate,
    CustomerResponse
)

router = APIRouter(
    dependencies=[
        Depends(require_roles("admin", "agent"))
    ]
)


# Create customer
@router.post("", response_model=CustomerResponse, status_code=201, include_in_schema=False)
@router.post("/", response_model=CustomerResponse, status_code=201)
def create_customer(
    customer_data: CustomerCreate,
    db: Session = Depends(get_db)
):

    email = str(customer_data.email).lower()

    existing_customer = db.scalar(
        select(Customer).where(
            Customer.email == email
        )
    )

    if existing_customer:
        raise HTTPException(
            status_code=409,
            detail="Customer already exists"
        )

    customer = Customer(
        full_name=customer_data.full_name,
        email=email
    )

    db.add(customer)
    db.commit()
    db.refresh(customer)

    return customer


# Get all customers with optional search and pagination
@router.get("", response_model=list[CustomerResponse], include_in_schema=False)
@router.get("/", response_model=list[CustomerResponse])
def get_customers(
    search: Annotated[str | None, Query(min_length=1, max_length=200)] = None,
    skip: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    db: Session = Depends(get_db)
):
    statement = select(Customer)

    if search and search.strip():
        search_term = f"%{search.strip()}%"
        statement = statement.where(
            or_(
                Customer.full_name.ilike(search_term),
                Customer.email.ilike(search_term),
            )
        )

    statement = statement.order_by(Customer.id).offset(skip).limit(limit)
    return db.scalars(statement).all()


# Get customer by ID
@router.get("/{customer_id}", response_model=CustomerResponse)
def get_customer(
    customer_id: int,
    db: Session = Depends(get_db)
):

    customer = db.get(Customer, customer_id)

    if customer is None:
        raise HTTPException(
            status_code=404,
            detail="Customer not found"
        )

    return customer
