
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Response
)

from sqlalchemy.orm import Session
from sqlalchemy import select

from app.database import get_db

from app.models.ticket import Ticket
from app.models.customer import Customer
from app.models.user import User

from app.schemas.ticket import (
    TicketCreate,
    TicketUpdate,
    TicketResponse
)

from app.core.dependencies import (
    get_current_active_user,
    require_roles
)

from ml.src.predictor import predict_ticket

from app.services.priority_engine import predict_priority

router = APIRouter()


# Create ticket with automatic ML classification
@router.post("/", response_model=TicketResponse, status_code=201)
def create_ticket(
    ticket_data: TicketCreate,
    current_user: Annotated[
        User,
        Depends(get_current_active_user)
    ],
    db: Session = Depends(get_db)
):

    # Customers can only create tickets for themselves
    if current_user.role == "customer":

        if ticket_data.customer_id is not None:
            if ticket_data.customer_id != current_user.customer_id:
                raise HTTPException(
                    status_code=403,
                    detail="You cannot create tickets for another customer"
                )

        customer_id = current_user.customer_id

        if customer_id is None:
            raise HTTPException(
                status_code=400,
                detail="Customer account is not linked"
            )

    # Admins and agents can create tickets for customers
    elif current_user.role in ["admin", "agent"]:

        customer_id = ticket_data.customer_id

        if customer_id is None:
            raise HTTPException(
                status_code=400,
                detail="Customer ID is required"
            )

    else:

        raise HTTPException(
            status_code=403,
            detail="Permission denied"
        )

    customer = db.get(Customer, customer_id)

    if customer is None:
        raise HTTPException(
            status_code=404,
            detail="Customer not found"
        )

    # Combine title and description for ML prediction
    message = f"{ticket_data.title} {ticket_data.description}"

    # Generate ML prediction
    try:
        prediction = predict_ticket(message)

    except (FileNotFoundError, ValueError) as error:
        raise HTTPException(
            status_code=503,
            detail=f"Ticket classification service unavailable: {str(error)}"
        )

    # Predict ticket priority
    predicted_priority = predict_priority(
        ticket_data.title,
        ticket_data.description
    )

    #create ticket with ML prediction results
    ticket = Ticket(
        title=ticket_data.title,
        description=ticket_data.description,

        # ML classification
        category=prediction["predicted_category"],
        predicted_intent=prediction["predicted_intent"],
        prediction_margin=prediction["decision_margin"],

        # Automatic priority assignment
        priority=predicted_priority,

        needs_review=prediction["needs_review"],

        customer_id=customer_id
    )

    db.add(ticket)
    db.commit()
    db.refresh(ticket)

    return ticket


# Retrieve tickets
@router.get("/", response_model=list[TicketResponse])
def get_tickets(
    current_user: Annotated[
        User,
        Depends(get_current_active_user)
    ],
    skip: int = 0,
    limit: int = 20,
    db: Session = Depends(get_db)
):

    statement = select(Ticket)

    # Customers can only see their own tickets
    if current_user.role == "customer":

        statement = statement.where(
            Ticket.customer_id == current_user.customer_id
        )

    statement = (
        statement
        .order_by(Ticket.id.desc())
        .offset(skip)
        .limit(min(max(limit, 1), 100))
    )

    return db.scalars(statement).all()


# Retrieve one ticket
@router.get("/{ticket_id}", response_model=TicketResponse)
def get_ticket(
    ticket_id: int,
    current_user: Annotated[
        User,
        Depends(get_current_active_user)
    ],
    db: Session = Depends(get_db)
):

    ticket = db.get(Ticket, ticket_id)

    if ticket is None:
        raise HTTPException(
            status_code=404,
            detail="Ticket not found"
        )

    if current_user.role == "customer":

        if ticket.customer_id != current_user.customer_id:
            raise HTTPException(
                status_code=404,
                detail="Ticket not found"
            )

    return ticket


# Update ticket - Admin and Agent only
@router.patch("/{ticket_id}", response_model=TicketResponse)
def update_ticket(
    ticket_id: int,
    ticket_data: TicketUpdate,
    current_user: Annotated[
        User,
        Depends(require_roles("admin", "agent"))
    ],
    db: Session = Depends(get_db)
):

    ticket = db.get(Ticket, ticket_id)

    if ticket is None:
        raise HTTPException(
            status_code=404,
            detail="Ticket not found"
        )

    update_data = ticket_data.model_dump(
        exclude_unset=True,
        exclude_none=True
    )

    for key, value in update_data.items():
        setattr(ticket, key, value)

    db.commit()
    db.refresh(ticket)

    return ticket


# Delete ticket - Admin only
@router.delete("/{ticket_id}", status_code=204)
def delete_ticket(
    ticket_id: int,
    current_user: Annotated[
        User,
        Depends(require_roles("admin"))
    ],
    db: Session = Depends(get_db)
):

    ticket = db.get(Ticket, ticket_id)

    if ticket is None:
        raise HTTPException(
            status_code=404,
            detail="Ticket not found"
        )

    db.delete(ticket)
    db.commit()

    return Response(status_code=204)
