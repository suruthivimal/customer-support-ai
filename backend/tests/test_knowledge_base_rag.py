import io
import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException, UploadFile
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api.knowledge_base import (
    MAX_UPLOAD_BYTES,
    _read_upload_with_limit,
    create_text_document,
    delete_document,
    list_documents,
    reindex_knowledge_base,
    search_knowledge_base,
    upload_document,
)
from app.api.tickets import (
    create_ticket,
    decide_draft_response,
    generate_draft_response,
    get_ticket_context,
)
from app.database import Base
from app.models.customer import Customer
from app.models.ticket import TicketStatus
from app.models.user import User
from app.rag.evaluation import evaluate_draft_grounding
from app.rag.ingestion import chunk_text, extract_text
from app.schemas.knowledge_base import DocumentTextCreate, KnowledgeSearchRequest
from app.schemas.ticket import (
    TicketCreate,
    TicketDraftDecisionRequest,
    TicketDraftGenerateRequest,
)
from scripts.seed_knowledge_base import seed_documents


class TestKnowledgeBaseRAG(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        self.Session = sessionmaker(
            bind=self.engine, autoflush=False, expire_on_commit=False
        )
        Base.metadata.create_all(bind=self.engine)
        self.db = self.Session()

        self.customer = Customer(full_name="Test Buyer", email="buyer@example.com")
        self.db.add(self.customer)
        self.db.flush()

        self.admin = User(
            full_name="Admin User",
            email="admin@example.com",
            hashed_password="x",
            role="admin",
            is_active=True,
            customer_id=None,
        )
        self.agent = User(
            full_name="Agent User",
            email="agent@example.com",
            hashed_password="x",
            role="agent",
            is_active=True,
            customer_id=None,
        )
        self.db.add_all([self.admin, self.agent])
        self.db.commit()
        self.db.refresh(self.admin)
        self.db.refresh(self.agent)

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_chunking_and_text_extraction(self):
        raw = b"# Policy\r\n\r\nRefunds take 5 to 7 business days.\n\n" + (
            b"Additional policy details about damaged items. " * 20
        )
        extracted = extract_text(raw, "refund.md", "text/markdown")
        self.assertIn("Refunds take 5 to 7 business days.", extracted)

        chunks = chunk_text(extracted, chunk_size=250, overlap=40)
        self.assertGreater(len(chunks), 2)
        self.assertTrue(all(len(c) > 0 for c in chunks))

        with self.assertRaises(ValueError):
            extract_text(b"binary", "archive.zip", "application/zip")

    def test_ingest_search_ticket_context_and_delete(self):
        refund_doc = create_text_document(
            DocumentTextCreate(
                title="Refund Policy",
                category="REFUND",
                content=(
                    "Customers may request a full refund within 30 calendar days "
                    "for damaged or defective products. Card refunds appear on "
                    "the bank statement within 5 to 7 business days."
                ),
            ),
            current_user=self.agent,
            db=self.db,
        )
        shipping_doc = create_text_document(
            DocumentTextCreate(
                title="Shipping Policy",
                category="SHIPPING",
                content=(
                    "Standard domestic shipping takes 3 to 5 business days. "
                    "Express shipping delivers within 1 to 2 business days."
                ),
            ),
            current_user=self.agent,
            db=self.db,
        )

        docs = list_documents(current_user=self.agent, db=self.db)
        self.assertEqual(len(docs), 2)
        self.assertEqual({d.id for d in docs}, {refund_doc.id, shipping_doc.id})

        # Search query with paraphrase (money back -> Refund Policy)
        search_res = search_knowledge_base(
            KnowledgeSearchRequest(query="I want my money back for a broken item", top_k=3),
            current_user=self.agent,
            db=self.db,
        )
        self.assertGreaterEqual(len(search_res.results), 1)
        self.assertEqual(search_res.results[0].document_title, "Refund Policy")

        # Reindex endpoint re-embeds stored chunks cleanly
        reindexed = reindex_knowledge_base(current_user=self.admin, db=self.db)
        self.assertEqual(reindexed["reindexed_documents"], 2)
        self.assertGreaterEqual(reindexed["reindexed_chunks"], 2)

        # Create a refund ticket and retrieve policy context for it
        ticket = create_ticket(
            TicketCreate(
                title="Damaged item refund request",
                description="My product arrived damaged and I want a full refund to my card.",
                customer_id=self.customer.id,
            ),
            current_user=self.agent,
            db=self.db,
        )
        ctx = get_ticket_context(
            ticket.id, current_user=self.agent, top_k=2, db=self.db
        )
        self.assertGreaterEqual(len(ctx.results), 1)
        self.assertEqual(ctx.results[0].document_title, "Refund Policy")

        # Delete document cascades chunks
        resp = delete_document(refund_doc.id, current_user=self.admin, db=self.db)
        self.assertEqual(resp.status_code, 204)
        self.assertEqual(len(list_documents(current_user=self.agent, db=self.db)), 1)

        with self.assertRaises(HTTPException) as not_found:
            delete_document(refund_doc.id, current_user=self.admin, db=self.db)
        self.assertEqual(not_found.exception.status_code, 404)

    def test_generate_and_decide_ai_draft_response(self):
        create_text_document(
            DocumentTextCreate(
                title="Refund Policy",
                category="REFUND",
                content=(
                    "Customers may request a full refund within 30 calendar days "
                    "for damaged items. Card refunds take 5 to 7 business days."
                ),
            ),
            current_user=self.agent,
            db=self.db,
        )

        ticket = create_ticket(
            TicketCreate(
                title="Damaged item refund",
                description="My package arrived broken and I need a refund to my card.",
                customer_id=self.customer.id,
            ),
            current_user=self.agent,
            db=self.db,
        )

        with patch.dict(os.environ, {"LLM_PROVIDER": "template"}):
            draft_res = generate_draft_response(
                ticket.id,
                current_user=self.agent,
                payload=TicketDraftGenerateRequest(
                    top_k=3, extra_instructions="Ask for a photo of the damaged item."
                ),
                db=self.db,
            )
        self.assertEqual(draft_res.ticket.ai_draft_status, "pending")
        self.assertIn("Refund Policy", draft_res.ticket.ai_draft_response)
        self.assertIn("Ask for a photo", draft_res.ticket.ai_draft_response)
        self.assertGreaterEqual(len(draft_res.sources), 1)
        self.assertIsNotNone(draft_res.grounding)
        self.assertEqual(draft_res.grounding.status, "grounded")
        self.assertEqual(draft_res.grounding.unverified_numbers, [])

        # Hallucinated timeline not present in policy chunks should be flagged
        hallucinated = evaluate_draft_grounding(
            "Hello, per Refund Policy you will receive a 99% bonus credit in 45 business days.",
            [s.model_dump() for s in draft_res.sources],
            ticket=ticket,
        )
        self.assertTrue(
            {"99%", "45"}.issubset(set(hallucinated["unverified_numbers"]))
        )
        self.assertNotEqual(hallucinated["status"], "grounded")

        # Reject draft
        rejected = decide_draft_response(
            ticket.id,
            TicketDraftDecisionRequest(action="reject"),
            current_user=self.agent,
            db=self.db,
        )
        self.assertEqual(rejected.ai_draft_status, "rejected")
        self.assertIsNone(rejected.final_response)

        # Edit and approve draft
        edited = decide_draft_response(
            ticket.id,
            TicketDraftDecisionRequest(
                action="edit",
                edited_response="We are issuing your refund within 5 to 7 business days.",
                new_status=TicketStatus.RESOLVED,
            ),
            current_user=self.agent,
            db=self.db,
        )
        self.assertEqual(edited.ai_draft_status, "edited")
        self.assertEqual(
            edited.final_response,
            "We are issuing your refund within 5 to 7 business days.",
        )
        self.assertEqual(edited.status, TicketStatus.RESOLVED)
        self.assertIsNotNone(edited.first_responded_at)
        self.assertIsNotNone(edited.resolved_at)
        self.assertIsNotNone(edited.responded_at)

    def test_seed_documents_idempotent_and_replace(self):
        first = seed_documents(self.db)
        self.assertEqual(first["created"], 4)
        self.assertEqual(first["skipped"], 0)

        second = seed_documents(self.db)
        self.assertEqual(second["created"], 0)
        self.assertEqual(second["skipped"], 4)

        replaced = seed_documents(self.db, replace=True)
        self.assertEqual(replaced["replaced"], 4)
        self.assertEqual(replaced["created"], 4)

    def test_upload_file_size_limit(self):
        small_upload = UploadFile(
            file=io.BytesIO(b"Valid refund policy within 30 calendar days."),
            filename="policy.md",
        )
        created = upload_document(
            current_user=self.agent,
            file=small_upload,
            title="Small Policy",
            category="REFUND",
            db=self.db,
        )
        self.assertEqual(created.title, "Small Policy")

        oversized_upload = UploadFile(
            file=io.BytesIO(b"x" * (MAX_UPLOAD_BYTES + 1)),
            filename="huge.txt",
        )
        with self.assertRaises(HTTPException) as ctx:
            _read_upload_with_limit(oversized_upload)
        self.assertEqual(ctx.exception.status_code, 413)
