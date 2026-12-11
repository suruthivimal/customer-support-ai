
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import CORS_ORIGINS
from app.api.customers import router as customer_router
from app.api.tickets import router as ticket_router
from app.api.auth import router as auth_router
from app.api.predictions import router as prediction_router
from app.api.knowledge_base import router as knowledge_base_router
from app.api import analytics


app = FastAPI(
    title="Customer Support Intelligence API",
    description="AI-powered customer support platform",
    version="2.0.0"
)


# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Root endpoint
@app.get("/")
def root():

    return {
        "message": "Customer Support Intelligence API is running",
        "version": "2.0.0"
    }


# Health endpoint
@app.get("/health")
def health_check():

    return {
        "status": "healthy",
        "database": "PostgreSQL"
    }


# Customer routes
app.include_router(
    customer_router,
    prefix="/api/v1/customers",
    tags=["Customers"]
)


# Ticket routes
app.include_router(
    ticket_router,
    prefix="/api/v1/tickets",
    tags=["Tickets"]
)

# Auth routes
app.include_router(
    auth_router,
    prefix="/api/v1/auth",
    tags=["Authentication"]
)

# ML Prediction routes
app.include_router(
    prediction_router,
    prefix="/api/v1/predictions",
    tags=["ML Predictions"]
)

# Analytics routes
app.include_router(
    analytics.router,
    prefix="/api/v1",
    tags=["Analytics"]
)

# Knowledge Base & RAG routes
app.include_router(
    knowledge_base_router,
    prefix="/api/v1/knowledge-base",
    tags=["Knowledge Base"]
)