# Customer Support Intelligence API — Backend

This directory contains the FastAPI backend, PostgreSQL/SQLAlchemy database layer, Alembic migrations, priority & SLA engines, RAG knowledge base & response generator, operational CLI scripts, automated tests, and ML research/inference artifacts.

---

## Table of Contents

1. [Directory Structure](#directory-structure)
2. [Tech Stack](#tech-stack)
3. [Backend API & Core Services](#backend-api--core-services)
   - [Application Entrypoint (`app/main.py`)](#application-entrypoint-appmainpy)
   - [Configuration, Security & RBAC (`app/core/`)](#configuration-security--rbac-appcore)
   - [Services (`app/services/`)](#services-appservices)
   - [RAG Pipeline (`app/rag/`)](#rag-pipeline-apprag)
   - [SQLAlchemy Models (`app/models/`)](#sqlalchemy-models-appmodels)
   - [API Endpoints (`app/api/`)](#api-endpoints-appapi)
4. [Database Migrations (`migrations/`)](#database-migrations-migrations)
5. [CLI Scripts (`scripts/`)](#cli-scripts-scripts)
6. [Machine Learning & RAG Evaluation (`ml/`)](#machine-learning--rag-evaluation-ml)
7. [Automated Tests (`tests/`)](#automated-tests-tests)
8. [Setup & Running Locally](#setup--running-locally)

---

## Directory Structure

```text
backend/
├── .env.example
├── .gitignore
├── alembic.ini
├── requirements.txt
├── app/
│   ├── main.py                  # FastAPI app, CORS, health route, router mounting
│   ├── database.py              # SQLAlchemy engine, SessionLocal, Base, get_db()
│   ├── api/
│   │   ├── analytics.py         # /api/v1/analytics/tickets
│   │   ├── auth.py              # /api/v1/auth (/register, /token, /me)
│   │   ├── customers.py         # /api/v1/customers
│   │   ├── knowledge_base.py    # /api/v1/knowledge-base (upload, text, list, delete, search, reindex)
│   │   ├── predictions.py       # /api/v1/predictions/classify
│   │   └── tickets.py           # /api/v1/tickets (CRUD, review, context, AI draft & decision)
│   ├── core/
│   │   ├── config.py            # SECRET_KEY & JWT settings
│   │   ├── security.py          # Argon2 hashing (pwdlib) & JWT creation (PyJWT)
│   │   └── dependencies.py      # OAuth2 bearer scheme, user lookup, require_roles()
│   ├── models/
│   │   ├── __init__.py          # Exports Customer, Document, DocumentChunk, Ticket, User
│   │   ├── customer.py
│   │   ├── document.py          # Document & DocumentChunk models
│   │   ├── ticket.py            # Ticket, TicketStatus, TicketPriority
│   │   └── user.py              # User & UserRole
│   ├── rag/
│   │   ├── __init__.py
│   │   ├── ingestion.py         # Text/PDF extraction & word-boundary overlapping chunking
│   │   ├── embeddings.py        # all-MiniLM-L6-v2 (384-d) with HybridHashingEmbedder fallback
│   │   ├── retrieval.py         # ingest_document, search_chunks, reembed_all_documents
│   │   └── generation.py        # Pluggable LLM (Gemini/OpenAI/Groq/Ollama) + grounded template
│   ├── schemas/                 # analytics, auth, customer, knowledge_base, prediction, ticket
│   └── services/
│       ├── priority_engine.py   # Compiled regex rules + ML signal priority scoring
│       └── sla_engine.py        # Priority-based SLA deadlines & compliance evaluation
├── migrations/
│   ├── env.py
│   └── versions/                # 9 Alembic revisions (0838fa54fc89 -> c91d4a7e2f10)
├── ml/
│   ├── data/                    # Bitext raw/processed + TweetEval sentiment splits
│   ├── models/                  # hierarchical_intent_classifier.pkl, sentiment_classifier.pkl, etc.
│   ├── notebooks/               # 01 through 07 EDA, training, generalization & sentiment
│   ├── reports/                 # model_comparison.csv, rag_evaluation.csv, sentiment_comparison.csv
│   ├── src/
│   │   ├── predictor.py         # Hierarchical intent/category predictor + review margin flag
│   │   └── sentiment_predictor.py # RoBERTa 3-class sentiment predictor (with LinearSVC fallback)
│   ├── evaluate_prediction_quality.py
│   ├── evaluate_rag.py
│   ├── evaluate_sentiment.py
│   ├── inspect_model.py
│   ├── test_predictor.py
│   └── test_sentiment.py
├── scripts/
│   ├── create_staff.py          # Interactive CLI to provision admin/agent users
│   └── seed_knowledge_base.py   # Idempotent policy seeder from ../documents/
└── tests/
    ├── test_auth_and_rbac.py
    ├── test_knowledge_base_rag.py
    ├── test_priority_and_sla.py
    └── test_tickets_and_analytics.py
```

---

## Tech Stack

- **API Framework:** FastAPI `0.165.0`, Uvicorn `0.54.0`, Pydantic `2.14.4`
- **Database & ORM:** PostgreSQL (`psycopg` `3.3.9`), SQLAlchemy `2.1.9`, Alembic `1.20.1`
- **Auth & Security:** PyJWT `2.15.1` (HS256), `pwdlib` `0.4.2` with Argon2 (`argon2-cffi` `25.1.0`)
- **ML, Embeddings & RAG:** `scikit-learn` `1.9.1`, `sentence-transformers` `6.3.0` (`all-MiniLM-L6-v2`), `torch` `2.15.0`, `transformers` `5.27.1`, `pypdf` `7.3.1`, `pandas` `3.1.1`, `numpy` `2.5.5`, `httpx` `0.29.0`

---

## Backend API & Core Services

### Application Entrypoint (`app/main.py`)
- Configures CORS for `http://localhost:3000`, exposes `/` and `/health`, and mounts routers under `/api/v1/customers`, `/api/v1/tickets`, `/api/v1/auth`, `/api/v1/predictions`, `/api/v1/analytics`, and `/api/v1/knowledge-base`.

### Configuration, Security & RBAC (`app/core/`)
- `config.py`: Validates `SECRET_KEY` (>= 32 chars) and sets `ALGORITHM = "HS256"`, `ACCESS_TOKEN_EXPIRE_MINUTES = 30`.
- `security.py`: Argon2 hashing and JWT token creation.
- `dependencies.py`: `get_current_user`, `get_current_active_user`, and `require_roles(*allowed_roles)`.

### Services (`app/services/`)
- **`priority_engine.py`**: Uses precompiled word-boundary regex patterns (`URGENT_PATTERNS`, `URGENCY_PATTERNS`, `NEGATION_PATTERNS`, `HIGH_PATTERNS`, `FRUSTRATION_ESCALATION_PATTERNS`, `LOW_PATTERNS`) combined with optional ML signals (`sentiment`, `category`, `intent`). Provides `assess_priority()` (returns priority + reasons) and `predict_priority()`.
- **`sla_engine.py`**: `calculate_sla_deadlines()` assigns elapsed 24/7 deadlines (`URGENT`: 15m/4h, `HIGH`: 1h/8h, `MEDIUM`: 4h/24h, `LOW`: 8h/72h); `evaluate_ticket_sla()` evaluates `on_track`, `met`, `breached`, or `untracked`.

### RAG Pipeline (`app/rag/`)
- **`ingestion.py`**: Extracts text from `.txt`, `.md`, `.csv`, and `.pdf` (`pypdf`), normalizes whitespace, and splits into overlapping chunks snapped cleanly to word boundaries.
- **`embeddings.py`**: Uses `SentenceTransformer("all-MiniLM-L6-v2")` (384-d L2-normalized vectors, cached locally) by default with `HybridHashingEmbedder` fallback.
- **`retrieval.py`**: Persists chunks (`ingest_document`), executes model-safe vectorized cosine similarity (`search_chunks`), and re-embeds all stored chunks on demand (`reembed_all_documents`).
- **`generation.py`**: Builds policy-grounded prompts (`build_reply_prompt`) and calls `gemini`, `openai`, `groq`, or `ollama` over `httpx` when configured, falling back gracefully to a sentiment-aware `policy-grounded-template`.

### SQLAlchemy Models (`app/models/`)
- `Customer` (`customers`)
- `User` (`users`)
- `Ticket` (`tickets`) — includes ML fields (`predicted_category`, `predicted_intent`, `prediction_margin`, `sentiment`, `needs_review`), human review fields (`reviewed_intent`, `is_reviewed`, `reviewed_by_user_id`, `reviewed_at`, `review_notes`), SLA fields (`first_response_due_at`, `first_responded_at`, `resolution_due_at`, `resolved_at`), and AI draft/response fields (`ai_draft_response`, `ai_draft_status`, `ai_draft_model`, `ai_draft_generated_at`, `final_response`, `responded_by_user_id`, `responded_at`).
- `Document` (`documents`) & `DocumentChunk` (`document_chunks`)

### API Endpoints (`app/api/`)

| Prefix | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `/api/v1/auth` | `POST /register`, `POST /token`, `GET /me` | Public / Active | Registration, OAuth2 JWT login, profile |
| `/api/v1/customers` | `POST /`, `GET /`, `GET /{id}` | `admin`, `agent` | Staff customer management |
| `/api/v1/tickets` | `POST /` | Active | Creates ticket with auto ML category/intent, sentiment, priority & SLA |
| `/api/v1/tickets` | `GET /`, `GET /{id}` | Active | Search, filter (`status`, `priority`, `category`, `sentiment`, `needs_review`), pagination |
| `/api/v1/tickets` | `PATCH /{id}`, `DELETE /{id}` | Staff / `admin` | Updates status/SLA/priority (recalculates SLA) or deletes ticket |
| `/api/v1/tickets` | `GET /review-queue`, `POST /{id}/review` | `admin`, `agent` | Human-in-the-loop review queue & correction |
| `/api/v1/tickets` | `GET /{id}/context` | `admin`, `agent` | Retrieves top matching Knowledge Base policy chunks for ticket |
| `/api/v1/tickets` | `POST /{id}/draft-response`, `POST /{id}/draft-response/decision` | `admin`, `agent` | Generates AI draft & records `approve` / `edit` / `reject` (updates `final_response` & SLA) |
| `/api/v1/predictions` | `POST /classify` | Active | Standalone intent, category, decision margin, review flag & sentiment |
| `/api/v1/analytics` | `GET /tickets` | `admin`, `agent` | Counts by status, priority, category, sentiment, SLA status & pending review |
| `/api/v1/knowledge-base` | `POST /documents`, `POST /documents/text`, `GET /documents`, `POST /search`, `POST /reindex`, `DELETE /documents/{id}` | Staff / `admin` | Policy ingestion, semantic search, reindexing & deletion |

---

## Database Migrations (`migrations/`)

Nine Alembic revisions in chronological order:
1. `0838fa54fc89_create_customers_and_tickets_tables.py`
2. `558865a8857b_add_users_authentication_table.py`
3. `52921743b62f_add_ml_prediction_fields_to_tickets.py`
4. `a4f36b3058e9_add_needs_review_to_tickets.py`
5. `370cee3477b9_add_ticket_human_review_tracking.py`
6. `e8a1c4f92b3d_add_sentiment_to_tickets.py`
7. `06c70f7dbae6_add_sla_tracking_to_tickets.py`
8. `f3b9a21d4c8e_add_knowledge_base_documents_and_chunks.py`
9. `c91d4a7e2f10_add_ai_draft_response_to_tickets.py`

---

## CLI Scripts (`scripts/`)

```powershell
# Create an admin or agent account
python -m scripts.create_staff --role admin

# Seed sample company policy files from ../documents/ (use --replace to overwrite)
python -m scripts.seed_knowledge_base
```

---

## Machine Learning & RAG Evaluation (`ml/`)

* **Intent & Category (`01`–`06`, `predictor.py`):** Word + Char TF-IDF + `LinearSVC` bundled in `hierarchical_intent_classifier.pkl` (99.91% clean test accuracy; 74.92% accuracy on unseen-intent generalization; 63.46% on 52 custom OOD messages with negation preservation).
* **Sentiment (`07_sentiment_analysis.ipynb`, `sentiment_predictor.py`, `evaluate_sentiment.py` → `ml/reports/sentiment_comparison.csv`):**
  * `sklearn` (`LinearSVC`): 87.50% Support (24 msgs) | 59.92% TweetEval (1,200 sample)
  * `transformer` (`cardiffnlp/twitter-roberta-base-sentiment-latest`): **100.00%** Support (24 msgs) | **74.42%** TweetEval (1,200 sample)
* **RAG Retrieval Benchmark (`evaluate_rag.py` → `ml/reports/rag_evaluation.csv`):**
  * `hashing-word-char-384`: 75.00% Hit@1 | 87.50% Hit@3 | 0.8021 MRR@3 | 75.00% Fact Recall@3
  * `all-MiniLM-L6-v2`: **100.00% Hit@1** | **100.00% Hit@3** | **1.0000 MRR@3** | **100.00% Fact Recall@3**

---

## Automated Tests (`tests/`)

Run all 13 unit & integration tests (in-memory SQLite, compatible with both `unittest` and `pytest`):
```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

---

## Setup & Running Locally

1. Create `.venv` and install dependencies: `pip install -r requirements.txt`
2. Copy `.env.example` to `.env` and set `DATABASE_URL` and `SECRET_KEY` (plus optional `GEMINI_API_KEY` / `OPENAI_API_KEY` / `GROQ_API_KEY` / `OLLAMA_BASE_URL`).
3. Apply migrations: `alembic upgrade head`
4. Seed policies & create staff: `python -m scripts.seed_knowledge_base` and `python -m scripts.create_staff --role admin`
5. Start API: `uvicorn app.main:app --reload`
