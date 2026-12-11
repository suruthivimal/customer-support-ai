# AI-Powered Customer Support Intelligence Platform — Project Specification & Development Plan

**Version:** 1.0  
**Target Domain:** E-Commerce Customer Support Automation & Analytics  
**Deployment Target:** Local Development (Windows) → Containerized Local Stack (Docker)

---

## 1. Executive Summary & Engineering Philosophy

The **Customer Support Intelligence Platform** is an AI-powered support automation, triage, and analytics system designed for an e-commerce business. Customers submit support issues such as delayed orders, damaged goods, duplicate charges, or refund requests, and the platform automatically classifies, prioritizes, routes, and assists human agents in resolving them.

Rather than building a collection of disconnected scripts or an ungrounded LLM wrapper, this project is structured as a modular, production-style software engineering system built around six core principles:

1. **Understand each technology before adopting it** — introduce tools only when their development phase begins.
2. **Incremental delivery** — build and verify one vertical feature at a time.
3. **Clean modular separation** — isolate HTTP routing, validation, business logic, ML inference, RAG retrieval, and persistence.
4. **Continuous verification** — test every feature and API contract before moving to the next phase.
5. **Local-first reproducibility** — keep the full stack runnable locally on Windows and portable via Docker.
6. **Interview-ready documentation** — document architectural decisions, trade-offs, and evaluation metrics clearly.

---

## 2. Core Functional Modules

| # | Module | Responsibility | Current Status |
| :- | :--- | :--- | :--- |
| 1 | **Authentication & RBAC** | User registration, OAuth2 password login, JWT tokens, and role-based access (`admin`, `agent`, `customer`) | Implemented |
| 2 | **Ticket Management** | Create, search, filter, paginate, update status, and delete support tickets | Implemented |
| 3 | **AI Classification** | Automatically predict ticket intent (27 intents) and category (11 categories) with decision-margin confidence | Implemented |
| 4 | **Priority Prediction** | Identify urgent and high-risk issues using compiled regex rules + ML signals | Implemented |
| 5 | **Human-in-the-Loop Review** | Flag low-confidence predictions (`needs_review`), review queue, and record agent corrections & notes | Implemented |
| 6 | **Analytics** | Aggregate ticket volume, status, priority, category, sentiment, SLA status, and pending review counts | Implemented |
| 7 | **Sentiment Analysis** | Detect positive, neutral, and negative customer sentiment | Implemented |
| 8 | **SLA Prediction & Tracking** | Calculate priority-based first-response/resolution deadlines and evaluate SLA compliance | Implemented |
| 9 | **Knowledge Base** | Upload, parse, chunk, and index company policy documents (`.txt`, `.md`, `.pdf`) | Implemented |
| 10 | **RAG Assistant** | Retrieve relevant policy passages via `all-MiniLM-L6-v2` dense embeddings & cosine similarity | Implemented |
| 11 | **LLM Response Generator** | Generate policy-grounded draft responses for human agents to approve, edit, or reject | Implemented |

---

## 3. End-to-End Platform Workflow

### Example Scenario
A customer submits: *"I paid twice but received only one order."*

1. **Intake & Validation (FastAPI + Pydantic):** Request is authenticated via JWT, validated, and persisted to PostgreSQL.
2. **ML & Heuristic Intelligence:**
   * **Intent & Category Classifier:** Predicts intent `payment_issue` → category `PAYMENT` and computes the SVM decision margin.
   * **Priority Engine:** Detects `"paid twice"` / duplicate-charge patterns and assigns `HIGH` priority.
   * **Sentiment & SLA *(Planned)*:** Detects negative sentiment and estimates SLA breach risk.
   * **Review Flagging:** If the decision margin is below `0.75`, flags `needs_review = True`.
3. **RAG + LLM Assistance *(Planned)*:**
   * **Embedding & Retrieval:** Embeds the ticket query and retrieves matching billing/refund policy chunks from PostgreSQL (`pgvector`).
   * **Draft Generation:** LLM generates a policy-grounded response suggestion for the support agent.
4. **Human Agent Review & Resolution:**
   * Agents inspect flagged tickets in the Review Queue, verify or override the ML category/intent, review/edit the suggested reply, and update ticket status (`open` → `in_progress` → `resolved`).

```mermaid
flowchart TD
    A["Customer Submits Ticket (Next.js UI)"] --> B["FastAPI Backend (JWT Auth + Pydantic Validation)"]
    B --> C["ML Classifier (Intent + Category + Margin)"]
    B --> D["Priority Engine (Urgency Rules / Risk)"]
    C --> E{"Decision Margin < 0.75?"}
    E -- Yes --> F["Flag needs_review = True"]
    E -- No --> G["Auto-Classified Ticket"]
    F --> H["Store Ticket in PostgreSQL"]
    G --> H
    D --> H
    H --> I["RAG Pipeline: Retrieve Policy Docs (pgvector) - Planned"]
    I --> J["LLM Draft Response Generator - Planned"]
    J --> K["Human Agent Review Dashboard (Approve / Correct / Resolve)"]
```

---

## 4. System Architecture (4-Layer Design)

The system is organized into four distinct architectural layers communicating over REST/JSON between `localhost:3000` (Next.js) and `localhost:8000` (FastAPI).

```mermaid
flowchart LR
    subgraph L1["Layer 1: Presentation (Next.js + Tailwind)"]
        UI["Login / Dashboard / Tickets / Review / KB UI"]
    end

    subgraph L2["Layer 2: Backend API (FastAPI + Pydantic v2)"]
        API["Auth, Customers, Tickets, Predictions, Analytics, KB APIs"]
    end

    subgraph L3["Layer 3: Intelligence (ML + RAG + LLM)"]
        ML["TF-IDF + LinearSVC / Priority Engine / Sentiment & SLA"]
        RAG["Embeddings + Retrieval + LLM Generation"]
    end

    subgraph L4["Layer 4: Infrastructure & Data"]
        PG["PostgreSQL + pgvector"]
        ASYNC["Redis + Celery (Background Tasks)"]
        OBS["MLflow + Langfuse (Tracking & Monitoring)"]
    end

    UI -- "HTTP / JSON / REST" --> API
    API --> ML
    API --> RAG
    API --> PG
    API --> ASYNC
    ML --> OBS
    RAG --> PG
    RAG --> OBS
```

### Layer Breakdown

* **Layer 1 — Presentation (`Next.js` + `TypeScript` + `Tailwind CSS`):**
  Handles authentication views, staff analytics dashboard, ticket search/filtering, ticket detail & human review workflows, and upcoming Knowledge Base and AI response review interfaces.
* **Layer 2 — Backend API (`FastAPI` + `Pydantic v2`):**
  Handles HTTP routing, JWT authentication and RBAC enforcement, request/response validation, orchestration of business services, and database transactions.
* **Layer 3 — Intelligence (`Scikit-learn`, `Transformers`, `Sentence Transformers`, `LangChain`):**
  Encapsulates predictive ML models (intent/category classification, sentiment analysis, priority/SLA prediction) and the RAG pipeline (document ingestion, chunk embedding, semantic retrieval, and LLM response generation).
* **Layer 4 — Infrastructure (`PostgreSQL`, `pgvector`, `Redis`, `Celery`, `MLflow`, `Langfuse`):**
  Provides relational and vector persistence, asynchronous background job execution (e.g., document indexing and batch inference), ML experiment tracking, and LLM tracing/observability.

---

## 5. Technology Stack

> **Adoption Rule:** Dependencies are installed only when their corresponding development phase starts to keep the local environment clean and understandable.

| Layer | Technology | Purpose | Phase Introduced |
| :--- | :--- | :--- | :--- |
| **Frontend** | Next.js + TypeScript | Modern React web application & routing | Phase 8 (Scaffolded early) |
| **UI Styling** | Tailwind CSS | Utility-first responsive styling | Phase 8 |
| **Backend API** | FastAPI | High-performance Python REST API | Phase 1 |
| **Validation** | Pydantic v2 | Request/response schema validation | Phase 1 |
| **ORM & Migrations** | SQLAlchemy 2 + Alembic | Relational modeling & schema migrations | Phase 2 |
| **Authentication** | PyJWT + OAuth2 + Argon2 (`pwdlib`) | Stateless bearer auth & secure password hashing | Phase 3 |
| **Database** | PostgreSQL | Persistent relational application storage | Phase 2 |
| **Vector Search** | `pgvector` | Semantic similarity search inside PostgreSQL | Phase 5 |
| **Classical ML & NLP** | Scikit-learn (+ Transformers later) | Ticket intent/category, sentiment, and SLA models | Phase 4 |
| **Embeddings** | Sentence Transformers | Dense vector embeddings for knowledge base docs | Phase 5 |
| **LLM Orchestration** | LangChain | RAG retrieval chains and prompt orchestration | Phase 5–6 |
| **RAG Evaluation** | RAGAS | Faithfulness, relevancy, and context precision metrics | Phase 6 |
| **Experiment Tracking** | MLflow | Model metrics, parameters, and artifact logging | Phase 7 |
| **LLM Observability** | Langfuse | Prompt tracing, latency, and token cost monitoring | Phase 7 |
| **Cache & Task Queue** | Redis + Celery | Background document ingestion & async AI jobs | Phase 7 |
| **Testing** | Pytest | Automated API, auth, ML, and integration tests | Continuous / Phase 9 |
| **Containerization** | Docker + Docker Compose | Reproducible multi-service local deployment | Phase 9 |
| **Version Control** | Git + GitHub | Source control and milestone tracking | Phase 1 |

---

## 6. Nine-Phase Development Roadmap

| Phase | Focus Area | Key Deliverables | Status |
| :---: | :--- | :--- | :--- |
| **1** | **FastAPI Fundamentals & Ticket CRUD** | FastAPI app setup, Pydantic schemas, core ticket endpoints | **Completed** |
| **2** | **PostgreSQL, SQLAlchemy & Alembic** | Relational `customers` and `tickets` models, DB session, migrations | **Completed** |
| **3** | **JWT Authentication & RBAC** | `users` table, Argon2 hashing, OAuth2 `/token`, `/register`, `/me`, `require_roles` | **Completed** |
| **4** | **ML Models & Ticket Intelligence** | Hierarchical intent/category classifier (`LinearSVC`), TweetEval sentiment classifier, regex + ML priority engine, priority-based SLA tracking, human review workflow, and analytics | **Completed** |
| **5** | **Document Processing & RAG** | Document & chunk models, word-boundary ingestion (`.txt`/`.md`/`.pdf`), `all-MiniLM-L6-v2` embeddings, semantic retrieval, KB seeder, and RAG benchmark (`100%` Hit@1) | **Completed** |
| **6** | **LLM Response Generation** | Pluggable LLM (`Gemini`/`OpenAI`/`Groq`/`Ollama`) + grounded template fallback, agent approve/edit/reject workflow, and customer response view | **Completed** |
| **7** | **Background Jobs & Observability** | Redis + Celery workers for async ingestion/inference, MLflow tracking, Langfuse tracing | Planned (Optional) |
| **8** | **Complete Next.js Dashboard** | Split-panel login & register, analytics dashboard with progress bars, ticket queue & filters, new ticket UI, ticket detail + SLA + RAG + AI Draft Assistant, and Knowledge Base manager | **Completed** |
| **9** | **Testing & Containerization** | Automated backend `unittest`/`pytest` suite (`12` tests — **Done**); `Dockerfile`s & `docker-compose.yml` with `pgvector` (**Planned**) | **In Progress** |

### Practical Engineering Notes
* **Test continuously rather than waiting for Phase 9:** Add `pytest` coverage for Phases 1–4 before starting Phase 5 so API and RBAC contracts stay protected during RAG integration.
* **Celery on Windows:** Because Celery does not support native Windows prefork pools well, run Celery with `--pool=solo` during local debugging or containerize Redis + Celery workers via Docker Compose.
* **SLA Prediction Data:** Since public intent datasets lack ticket resolution timestamps, SLA risk prediction should either use simulated historical resolution data or a transparent rule-based SLA policy engine.

---

## 7. Target Repository Structure

The repository evolves gradually toward the following modular layout as phases are completed:

```text
customer-support-ai/
├── backend/
│   ├── app/
│   │   ├── api/                 # Versioned FastAPI routers (auth, customers, tickets, predictions, analytics, knowledge_base)
│   │   ├── core/                # Config, security (Argon2/JWT), auth & RBAC dependencies
│   │   ├── models/              # SQLAlchemy ORM models (user, customer, ticket, document)
│   │   ├── schemas/             # Pydantic v2 request/response contracts
│   │   ├── services/            # Business & orchestration logic (priority_engine, ticket_service, auth_service)
│   │   ├── rag/                 # Planned: ingestion.py, embeddings.py, retrieval.py, generation.py
│   │   ├── database.py          # SQLAlchemy engine, SessionLocal, Base, get_db()
│   │   └── main.py              # FastAPI entrypoint and router registration
│   ├── ml/
│   │   ├── data/                # Raw & processed datasets and evaluation outputs
│   │   ├── notebooks/           # EDA, preprocessing, model experiments & generalization testing
│   │   ├── models/              # Serialized production models (.pkl)
│   │   ├── reports/             # Model comparison reports
│   │   └── src/                 # Production ML inference modules (predictor, sentiment, sla)
│   ├── migrations/              # Alembic migration environment & versioned scripts
│   ├── scripts/                 # Operational CLI utilities (e.g., create_staff.py)
│   ├── tests/                   # Planned: Pytest unit & API integration tests
│   ├── requirements.txt
│   ├── .env.example
│   └── README.md
├── frontend/
│   ├── src/
│   │   ├── app/                 # Next.js App Router pages (/, /dashboard, /tickets, /tickets/[ticketId], /kb)
│   │   ├── components/          # Reusable UI components
│   │   ├── hooks/               # Custom React hooks
│   │   ├── services/            # Typed API client calls
│   │   ├── types/               # Shared TypeScript interfaces
│   │   └── lib/                 # Auth token helpers & utilities
│   ├── public/
│   └── package.json
├── documents/                   # Sample company policies & manuals for RAG ingestion (Planned)
├── docker/                      # Dockerfiles & container configuration (Planned)
├── docker-compose.yml           # Multi-container orchestration (Planned)
├── .gitignore
├── PROJECT_PLAN.md              # This specification & roadmap document
└── README.md
```

---

## 8. Separation of Concerns: How a Feature Flows

Using **Ticket Classification** as an example, responsibilities remain strictly isolated across modules:

1. **`api/`** — Receives the HTTP request, authenticates the user, and returns HTTP responses.
2. **`schemas/`** — Validates incoming JSON payloads and serializes outgoing data shapes.
3. **`services/`** — Coordinates business rules (e.g., priority assignment, status workflows, RAG orchestration).
4. **`ml/` & `rag/`** — Executes model inference, margin scoring, vector retrieval, and LLM generation.
5. **`models/`** — Defines PostgreSQL tables, indexes, foreign keys, and relationships.

This clean boundary ensures that ML models, LLM providers, or database schemas can be upgraded independently without breaking API consumers or frontend views.
