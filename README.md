# SupportAI — AI-Powered Customer Support Intelligence Platform

An end-to-end full-stack **Customer Support Triage, SLA Management, Knowledge Base RAG, and AI Response Assistant** platform built with **FastAPI**, **PostgreSQL**, **SQLAlchemy 2**, **Scikit-learn**, **Sentence Transformers**, and **Next.js**.

---

## Key Capabilities

* **Authentication & Role-Based Access Control (RBAC):**
  * OAuth2 password flow + HS256 JWT tokens + Argon2 (`pwdlib`) password hashing.
  * Three scoped roles: `customer` (self-registration, own ticket creation & tracking), `agent` (triage, review, RAG search, AI draft approval), and `admin` (full management + knowledge base deletion/reindexing).
* **Automated Multi-Signal Ticket Triage:**
  * **Hierarchical Intent & Category Classification:** Word + character TF-IDF + `LinearSVC` predicting **27 intents** mapped deterministically to **11 support categories**.
  * **Confidence Guard & Human-in-the-Loop Review:** Computes SVM decision-score margins; tickets with margin `< 0.75` are flagged (`needs_review = True`) for staff verification and correction.
  * **Customer Sentiment Detection:** `LinearSVC` classifier (`positive`, `neutral`, `negative`) trained on TweetEval with negation/punctuation preservation.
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
| **Sentiment Classifier** | Word TF-IDF + `LinearSVC` (`C=0.1`) | TweetEval (`12,284` test tweets) | **60.48%** acc / **0.5969** Macro F1 |
| **RAG Retrieval (Baseline)** | `hashing-word-char-384` | 16 paraphrased policy queries | **75.00%** Hit@1 / **87.50%** Hit@3 / **0.8021** MRR@3 |
| **RAG Retrieval (Dense)** | **`all-MiniLM-L6-v2` (384-d)** | 16 paraphrased policy queries | **100.00%** Hit@1 / **100.00%** Hit@3 / **1.0000** MRR@3 |

---

## Repository Structure

```text
customer-support-ai/
├── backend/
│   ├── app/
│   │   ├── api/                 # auth, customers, tickets, predictions, analytics, knowledge_base
│   │   ├── core/                # config, Argon2/JWT security, OAuth2 & RBAC dependencies
│   │   ├── models/              # Customer, Ticket, User, Document, DocumentChunk
│   │   ├── rag/                 # ingestion.py, embeddings.py, retrieval.py, generation.py
│   │   ├── schemas/             # Pydantic v2 contracts
│   │   ├── services/            # priority_engine.py, sla_engine.py
│   │   ├── database.py          # SQLAlchemy 2 engine & SessionLocal
│   │   └── main.py              # FastAPI entrypoint
│   ├── migrations/              # Alembic configuration & 9 schema revisions
│   ├── ml/                      # Datasets, notebooks (01-07), .pkl models, eval scripts & reports
│   ├── scripts/                 # create_staff.py, seed_knowledge_base.py
│   ├── tests/                   # Automated unittest/pytest suite (12 tests)
│   ├── requirements.txt
│   └── README.md
├── frontend/
│   └── src/
│       ├── app/                 # /, /register, /dashboard, /tickets, /tickets/new, /tickets/[ticketId], /knowledge-base
│       ├── components/          # AppShell.tsx, Icons.tsx
│       └── lib/                 # api.ts, types.ts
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

### 3. Running Tests & Benchmarks
```powershell
# Backend test suite (12 tests)
cd backend
.\.venv\Scripts\python.exe -m unittest discover -s tests -v

# RAG retrieval benchmark (outputs backend/ml/reports/rag_evaluation.csv)
.\.venv\Scripts\python.exe -m ml.evaluate_rag

# Frontend lint & TypeScript checks
cd ..\frontend
npm run lint
npx tsc --noEmit
```
