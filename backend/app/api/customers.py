from fastapi import APIRouter, Depends
from app.core.dependencies import require_roles

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import select

from app.database import get_db
from app.models.customer import Customer
from app.schemas.customer import (
    CustomerCreate,
    CustomerResponse
)

router = APIRouter(
    dependencies=[
        Depends(require_roles(["admin", "agent"]))
    ]
)


# Create customer
@router.post("/", response_model=CustomerResponse, status_code=201)
def create_customer(
    customer_data: CustomerCreate,
    db: Session = Depends(get_db)
):

    existing_customer = db.scalar(
        select(Customer).where(
            Customer.email == str(customer_data.email)
        )
    )

    if existing_customer:
        raise HTTPException(
            status_code=409,
            detail="Customer already exists"
        )

    customer = Customer(
        full_name=customer_data.full_name,
        email=str(customer_data.email)
    )

    db.add(customer)
    db.commit()
    db.refresh(customer)

    return customer


# Get all customers
@router.get("/", response_model=list[CustomerResponse])
def get_customers(
    db: Session = Depends(get_db)
):

    return db.scalars(
        select(Customer).order_by(Customer.id)
    ).all()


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
