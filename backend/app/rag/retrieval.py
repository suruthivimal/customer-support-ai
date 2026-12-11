import numpy as np
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.document import Document, DocumentChunk
from app.rag.embeddings import embed_query, embed_texts, get_embedder_info
from app.rag.ingestion import chunk_text, clean_text


def ingest_document(
    db: Session,
    *,
    title: str,
    filename: str,
    content_type: str,
    text: str,
    category: str | None = None,
    uploaded_by_user_id: int | None = None,
    chunk_size: int = 500,
    overlap: int = 80,
) -> Document:
    """
    Clean, chunk, embed, and persist a knowledge base document and its chunks.
    """
    cleaned = clean_text(text)
    if not cleaned:
        raise ValueError("Document contains no readable text.")

    chunks = chunk_text(cleaned, chunk_size=chunk_size, overlap=overlap)
    if not chunks:
        raise ValueError("Failed to generate document chunks.")

    embedder_info = get_embedder_info()
    vectors = embed_texts(chunks)

    norm_category = category.strip().upper() if category and category.strip() else None

    document = Document(
        title=title.strip(),
        filename=filename,
        content_type=content_type,
        category=norm_category,
        embedding_model=embedder_info["model_name"],
        embedding_dim=embedder_info["dimension"],
        uploaded_by_user_id=uploaded_by_user_id,
    )

    db.add(document)
    db.flush()

    chunk_rows = [
        DocumentChunk(
            document_id=document.id,
            chunk_index=idx,
            content=chunk_content,
            embedding=vec,
        )
        for idx, (chunk_content, vec) in enumerate(zip(chunks, vectors))
    ]
    db.add_all(chunk_rows)
    db.commit()
    db.refresh(document)
    return document


def search_chunks(
    db: Session,
    query: str,
    *,
    top_k: int = 5,
    category: str | None = None,
    min_score: float = 0.05,
) -> list[dict]:
    """
    Retrieve the top-k semantically similar knowledge base chunks for a query.
    Falls back across all categories if a category filter has no matching docs.
    """
    embedder_info = get_embedder_info()
    query_vec = np.asarray(embed_query(query), dtype=float)
    query_dim = int(query_vec.shape[0])

    base_stmt = (
        select(DocumentChunk, Document)
        .join(Document, DocumentChunk.document_id == Document.id)
        .where(
            Document.embedding_dim == query_dim,
            Document.embedding_model == embedder_info["model_name"],
        )
    )

    rows = []
    if category and category.strip():
        cat_stmt = base_stmt.where(
            func.lower(Document.category) == category.strip().lower()
        )
        rows = db.execute(cat_stmt).all()

    if not rows:
        rows = db.execute(base_stmt).all()

    if not rows:
        return []

    matrix = np.asarray([chunk.embedding for chunk, _ in rows], dtype=float)
    scores = matrix @ query_vec

    ranked_indices = np.argsort(scores)[::-1]
    results: list[dict] = []

    for idx in ranked_indices:
        score = float(scores[idx])
        if score < min_score:
            continue
        chunk, doc = rows[int(idx)]
        results.append(
            {
                "chunk_id": chunk.id,
                "document_id": doc.id,
                "document_title": doc.title,
                "category": doc.category,
                "chunk_index": chunk.chunk_index,
                "content": chunk.content,
                "score": round(score, 4),
            }
        )
        if len(results) >= top_k:
            break

    return results


def reembed_all_documents(db: Session) -> dict:
    """
    Re-generate embeddings for all stored knowledge base documents using
    the currently active embedding model.
    """
    embedder_info = get_embedder_info()
    docs = db.scalars(select(Document).order_by(Document.id)).all()

    total_docs = 0
    total_chunks = 0

    for doc in docs:
        chunks = sorted(doc.chunks, key=lambda c: c.chunk_index)
        if not chunks:
            continue

        vectors = embed_texts([c.content for c in chunks])
        for chunk, vec in zip(chunks, vectors):
            chunk.embedding = vec
            total_chunks += 1

        doc.embedding_model = embedder_info["model_name"]
        doc.embedding_dim = embedder_info["dimension"]
        total_docs += 1

    db.commit()
    return {
        "reindexed_documents": total_docs,
        "reindexed_chunks": total_chunks,
        "embedding_model": embedder_info["model_name"],
        "embedding_dim": embedder_info["dimension"],
    }
