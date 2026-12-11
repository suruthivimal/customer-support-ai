from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class DocumentTextCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    content: str = Field(min_length=20)
    category: Optional[str] = Field(default=None, max_length=100)


class DocumentResponse(BaseModel):
    id: int
    title: str
    filename: str
    content_type: str
    category: Optional[str] = None
    embedding_model: str
    embedding_dim: int
    chunk_count: int
    uploaded_by_user_id: Optional[int] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class KnowledgeSearchRequest(BaseModel):
    query: str = Field(min_length=2, max_length=1000)
    category: Optional[str] = Field(default=None, max_length=100)
    top_k: int = Field(default=5, ge=1, le=20)


class KnowledgeChunkResult(BaseModel):
    chunk_id: int
    document_id: int
    document_title: str
    category: Optional[str] = None
    chunk_index: int
    content: str
    score: float


class KnowledgeSearchResponse(BaseModel):
    query: str
    results: list[KnowledgeChunkResult]


class ReindexResponse(BaseModel):
    reindexed_documents: int
    reindexed_chunks: int
    embedding_model: str
    embedding_dim: int
