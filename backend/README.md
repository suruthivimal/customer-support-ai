# Customer Support Intelligence API — Backend

This directory contains the FastAPI backend, PostgreSQL/SQLAlchemy database layer, Alembic migrations, staff provisioning CLI, and the machine learning research & model artifacts for the **Customer Support Intelligence** platform.

---

## Table of Contents

1. [Architecture & Directory Structure](#architecture--directory-structure)
2. [Tech Stack](#tech-stack)
3. [Backend API & Core Services](#backend-api--core-services)
   - [Application Entrypoint (`app/main.py`)](#application-entrypoint-appmainpy)
   - [Configuration, Security & RBAC (`app/core/`)](#configuration-security--rbac-appcore)
   - [Database Layer (`app/database.py`)](#database-layer-appdatabasepy)
   - [SQLAlchemy Models (`app/models/`)](#sqlalchemy-models-appmodels)
   - [Pydantic Schemas (`app/schemas/`)](#pydantic-schemas-appschemas)
   - [API Endpoints (`app/api/`)](#api-endpoints-appapi)
4. [Database Migrations (`migrations/`)](#database-migrations-migrations)
5. [Staff Provisioning Script (`scripts/`)](#staff-provisioning-script-scripts)
6. [Machine Learning Pipeline (`ml/`)](#machine-learning-pipeline-ml)
   - [Dataset & Preprocessing](#dataset--preprocessing)
   - [Notebooks Walkthrough](#notebooks-walkthrough)
   - [Model Artifacts & Benchmark Results](#model-artifacts--benchmark-results)
7. [Setup & Running Locally](#setup--running-locally)
8. [Current Status & Known Observations](#current-status--known-observations)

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
│   │   ├── auth.py              # /api/v1/auth (register, token login, /me)
│   │   ├── customers.py         # /api/v1/customers (CRUD for staff)
│   │   └── tickets.py           # /api/v1/tickets (role-scoped ticket CRUD)
│   ├── core/
│   │   ├── config.py            # Loads & validates SECRET_KEY, JWT settings
│   │   ├── security.py          # Argon2 hashing (pwdlib) & JWT creation (PyJWT)
│   │   └── dependencies.py      # OAuth2 bearer scheme, user lookup, RBAC guards
│   ├── models/
│   │   ├── __init__.py          # Exports Customer, Ticket, User
│   │   ├── customer.py          # Customer ORM model
│   │   ├── ticket.py            # Ticket ORM model, TicketStatus & TicketPriority enums
│   │   └── user.py              # User ORM model & UserRole enum
│   └── schemas/
│       ├── auth.py              # UserRegister, TokenResponse, UserResponse
│       ├── customer.py          # CustomerCreate, CustomerResponse
│       └── ticket.py            # TicketCreate, TicketUpdate, TicketResponse
├── migrations/
│   ├── env.py                   # Alembic environment loading DATABASE_URL from .env
│   ├── script.py.mako           # Migration template
│   └── versions/
│       ├── 0838fa54fc89_create_customers_and_tickets_tables.py
│       └── 558865a8857b_add_users_authentication_table.py
├── scripts/
│   ├── __init__.py
│   └── create_staff.py          # Interactive CLI to create admin/agent users
└── ml/
    ├── data/
    │   ├── raw/
    │   │   └── Bitext_Sample_Customer_Support_Training_Dataset_27K_responses-v11.csv
    │   └── processed/
    │       ├── train.csv
    │       ├── test.csv
    │       ├── train_intent_clean.csv
    │       └── test_intent_clean.csv
    ├── models/                  # Saved scikit-learn .pkl pipelines & model bundles
    ├── notebooks/               # 01 through 06 EDA, training, & generalization notebooks
    ├── reports/
    │   └── model_comparison.csv # Saved comparison of baseline vs word+char LR
    └── src/                     # Placeholder directory for future production ML modules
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
   - `title` (`String(200)`, not null)
   - `description` (`Text`, not null)
   - `category` (`String(100)`, nullable)
   - `status` (`TicketStatus` enum: `open`, `in_progress`, `resolved`, `closed`; default `open`)
   - `priority` (`TicketPriority` enum: `low`, `medium`, `high`, `urgent`; default `medium`)
   - `created_at`, `updated_at` (`DateTime(timezone=True)`, UTC timestamps)
   - `customer` relationship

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

- **`auth.py`**:
  - `UserRegister`: `full_name` (2–150 chars), `email` (`EmailStr`), `password` (12–128 chars).
  - `TokenResponse`: `access_token`, `token_type` (`"bearer"`).
  - `UserResponse`: Serializes `id`, `full_name`, `email`, `role`, `is_active`, `customer_id`, `created_at`.
- **`customer.py`**:
  - `CustomerCreate`: `full_name`, `email` (`EmailStr`).
  - `CustomerResponse`: `id`, `full_name`, `email`, `created_at`.
- **`ticket.py`**:
  - `TicketCreate`: `title` (5–200 chars), `description` (min 10 chars), optional `customer_id` and `category`.
  - `TicketUpdate`: Optional `title`, `description`, `category`, `status`, `priority`.
  - `TicketResponse`: Full ticket fields including `status`, `priority`, `created_at`, `updated_at`.

### API Endpoints (`app/api/`)

#### Authentication (`/api/v1/auth`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Public | Registers a new customer user. Lowercases email, rejects duplicates (`409`), and atomically creates both a `Customer` and a linked `User` (`role="customer"`). Returns `201`. |
| `POST` | `/api/v1/auth/token` | Public | OAuth2 password login (`username` = email, `password`). Verifies Argon2 password hash (`401` on mismatch), checks `is_active` (`403` if inactive), returns Bearer JWT. |
| `GET` | `/api/v1/auth/me` | Authenticated (Active) | Returns the currently authenticated user's profile (`UserResponse`). |

#### Customers (`/api/v1/customers`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/customers/` | `admin`, `agent` | Creates a standalone customer record (`409` if email exists). Returns `201`. |
| `GET` | `/api/v1/customers/` | `admin`, `agent` | Lists all customers ordered by `id`. |
| `GET` | `/api/v1/customers/{customer_id}` | `admin`, `agent` | Retrieves a single customer by `id` (`404` if not found). |

> **Note:** See [Current Status & Known Observations](#current-status--known-observations) regarding the `require_roles` call signature in `app/api/customers.py`.

#### Tickets (`/api/v1/tickets`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/tickets/` | Authenticated (Active) | Creates a ticket (`201`). Customers can only create tickets for their own `customer_id` (`403` otherwise); admins/agents must specify a valid `customer_id`. |
| `GET` | `/api/v1/tickets/` | Authenticated (Active) | Paginated ticket list (`skip`, `limit` clamped `1..100`, ordered by `id` desc). Customers only see their own tickets; admins/agents see all. |
| `GET` | `/api/v1/tickets/{ticket_id}` | Authenticated (Active) | Retrieves a ticket by `id` (`404` if missing or if a customer requests another customer's ticket). |
| `PATCH` | `/api/v1/tickets/{ticket_id}` | `admin`, `agent` | Partially updates ticket fields (`title`, `description`, `category`, `status`, `priority`). |
| `DELETE` | `/api/v1/tickets/{ticket_id}` | `admin` | Deletes a ticket (`204 No Content`). |

---

## Database Migrations (`migrations/`)

Alembic is configured in `alembic.ini` and `migrations/env.py` to load `DATABASE_URL` from `.env` and enable `compare_type=True`.

Two revisions have been created:
1. **`0838fa54fc89_create_customers_and_tickets_tables.py`** — Creates `customers` and `tickets` tables, indexes (`ix_customers_id`, `ix_customers_email`, `ix_tickets_id`, `ix_tickets_customer_id`), foreign key `tickets.customer_id -> customers.id` (`ON DELETE CASCADE`), and PostgreSQL enums `ticketstatus` and `ticketpriority`.
2. **`558865a8857b_add_users_authentication_table.py`** — Creates `users` table, indexes (`ix_users_id`, `ix_users_email`), and unique foreign key `users.customer_id -> customers.id` (`ON DELETE CASCADE`).

---

## Staff Provisioning Script (`scripts/`)

Public `/api/v1/auth/register` only creates `customer` accounts. Staff (`admin` and `agent`) accounts are provisioned securely via CLI:

```bash
python -m scripts.create_staff --role admin
python -m scripts.create_staff --role agent
```

- Prompts interactively for full name, email (normalized to lowercase), and password via `getpass` (minimum 12 characters, confirmed).
- Checks for existing email duplicates, hashes the password with Argon2, and creates an active `User` with `customer_id=None`.

---

## Machine Learning Pipeline (`ml/`)

### Dataset & Preprocessing

- **Raw Dataset:** `ml/data/raw/Bitext_Sample_Customer_Support_Training_Dataset_27K_responses-v11.csv`
  - **26,872** rows, **5** columns (`flags`, `instruction`, `category`, `intent`, `response`), **0** missing values.
  - **11 categories:** `ACCOUNT`, `ORDER`, `REFUND`, `INVOICE`, `CONTACT`, `PAYMENT`, `FEEDBACK`, `DELIVERY`, `SHIPPING`, `SUBSCRIPTION`, `CANCEL`.
  - **27 fine-grained intents** (~950–1,000 examples per intent in raw data).
- **Processed Splits (`ml/data/processed/`):**
  - `train.csv` (19,708 rows) & `test.csv` (4,927 rows): 80/20 stratified category split after dropping 2,237 exact `(instruction, category)` duplicates (24,635 rows).
  - `train_intent_clean.csv` (19,419 rows) & `test_intent_clean.csv` (4,855 rows): 80/20 stratified intent split after normalizing text (lowercase, strip, collapse whitespace) and removing 2,598 normalized duplicates (24,274 unique instructions, **0** train-test overlap).

### Notebooks Walkthrough

1. **`01_dataset_analysis.ipynb`** — Exploratory data analysis: dataset shape (`26,872 x 5`), null/duplicate checks, category and intent distribution plots, and sample inspection.
2. **`02_data_preprocessing.ipynb`** — Text stripping, category uppercasing, conflict checking (0 conflicting labels), exact deduplication (`24,635` rows), and 80/20 stratified train/test export (`train.csv`, `test.csv`).
3. **`03_ticket_classification.ipynb`** — Baseline category classifier (`TfidfVectorizer(ngram_range=(1, 2), stop_words="english", max_features=50000, min_df=2, sublinear_tf=True)` + `LogisticRegression(class_weight="balanced")`). Achieved **99.65% accuracy** and **0.9968 Macro F1** on the random split (`ticket_category_model.pkl`).
4. **`04_intent_generalization_test.ipynb`** — Stress-tested whether category classifiers generalize to **unseen intents** rather than memorizing intent-specific templates:
   - Initial `StratifiedGroupKFold(n_splits=5)` grouped by intent yielded **71.33% accuracy / 0.3113 Macro F1** because single-intent categories (`CANCEL`, `SUBSCRIPTION`) could not appear in both train and test.
   - Built a controlled **9-category unseen-intent benchmark** (15,940 train / 8,983 test, holding out 1 intent per eligible category) and compared 5 pipelines, discovering that combining **Word + Character (`char_wb`, 3–5 n-grams) TF-IDF** with **LinearSVC** outperformed all other tested linear/probabilistic baselines (`74.92%` accuracy / `0.7107` Macro F1). Also ran `C` hyperparameter tuning (`[0.1, 0.5, 1.0, 2.0, 5.0]`, selecting `C=0.1`) and detailed per-category error analysis.
5. **`05_intent_classification.ipynb`** — Implemented a **Hierarchical Intent-to-Category Classifier**:
   - Trains a `FeatureUnion` (`word_tfidf` + `char_tfidf`) + `LinearSVC(C=1.0, class_weight="balanced")` directly on all **27 intents** (21,497 train / 5,375 test).
   - Maps predicted intent deterministically to its parent category via `intent_to_category`.
   - Achieved **99.91% intent accuracy (0.9991 Macro F1)** and **100.00% hierarchical category accuracy (1.0000 Macro F1)**.
   - Saved as a self-contained dictionary bundle in `ml/models/hierarchical_intent_classifier.pkl`.
6. **`06_model_generalization_testing.ipynb`** — Leakage audit and out-of-distribution evaluation:
   - Identified **78** case/whitespace overlaps between `train.csv` and `test.csv`, and built leak-free `train_intent_clean.csv` / `test_intent_clean.csv` (24,274 rows).
   - Measured train-test cosine similarity (mean `0.7795`, median `0.7915`) and constructed a **group-aware split** using character TF-IDF `NearestNeighbors` + `connected_components` (19,868 template groups, 0 group overlap) — where `LinearSVC` still achieved **99.90%–99.92% accuracy**.
   - Evaluated on **10 unseen messages** (**90.00%** intent & category accuracy) and a **52-message custom out-of-distribution benchmark** (0 overlaps with raw dataset): Top-1 intent accuracy **61.54%** (32/52), Top-2 **78.85%**, Top-3 **84.62%**, category accuracy **71.15%**.
   - Discovered that scikit-learn's `"english"` stop words strip key negations (`not`, `no`, `never`, `without`, `cannot`). Preserving those negation words improved custom 52-message accuracy from **61.54% → 63.46% (33/52)** and group-aware test accuracy to **99.92%**.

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

#### Other Saved Models (`ml/models/`)

- `ticket_category_model.pkl` — Notebook 03 baseline category classifier (random split: 99.65% accuracy).
- `ticket_category_model_intent_split.pkl` — Notebook 04 initial `StratifiedGroupKFold` category classifier.
- `hierarchical_intent_classifier.pkl` — Notebook 05 bundled dictionary (`model`, `intent_to_category`, metadata) predicting 27 intents → 11 categories (99.91% intent accuracy, 100.00% category accuracy on split; 61.54% Top-1 / 84.62% Top-3 on custom 52-message OOD test).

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
   You can generate a strong secret key with:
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

---

## Current Status & Known Observations

- **ML integration pending:** The `ml/src/` directory is currently empty, and the trained models in `ml/models/` are not yet wired into `POST /api/v1/tickets/` for automatic `category` / `intent` prediction.
- **Customer router RBAC argument bug (`app/api/customers.py`):** Line 17 passes a list (`require_roles(["admin", "agent"])`) instead of unpacked strings (`require_roles("admin", "agent")`). Because `require_roles(*allowed_roles: str)` checks `current_user.role not in allowed_roles`, passing a list wraps it as `(["admin", "agent"],)`, which will deny `admin`/`agent` requests until changed to `require_roles("admin", "agent")`.
- **Alembic model import (`migrations/env.py`):** Line 15 imports `Customer, Ticket` from `app.models` without `User`. Adding `User` ensures future `alembic revision --autogenerate` runs continue tracking the `users` table.
