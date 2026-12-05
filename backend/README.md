# Customer Support Intelligence API — Backend

This directory contains the FastAPI backend, PostgreSQL/SQLAlchemy database layer, Alembic migrations, rule-based priority engine, staff provisioning CLI, and the machine learning research, inference service, and model artifacts for the **Customer Support Intelligence** platform.

---

## Table of Contents

1. [Architecture & Directory Structure](#architecture--directory-structure)
2. [Tech Stack](#tech-stack)
3. [Backend API & Core Services](#backend-api--core-services)
   - [Application Entrypoint (`app/main.py`)](#application-entrypoint-appmainpy)
   - [Configuration, Security & RBAC (`app/core/`)](#configuration-security--rbac-appcore)
   - [Database Layer (`app/database.py`)](#database-layer-appdatabasepy)
   - [Services (`app/services/`)](#services-appservices)
   - [SQLAlchemy Models (`app/models/`)](#sqlalchemy-models-appmodels)
   - [Pydantic Schemas (`app/schemas/`)](#pydantic-schemas-appschemas)
   - [API Endpoints (`app/api/`)](#api-endpoints-appapi)
4. [Database Migrations (`migrations/`)](#database-migrations-migrations)
5. [Staff Provisioning Script (`scripts/`)](#staff-provisioning-script-scripts)
6. [Machine Learning Pipeline & Inference (`ml/`)](#machine-learning-pipeline--inference-ml)
   - [Production Inference (`ml/src/predictor.py`)](#production-inference-mlsrcpredictorpy)
   - [Dataset & Preprocessing](#dataset--preprocessing)
   - [Notebooks Walkthrough](#notebooks-walkthrough)
   - [Model Artifacts & Benchmark Results](#model-artifacts--benchmark-results)
7. [Setup & Running Locally](#setup--running-locally)

---

## Architecture & Directory Structure

```text
backend/
├── .env.example                 # Template for DATABASE_URL and SECRET_KEY
├── .gitignore                   # Ignores venv, .env, *.db, caches, etc.
├── alembic.ini                  # Alembic configuration
├── customer_support.db          # Local SQLite database file (ignored by git)
├── requirements.txt             # Pinned Python dependencies
├── app/
│   ├── main.py                  # FastAPI app, CORS, root/health routes, router mounting
│   ├── database.py              # SQLAlchemy engine, SessionLocal, Base, get_db()
│   ├── api/
│   │   ├── analytics.py         # /api/v1/analytics/tickets (staff analytics)
│   │   ├── auth.py              # /api/v1/auth (register, token login, /me)
│   │   ├── customers.py         # /api/v1/customers (staff customer management)
│   │   ├── predictions.py       # /api/v1/predictions/classify (standalone ML endpoint)
│   │   └── tickets.py           # /api/v1/tickets (ML-powered CRUD, search, review queue)
│   ├── core/
│   │   ├── config.py            # Loads & validates SECRET_KEY, JWT settings
│   │   ├── security.py          # Argon2 hashing (pwdlib) & JWT creation (PyJWT)
│   │   └── dependencies.py      # OAuth2 bearer scheme, user lookup, RBAC guards
│   ├── models/
│   │   ├── __init__.py          # Exports Customer, Ticket, User
│   │   ├── customer.py          # Customer ORM model
│   │   ├── ticket.py            # Ticket ORM model, TicketStatus & TicketPriority enums
│   │   └── user.py              # User ORM model & UserRole enum
│   ├── schemas/
│   │   ├── analytics.py         # TicketAnalyticsResponse
│   │   ├── auth.py              # UserRegister, TokenResponse, UserResponse
│   │   ├── customer.py          # CustomerCreate, CustomerResponse
│   │   ├── prediction.py        # PredictionRequest, PredictionResponse
│   │   └── ticket.py            # TicketCreate, TicketUpdate, TicketReviewRequest, TicketResponse
│   └── services/
│       ├── __init__.py
│       └── priority_engine.py   # Rule-based heuristic ticket priority classifier
├── migrations/
│   ├── env.py                   # Alembic environment loading DATABASE_URL from .env
│   ├── script.py.mako           # Migration template
│   └── versions/
│       ├── 0838fa54fc89_create_customers_and_tickets_tables.py
│       ├── 558865a8857b_add_users_authentication_table.py
│       ├── 52921743b62f_add_ml_prediction_fields_to_tickets.py
│       ├── a4f36b3058e9_add_needs_review_to_tickets.py
│       └── 370cee3477b9_add_ticket_human_review_tracking.py
├── scripts/
│   ├── __init__.py
│   └── create_staff.py          # Interactive CLI to create admin/agent users
└── ml/
    ├── __init__.py
    ├── evaluate_prediction_quality.py # Evaluates deployed model & decision margins
    ├── inspect_model.py         # Prints saved model bundle keys, mappings & pipeline
    ├── test_predictor.py        # Quick smoke test for predict_ticket()
    ├── data/
    │   ├── raw/
    │   │   └── Bitext_Sample_Customer_Support_Training_Dataset_27K_responses-v11.csv
    │   └── processed/
    │       ├── train.csv
    │       ├── test.csv
    │       ├── train_intent_clean.csv
    │       ├── test_intent_clean.csv
    │       ├── prediction_quality_instruction.csv
    │       ├── prediction_quality_normalized_instruction.csv
    │       └── ood_prediction_quality_deployed_model.csv
    ├── models/                  # Saved scikit-learn .pkl pipelines & model bundles
    ├── notebooks/               # 01 through 06 EDA, training, & generalization notebooks
    ├── reports/
    │   └── model_comparison.csv # Saved comparison of baseline vs word+char LR
    └── src/
        ├── __init__.py
        └── predictor.py         # Cached hierarchical intent/category predictor + review flag
```

---

## Tech Stack

- **API Framework:** FastAPI `0.165.0`, Uvicorn `0.54.0`, Pydantic `2.14.4`
- **Database & ORM:** PostgreSQL (`psycopg` `3.3.9`), SQLAlchemy `2.1.9`, Alembic `1.20.1`
- **Auth & Security:** PyJWT `2.15.1` (HS256), `pwdlib` `0.4.2` with Argon2 (`argon2-cffi` `25.1.0`), OAuth2 Password Bearer flow (`python-multipart`)
- **Machine Learning:** `scikit-learn` `1.9.1`, `pandas` `3.1.1`, `numpy` `2.5.5`, `scipy` `1.18.1`, `joblib` `1.6.0`, `matplotlib` `3.11.2`, `seaborn` `0.13.2`

---

## Backend API & Core Services

### Application Entrypoint (`app/main.py`)

- Initializes the FastAPI app (`title="Customer Support Intelligence API"`, `version="2.0.0"`).
- Configures `CORSMiddleware` allowing `http://localhost:3000` with credentials, all methods, and all headers (for the Next.js frontend).
- Exposes system endpoints:
  - `GET /` — Returns API status message and version (`2.0.0`).
  - `GET /health` — Returns `{"status": "healthy", "database": "PostgreSQL"}`.
- Mounts versioned API routers:
  - `/api/v1/customers`
  - `/api/v1/tickets`
  - `/api/v1/auth`
  - `/api/v1/predictions`
  - `/api/v1/analytics`

### Configuration, Security & RBAC (`app/core/`)

- **`config.py`**: Loads `.env` with `python-dotenv`, requires `SECRET_KEY` to be set and at least 32 characters long, and configures `ALGORITHM = "HS256"` and `ACCESS_TOKEN_EXPIRE_MINUTES = 30`.
- **`security.py`**:
  - Uses `PasswordHash.recommended()` (Argon2) for `hash_password()` and `verify_password()`.
  - `create_access_token(user_id)` generates a JWT containing `"sub"` (stringified `user_id`), `"iat"`, and `"exp"`.
- **`dependencies.py`**:
  - `oauth2_scheme`: `OAuth2PasswordBearer(tokenUrl="/api/v1/auth/token")`.
  - `get_current_user`: Decodes the JWT, validates `"sub"`, fetches `User` from the DB, and raises `401 Unauthorized` if invalid/expired/missing.
  - `get_current_active_user`: Ensures `user.is_active` is `True` (raises `403 Forbidden` otherwise).
  - `require_roles(*allowed_roles: str)`: Dependency factory enforcing role-based access control (raises `403 Forbidden` if `current_user.role` is not in `allowed_roles`).

### Database Layer (`app/database.py`)

- Reads `DATABASE_URL` from environment variables (raises `ValueError` if missing).
- Creates a SQLAlchemy engine with `pool_pre_ping=True`, `pool_size=5`, and `max_overflow=10`.
- Defines `SessionLocal`, declarative `Base`, and `get_db()` dependency yielding a database session per request.

### Services (`app/services/`)

- **`priority_engine.py`**:
  - `predict_priority(title, description)` assigns a `TicketPriority` using deterministic, transparent business rules rather than an ML model:
    - `URGENT`: Matches `URGENT_ISSUES` (e.g., `"account hacked"`, `"security breach"`, `"system outage"`) or `URGENCY_WORDS` (`"urgent"`, `"asap"`, etc.) when none of `NEGATION_PHRASES` (`"not urgent"`, `"no rush"`, etc.) appear.
    - `HIGH`: Matches `HIGH_ISSUES` (e.g., `"payment failed"`, `"charged twice"`, `"cannot log in"`, `"order missing"`, `"refund overdue"`).
    - `LOW`: Matches `LOW_PRIORITY_PHRASES` (e.g., `"general question"`, `"feature request"`, `"how does this work"`).
    - `MEDIUM`: Default fallback.

### SQLAlchemy Models (`app/models/`)

1. **`Customer` (`customers` table)**
   - `id` (PK, indexed)
   - `full_name` (`String(150)`, not null)
   - `email` (`String(255)`, unique, indexed, not null)
   - `created_at` (`DateTime(timezone=True)`, UTC default)
   - `tickets` relationship (`cascade="all, delete-orphan"`)

2. **`Ticket` (`tickets` table)**
   - `id` (PK, indexed)
   - `customer_id` (`ForeignKey("customers.id", ondelete="CASCADE")`, indexed, not null)
   - `title` (`String(200)`, not null), `description` (`Text`, not null)
   - `category` (`String(100)`, nullable — operational category, updated on human review)
   - **ML prediction fields:** `predicted_category` (`String(100)`), `predicted_intent` (`String(100)`), `prediction_margin` (`Float`), `needs_review` (`Boolean`, default `False`)
   - **Human review tracking fields:** `reviewed_intent` (`String(100)`), `is_reviewed` (`Boolean`, default `False`), `reviewed_by_user_id` (`ForeignKey("users.id", ondelete="SET NULL")`, indexed), `reviewed_at` (`DateTime(timezone=True)`), `review_notes` (`Text`)
   - `status` (`TicketStatus` enum: `open`, `in_progress`, `resolved`, `closed`; default `open`)
   - `priority` (`TicketPriority` enum: `low`, `medium`, `high`, `urgent`; default `medium`)
   - `created_at`, `updated_at` (`DateTime(timezone=True)`, UTC timestamps)
   - `customer` and `reviewer` relationships

3. **`User` (`users` table)**
   - `id` (PK, indexed)
   - `full_name` (`String(150)`, not null)
   - `email` (`String(255)`, unique, indexed, not null)
   - `hashed_password` (`String(255)`, not null)
   - `role` (`String(20)`, values from `UserRole`: `"admin"`, `"agent"`, `"customer"`; default `"customer"`)
   - `is_active` (`Boolean`, default `True`)
   - `customer_id` (`ForeignKey("customers.id", ondelete="CASCADE")`, unique, nullable — populated for customer accounts, `None` for staff)
   - `created_at` (`DateTime(timezone=True)`, UTC default)
   - `customer` relationship

### Pydantic Schemas (`app/schemas/`)

- **`auth.py`**: `UserRegister` (`full_name` 2–150 chars, `email`, `password` 12–128 chars), `TokenResponse`, `UserResponse`.
- **`customer.py`**: `CustomerCreate`, `CustomerResponse`.
- **`prediction.py`**: `PredictionRequest` (`message` 1–5000 chars, stripped & non-empty), `PredictionResponse` (`predicted_intent`, `predicted_category`, `decision_margin`, `needs_review`).
- **`ticket.py`**: `TicketCreate` (`title` 5–200 chars, `description` min 10 chars, optional `customer_id`), `TicketUpdate`, `TicketReviewRequest` (`category`, optional `reviewed_intent`, optional `review_notes`), `TicketResponse`.
- **`analytics.py`**: `TicketAnalyticsResponse` (`total_tickets`, `needs_review_count`, `status_counts`, `priority_counts`, `category_counts`).

### API Endpoints (`app/api/`)

#### Authentication (`/api/v1/auth`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Public | Registers a new customer user. Lowercases email, rejects duplicates (`409`), and atomically creates both a `Customer` and a linked `User` (`role="customer"`). Returns `201`. |
| `POST` | `/api/v1/auth/token` | Public | OAuth2 password login (`username` = email, `password`). Verifies Argon2 hash (`401` on mismatch), checks `is_active` (`403` if inactive), returns Bearer JWT. |
| `GET` | `/api/v1/auth/me` | Authenticated (Active) | Returns the currently authenticated user's profile (`UserResponse`). |

#### Customers (`/api/v1/customers`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/customers/` | `admin`, `agent` | Creates a standalone customer record (lowercased email; `409` if email exists). Returns `201`. |
| `GET` | `/api/v1/customers/` | `admin`, `agent` | Lists all customers ordered by `id`. |
| `GET` | `/api/v1/customers/{customer_id}` | `admin`, `agent` | Retrieves a single customer by `id` (`404` if not found). |

#### Tickets (`/api/v1/tickets`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/tickets/` | Authenticated (Active) | Creates a ticket (`201`). Automatically runs `predict_ticket()` for category/intent/margin/`needs_review` and `predict_priority()` for priority. Customers can only create tickets for themselves (`403` otherwise); staff must supply `customer_id`. |
| `GET` | `/api/v1/tickets/` | Authenticated (Active) | Lists tickets ordered by `id` desc with filtering (`search`, `status`, `priority`, `category`, `needs_review`) and pagination (`skip`, `limit` `1..100`). Customers only see their own tickets. |
| `GET` | `/api/v1/tickets/review-queue` | `admin`, `agent` | Returns paginated tickets where `needs_review=True` and `is_reviewed=False`, ordered by `created_at` desc. |
| `POST` | `/api/v1/tickets/{ticket_id}/review` | `admin`, `agent` | Submits a human review (`409` if already reviewed). Updates `category`, `reviewed_intent`, `review_notes`, `reviewed_by_user_id`, `reviewed_at`, sets `is_reviewed=True`, and clears `needs_review=False`. |
| `GET` | `/api/v1/tickets/{ticket_id}` | Authenticated (Active) | Retrieves a ticket by `id` (`404` if missing or if a customer requests another customer's ticket). |
| `PATCH` | `/api/v1/tickets/{ticket_id}` | `admin`, `agent` | Partially updates ticket fields (`title`, `description`, `category`, `status`, `priority`). |
| `DELETE` | `/api/v1/tickets/{ticket_id}` | `admin` | Deletes a ticket (`204 No Content`). |

#### ML Predictions (`/api/v1/predictions`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/predictions/classify` | Authenticated (Active) | Runs `predict_ticket(request.message)` and returns `predicted_intent`, `predicted_category`, `decision_margin`, and `needs_review`. |

#### Analytics (`/api/v1/analytics`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/analytics/tickets` | `admin`, `agent` | Returns aggregated `total_tickets`, `needs_review_count` (unreviewed tickets flagged for review), `status_counts`, `priority_counts`, and `category_counts`. |

---

## Database Migrations (`migrations/`)

Alembic is configured in `alembic.ini` and `migrations/env.py` to load `DATABASE_URL` from `.env`, import `Customer`, `Ticket`, and `User`, and enable `compare_type=True`.

Five revisions form the migration chain:
1. **`0838fa54fc89_create_customers_and_tickets_tables.py`** — Creates `customers` and `tickets` tables, indexes, `tickets.customer_id` FK (`CASCADE`), and `ticketstatus`/`ticketpriority` enums.
2. **`558865a8857b_add_users_authentication_table.py`** — Creates `users` table, indexes, and unique `users.customer_id` FK (`CASCADE`).
3. **`52921743b62f_add_ml_prediction_fields_to_tickets.py`** — Adds `predicted_intent` and `prediction_margin` columns to `tickets`.
4. **`a4f36b3058e9_add_needs_review_to_tickets.py`** — Adds `needs_review` boolean column (server default `false`) to `tickets`.
5. **`370cee3477b9_add_ticket_human_review_tracking.py`** — Adds `predicted_category` (backfilled from `category`), `reviewed_intent`, `is_reviewed`, `reviewed_by_user_id` FK (`users.id`, `ON DELETE SET NULL`), `reviewed_at`, and `review_notes`.

---

## Staff Provisioning Script (`scripts/`)

Public `/api/v1/auth/register` only creates `customer` accounts. Staff (`admin` and `agent`) accounts are provisioned via CLI:

```bash
python -m scripts.create_staff --role admin
python -m scripts.create_staff --role agent
```

- Prompts interactively for full name, email (normalized to lowercase), and password via `getpass` (minimum 12 characters, confirmed).
- Checks for existing email duplicates, hashes the password with Argon2, and creates an active `User` with `customer_id=None`.

---

## Machine Learning Pipeline & Inference (`ml/`)

### Production Inference (`ml/src/predictor.py`)

- Loads `ml/models/hierarchical_intent_classifier.pkl` into memory once (`@lru_cache(maxsize=1)`).
- Predicts one of 27 intents via the scikit-learn `LinearSVC` pipeline and maps it deterministically to one of 11 categories via `intent_to_category`.
- Computes `decision_margin` as `(top_1_score - top_2_score)` from `decision_function()` and flags `needs_review = True` when `decision_margin < 0.75`.
- Helper scripts at `backend/ml/`:
  - `evaluate_prediction_quality.py` — Evaluates the deployed model on `test_intent_clean.csv` (both raw `instruction` and `normalized_instruction`) and exports per-sample decision margin diagnostics.
  - `test_predictor.py` — Runs sample messages through `predict_ticket()`.
  - `inspect_model.py` — Inspects the serialized `.pkl` bundle structure.

### Dataset & Preprocessing

- **Raw Dataset:** `ml/data/raw/Bitext_Sample_Customer_Support_Training_Dataset_27K_responses-v11.csv`
  - **26,872** rows, **5** columns (`flags`, `instruction`, `category`, `intent`, `response`), **0** missing values, **11 categories**, **27 intents**.
- **Processed Splits (`ml/data/processed/`):**
  - `train.csv` (19,708 rows) & `test.csv` (4,927 rows): 80/20 stratified category split after dropping 2,237 exact `(instruction, category)` duplicates (24,635 rows).
  - `train_intent_clean.csv` (19,419 rows) & `test_intent_clean.csv` (4,855 rows): 80/20 stratified intent split after normalizing text (lowercase, strip, collapse whitespace) and removing 2,598 normalized duplicates (24,274 unique instructions, **0** train-test overlap).

### Notebooks Walkthrough

1. **`01_dataset_analysis.ipynb`** — EDA on the 26,872 rows, null/duplicate checks, and category/intent distribution plots.
2. **`02_data_preprocessing.ipynb`** — Text stripping, category uppercasing, conflict checking (0 conflicting labels), exact deduplication (`24,635` rows), and 80/20 stratified split (`train.csv`, `test.csv`).
3. **`03_ticket_classification.ipynb`** — Baseline Word TF-IDF (1–2 n-grams) + balanced `LogisticRegression` (**99.65%** accuracy, **0.9968** Macro F1 on random split → `ticket_category_model.pkl`).
4. **`04_intent_generalization_test.ipynb`** — Evaluated unseen-intent generalization across a controlled 9-category split (15,940 train / 8,983 test, 1 held-out intent per category). Word + Character (`char_wb` 3–5) TF-IDF + `LinearSVC` outperformed Logistic Regression, ComplementNB, and SGDClassifier (**74.92%** accuracy, **0.7107** Macro F1).
5. **`05_intent_classification.ipynb`** — Implemented the **Hierarchical Intent-to-Category Classifier** (`FeatureUnion` of Word + Char TF-IDF + `LinearSVC(C=1.0, class_weight="balanced")`) trained on 27 intents (**99.91%** intent accuracy, **100.00%** hierarchical category accuracy → `hierarchical_intent_classifier.pkl`).
6. **`06_model_generalization_testing.ipynb`** — Leakage audit (discovered 78 exact overlaps in `train.csv`/`test.csv`), group-aware `StratifiedGroupKFold` split via `NearestNeighbors` + `connected_components` (**99.90%–99.92%** accuracy), 52-message out-of-distribution benchmark (**61.54%** Top-1 / **84.62%** Top-3 intent accuracy, **71.15%** category accuracy), and negation-preservation stop-word experiment (improving OOD accuracy to **63.46%**).

### Model Artifacts & Benchmark Results

#### Unseen-Intent Category Benchmark (Notebook 04 — 9 Categories, 8,983 Test Samples)

| Model | Features | Accuracy | Macro F1 | Saved Artifact |
| :--- | :--- | :--- | :--- | :--- |
| Logistic Regression | Word TF-IDF (1–2) | 0.6791 | 0.6261 | `ticket_category_model_unseen_intents.pkl` |
| Logistic Regression | Word + Char (3–5) TF-IDF | 0.6856 | 0.6426 | `ticket_category_model_word_char.pkl` |
| Complement Naive Bayes | Word + Char (3–5) TF-IDF | 0.6962 | 0.6327 | `ticket_category_model_word_char_complement_nb.pkl` |
| SGDClassifier (`modified_huber`) | Word + Char (3–5) TF-IDF | 0.6894 | 0.6438 | `ticket_category_model_word_char_sgd.pkl` |
| **LinearSVC (`C=1.0`)** | **Word + Char (3–5) TF-IDF** | **0.7492** | **0.7107** | `ticket_category_model_word_char_svm.pkl` |
| LinearSVC (`C=0.1`, tuned) | Word + Char (3–5) TF-IDF | 0.7479 | 0.7122 | `ticket_category_model_best_svm.pkl` |

#### Deployed & Other Saved Models (`ml/models/`)

- `hierarchical_intent_classifier.pkl` — **Currently used in production** (`ml/src/predictor.py`): bundled dictionary (`model`, `intent_to_category`, metadata) predicting 27 intents → 11 categories.
- `ticket_category_model.pkl` — Notebook 03 baseline category classifier.
- `ticket_category_model_intent_split.pkl` — Notebook 04 initial `StratifiedGroupKFold` category classifier.

---

## Setup & Running Locally

1. **Create and activate a virtual environment** (from `backend/`):
   ```bash
   python -m venv .venv
   # Windows PowerShell:
   .\.venv\Scripts\Activate.ps1
   # macOS/Linux:
   source .venv/bin/activate
   ```

2. **Install dependencies:**
   ```bash
   pip install -r requirements.txt
   ```

3. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill in your PostgreSQL connection string and a 32+ character `SECRET_KEY`:
   ```env
   DATABASE_URL=postgresql+psycopg://postgres:YOUR_PASSWORD@localhost:5432/customer_support_db
   SECRET_KEY=YOUR_SECRET_KEY
   ```
   Generate a strong secret key with:
   ```bash
   python -c "import secrets; print(secrets.token_hex(32))"
   ```

4. **Run database migrations:**
   ```bash
   alembic upgrade head
   ```

5. **Create an initial admin or agent user (optional):**
   ```bash
   python -m scripts.create_staff --role admin
   ```

6. **Start the FastAPI development server:**
   ```bash
   uvicorn app.main:app --reload
   ```
   - API root: `http://localhost:8000/`
   - Interactive Swagger docs: `http://localhost:8000/docs`
   - Health check: `http://localhost:8000/health`
