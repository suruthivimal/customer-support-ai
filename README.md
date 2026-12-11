# SupportAI — AI-Powered Customer Support Intelligence Platform

An end-to-end full-stack **Customer Support Triage, SLA Management, Knowledge Base RAG, and AI Response Assistant** platform built with **FastAPI**, **PostgreSQL**, **SQLAlchemy 2**, **Scikit-learn**, **Sentence Transformers**, and **Next.js**.

---

## Key Capabilities

* **Authentication & Role-Based Access Control (RBAC):**
  * OAuth2 password flow + HS256 JWT tokens (`HttpOnly` cookies for browser sessions + Bearer token API support), Argon2 (`pwdlib`) password hashing, and sliding-window login rate limiting (`429`).
  * Three scoped roles: `customer` (self-registration, own ticket creation & tracking), `agent` (triage, review queue, customer management, RAG search, AI draft approval), and `admin` (full management + knowledge base deletion/reindexing).
* **Automated Multi-Signal Ticket Triage:**
  * **Hierarchical Intent & Category Classification:** Word + character TF-IDF + `LinearSVC` predicting **27 intents** mapped deterministically to **11 support categories**.
  * **Confidence Guard & Human-in-the-Loop Review:** Computes SVM decision-score margins; tickets with margin `< 0.75` are flagged (`needs_review = True`) for staff verification and correction.
  * **Customer Sentiment Detection:** Pretrained 3-class RoBERTa transformer (`cardiffnlp/twitter-roberta-base-sentiment-latest`) predicting `positive`, `neutral`, or `negative` (with `LinearSVC` fallback).
  * **Hybrid Priority Engine:** Combines compiled word-boundary regex rules (security breaches, outages, billing failures, urgency negation handling) with ML signals (`sentiment`, `category`, `intent`) to assign `URGENT`, `HIGH`, `MEDIUM`, or `LOW`.
* **SLA Deadline & Compliance Tracking:**
  * Automatically computes `first_response_due_at` and `resolution_due_at` from priority (`URGENT`: 15m/4h, `HIGH`: 1h/8h, `MEDIUM`: 4h/24h, `LOW`: 8h/72h).
  * Stamps `first_responded_at` and `resolved_at`, recalculates deadlines on priority updates, and tracks `on_track`, `met`, and `breached` counts.
* **Knowledge Base & Dense Semantic RAG:**
  * Upload `.txt`, `.md`, `.csv`, or `.pdf` policy files (or paste text directly) — cleaned, chunked on word boundaries, and embedded with **`all-MiniLM-L6-v2` (384-d)** (with stateless hashing fallback).
  * Surfaces top matching policy excerpts and match scores directly on every ticket detail view.
* **Policy-Grounded AI Draft Response Assistant:**
  * Generates customer-ready reply drafts grounded in retrieved Knowledge Base chunks using **Gemini**, **OpenAI**, **Groq**, local **Ollama**, or a built-in **policy-grounded template** fallback.
  * Supports full agent **Approve**, **Edit & Approve**, or **Reject** workflows and publishes finalized responses to customers.
* **Executive Intelligence Dashboard (Next.js + Tailwind):**
  * Interactive analytics cards, percentage distribution bars (Category, Priority, Sentiment, SLA Status), searchable/filterable ticket queue, Knowledge Base manager, and ticket detail workspace.

---

## System Architecture

```mermaid
flowchart LR
    UI["Next.js 16 + TypeScript + Tailwind UI"] -- "REST / JSON + JWT" --> API["FastAPI Backend (/api/v1)"]
    API --> ML["ML Triage (Intent/Category + Sentiment + Priority + SLA)"]
    API --> RAG["RAG Pipeline (Ingestion + all-MiniLM-L6-v2 + Cosine Retrieval)"]
    RAG --> LLM["Draft Generator (Gemini / OpenAI / Groq / Ollama / Template)"]
    API --> DB["PostgreSQL (Users, Customers, Tickets, Documents, Chunks)"]
```

---

## Verified ML & RAG Benchmarks

| Component | Model / Method | Evaluation Dataset | Key Metrics |
| :--- | :--- | :--- | :--- |
| **Intent Classifier** | Word + Char TF-IDF + `LinearSVC` (27 intents) | Bitext 27K (`test_intent_clean.csv` / OOD) | **99.91%** clean split acc; **63.46%** custom 52-msg OOD acc |
| **Category (Unseen Intents)** | Word + Char TF-IDF + `LinearSVC` | Held-out intent split (9 categories, 8,983 rows) | **74.92%** acc / **0.7107** Macro F1 |
| **Sentiment (Baseline)** | Word TF-IDF + `LinearSVC` (`C=0.1`) | Support 24 msgs / TweetEval 1,200 sample | **87.50%** Support / **59.92%** TweetEval |
| **Sentiment (Upgraded)** | **`cardiffnlp/twitter-roberta-base-sentiment-latest`** | Support 24 msgs / TweetEval 1,200 sample | **100.00%** Support / **74.42%** TweetEval |
| **RAG Retrieval (Baseline)** | `hashing-word-char-384` | 16 paraphrased policy queries | **75.00%** Hit@1 / **87.50%** Hit@3 / **0.8021** MRR@3 |
| **RAG Retrieval (Dense)** | **`all-MiniLM-L6-v2` (384-d)** | 16 paraphrased policy queries | **100.00%** Hit@1 / **100.00%** Hit@3 / **1.0000** MRR@3 |

---

## Repository Structure

```text
customer-support-ai/
├── backend/
│   ├── app/
│   │   ├── api/                 # auth, customers, tickets, predictions, analytics, knowledge_base
│   │   ├── core/                # config, Argon2/JWT security, rate_limit, OAuth2/cookie RBAC
│   │   ├── models/              # Customer, Ticket, User, Document, DocumentChunk
│   │   ├── rag/                 # ingestion.py, embeddings.py, retrieval.py, evaluation.py, generation.py
│   │   ├── schemas/             # Pydantic v2 contracts
│   │   ├── services/            # priority_engine.py, sla_engine.py
│   │   ├── database.py          # SQLAlchemy 2 engine & SessionLocal
│   │   └── main.py              # FastAPI entrypoint
│   ├── migrations/              # Alembic configuration & 9 schema revisions
│   ├── ml/                      # Datasets, notebooks (01-07), .pkl models, eval scripts & reports
│   ├── scripts/                 # create_staff.py, seed_knowledge_base.py
│   ├── tests/                   # Unit & FastAPI TestClient HTTP/PostgreSQL integration tests
│   ├── Dockerfile
│   ├── requirements.txt
│   └── README.md
├── frontend/
│   ├── src/
│   │   ├── app/                 # /, /register, /dashboard, /tickets, /review-queue, /customers, /knowledge-base
│   │   ├── components/          # AppShell.tsx, PaginationBar.tsx, Icons.tsx
│   │   └── lib/                 # api.ts, types.ts
│   └── Dockerfile
├── .github/workflows/ci.yml     # Automated PostgreSQL migrations, unittest, eslint, tsc & build
├── docker-compose.yml           # Full stack (pgvector/pgvector:pg16 + FastAPI + Next.js)
├── documents/                   # Ready-to-seed sample company policy markdown files
├── PROJECT_PLAN.md              # Architecture & 9-phase engineering roadmap
└── README.md
```

---

## Quickstart (Local Setup)

### 1. Backend Setup
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Create `backend/.env` from `backend/.env.example`:
```env
DATABASE_URL=postgresql+psycopg://postgres:YOUR_PASSWORD@localhost:5432/customer_support_db
SECRET_KEY=YOUR_32_PLUS_CHAR_SECRET_KEY
# Optional live LLM key (falls back to policy-grounded template if omitted):
# GEMINI_API_KEY=
```

Run migrations, seed sample company policies, and create an admin user:
```powershell
alembic upgrade head
python -m scripts.seed_knowledge_base
python -m scripts.create_staff --role admin
uvicorn app.main:app --reload
```
* Backend API: `http://localhost:8000` (Swagger Docs: `http://localhost:8000/docs`)

### 2. Frontend Setup
Create `frontend/.env.local`:
```env
NEXT_PUBLIC_API_URL=http://localhost:8000
```
Start Next.js:
```powershell
cd frontend
npm install
npm run dev
```
* Frontend App: `http://localhost:3000`

### 3. Docker Compose Quickstart
Run PostgreSQL (`pgvector/pgvector:pg16`), FastAPI (with Alembic migrations), and Next.js together:
```powershell
docker compose up --build
```

### 4. Running Tests & Benchmarks
```powershell
# Backend unit & HTTP integration tests
cd backend
.\.venv\Scripts\python.exe -m unittest discover -s tests -v

# Optional: run HTTP integration tests against a PostgreSQL test database
$env:TEST_DATABASE_URL="postgresql+psycopg://postgres:YOUR_PASSWORD@localhost:5432/customer_support_test"
.\.venv\Scripts\python.exe -m unittest tests.test_http_integration -v

# RAG retrieval benchmark (outputs backend/ml/reports/rag_evaluation.csv)
.\.venv\Scripts\python.exe -m ml.evaluate_rag

# Frontend lint, TypeScript & build checks
cd ..\frontend
npm run lint
npx tsc --noEmit
npm run build
```

---

## UI Screenshots

### Sign-In
![Sign-In](docs/screenshots/01-login.png)

### Executive Intelligence Dashboard
![Executive Dashboard](docs/screenshots/02-dashboard.png)

### Support Tickets Queue & Filters
![Tickets Queue](docs/screenshots/03-tickets-queue.png)

### Ticket Detail, Policy RAG & AI Draft Assistant
![Ticket Detail and AI Draft](docs/screenshots/04-ticket-detail-ai-draft.png)

### Human-in-the-Loop Review Queue
![Review Queue](docs/screenshots/05-review-queue.png)

### Customers Directory & Inspector
![Customers Directory](docs/screenshots/06-customers.png)

### Knowledge Base & Semantic Retrieval
![Knowledge Base](docs/screenshots/07-knowledge-base.png)
