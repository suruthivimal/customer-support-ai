from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Response,
    UploadFile,
)
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.dependencies import require_roles
from app.database import get_db
from app.models.document import Document, DocumentChunk
from app.models.user import User
from app.rag.ingestion import extract_text
from app.rag.retrieval import ingest_document, reembed_all_documents, search_chunks
from app.schemas.knowledge_base import (
    DocumentResponse,
    DocumentTextCreate,
    KnowledgeSearchRequest,
    KnowledgeSearchResponse,
    ReindexResponse,
)

router = APIRouter()

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
_UPLOAD_CHUNK_SIZE = 1024 * 1024  # 1 MB


def _read_upload_with_limit(
    file: UploadFile, max_bytes: int = MAX_UPLOAD_BYTES
) -> bytes:
    """Read an uploaded file in chunks, aborting with 413 if it exceeds max_bytes."""
    if file.size is not None and file.size > max_bytes:
        limit_mb = max_bytes // (1024 * 1024)
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds maximum allowed size of {limit_mb} MB.",
        )

    chunks: list[bytes] = []
    total_bytes = 0

    while True:
        chunk = file.file.read(_UPLOAD_CHUNK_SIZE)
        if not chunk:
            break
        total_bytes += len(chunk)
        if total_bytes > max_bytes:
            limit_mb = max_bytes // (1024 * 1024)
            raise HTTPException(
                status_code=413,
                detail=f"File exceeds maximum allowed size of {limit_mb} MB.",
            )
        chunks.append(chunk)

    return b"".join(chunks)


def _serialize_document(doc: Document, chunk_count: int) -> DocumentResponse:
    return DocumentResponse(
        id=doc.id,
        title=doc.title,
        filename=doc.filename,
        content_type=doc.content_type,
        category=doc.category,
        embedding_model=doc.embedding_model,
        embedding_dim=doc.embedding_dim,
        chunk_count=chunk_count,
        uploaded_by_user_id=doc.uploaded_by_user_id,
        created_at=doc.created_at,
    )


@router.post("/documents", response_model=DocumentResponse, status_code=201)
def upload_document(
    current_user: Annotated[User, Depends(require_roles("admin", "agent"))],
    file: UploadFile = File(...),
    title: str = Form(..., min_length=2, max_length=200),
    category: str | None = Form(default=None, max_length=100),
    db: Session = Depends(get_db),
):
    raw_bytes = _read_upload_with_limit(file)

    try:
        extracted = extract_text(
            raw_bytes,
            file.filename or "document.txt",
            file.content_type,
        )
        document = ingest_document(
            db,
            title=title,
            filename=file.filename or "document.txt",
            content_type=file.content_type or "text/plain",
            text=extracted,
            category=category,
            uploaded_by_user_id=current_user.id,
        )
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))

    return _serialize_document(document, len(document.chunks))


@router.post(
    "/documents/text", response_model=DocumentResponse, status_code=201
)
def create_text_document(
    payload: DocumentTextCreate,
    current_user: Annotated[User, Depends(require_roles("admin", "agent"))],
    db: Session = Depends(get_db),
):
    try:
        document = ingest_document(
            db,
            title=payload.title,
            filename=f"{payload.title.strip().lower().replace(' ', '_')[:60]}.md",
            content_type="text/markdown",
            text=payload.content,
            category=payload.category,
            uploaded_by_user_id=current_user.id,
        )
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))

    return _serialize_document(document, len(document.chunks))


@router.get("/documents", response_model=list[DocumentResponse])
def list_documents(
    current_user: Annotated[User, Depends(require_roles("admin", "agent"))],
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(Document, func.count(DocumentChunk.id))
        .outerjoin(DocumentChunk, DocumentChunk.document_id == Document.id)
        .group_by(Document.id)
        .order_by(Document.id.desc())
    ).all()

    return [_serialize_document(doc, int(count)) for doc, count in rows]


@router.delete("/documents/{document_id}", status_code=204)
def delete_document(
    document_id: int,
    current_user: Annotated[User, Depends(require_roles("admin"))],
    db: Session = Depends(get_db),
):
    document = db.get(Document, document_id)
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")

    db.delete(document)
    db.commit()
    return Response(status_code=204)


@router.post("/search", response_model=KnowledgeSearchResponse)
def search_knowledge_base(
    payload: KnowledgeSearchRequest,
    current_user: Annotated[User, Depends(require_roles("admin", "agent"))],
    db: Session = Depends(get_db),
):
    results = search_chunks(
        db,
        payload.query,
        top_k=payload.top_k,
        category=payload.category,
    )
    return KnowledgeSearchResponse(query=payload.query, results=results)


@router.post("/reindex", response_model=ReindexResponse)
def reindex_knowledge_base(
    current_user: Annotated[User, Depends(require_roles("admin"))],
    db: Session = Depends(get_db),
):
    return reembed_all_documents(db)
