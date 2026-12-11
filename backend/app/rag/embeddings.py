import os
from functools import lru_cache

import numpy as np
from sklearn.feature_extraction.text import HashingVectorizer

DEFAULT_EMBEDDING_DIM = 384


class HybridHashingEmbedder:
    """
    Stateless 384-dimensional word + character n-gram L2-normalized embedder.
    Provides fast, deterministic local vector embeddings without external downloads.
    """

    model_name = "hashing-word-char-384"
    dimension = DEFAULT_EMBEDDING_DIM

    def __init__(self) -> None:
        self._word_vec = HashingVectorizer(
            analyzer="word",
            lowercase=True,
            ngram_range=(1, 2),
            n_features=self.dimension,
            alternate_sign=False,
            norm=None,
        )
        self._char_vec = HashingVectorizer(
            analyzer="char_wb",
            lowercase=True,
            ngram_range=(3, 4),
            n_features=self.dimension,
            alternate_sign=False,
            norm=None,
        )

    def encode(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []

        word_mat = self._word_vec.transform(texts).toarray()
        char_mat = self._char_vec.transform(texts).toarray()
        combined = (0.7 * word_mat) + (0.3 * char_mat)

        norms = np.linalg.norm(combined, axis=1, keepdims=True)
        norms = np.where(norms == 0.0, 1.0, norms)
        normalized = combined / norms
        return normalized.astype(float).tolist()


@lru_cache(maxsize=1)
def _load_embedder():
    """
    Load SentenceTransformer by default when installed (unless disabled via
    USE_SENTENCE_TRANSFORMERS=false or EMBEDDING_PROVIDER=hashing), falling
    back to HybridHashingEmbedder if unavailable or offline without cache.
    """
    provider = os.getenv("EMBEDDING_PROVIDER", "auto").strip().lower()
    use_st_env = os.getenv("USE_SENTENCE_TRANSFORMERS", "").strip().lower()
    st_model = os.getenv("EMBEDDING_MODEL_NAME", "all-MiniLM-L6-v2").strip()

    should_try_st = provider in ("auto", "sentence_transformers") and use_st_env != "false"

    if should_try_st:
        try:
            from sentence_transformers import SentenceTransformer

            try:
                model = SentenceTransformer(st_model, local_files_only=True)
            except Exception:
                model = SentenceTransformer(st_model)
            return ("sentence_transformer", model, st_model)
        except Exception:
            if provider == "sentence_transformers":
                raise

    embedder = HybridHashingEmbedder()
    return ("hashing", embedder, embedder.model_name)


def get_embedder_info() -> dict:
    """Return active embedding model name and vector dimension."""
    kind, model, name = _load_embedder()
    if kind == "sentence_transformer":
        dim_fn = getattr(
            model, "get_embedding_dimension", None
        ) or getattr(model, "get_sentence_embedding_dimension")
        dim = int(dim_fn())
    else:
        dim = int(model.dimension)
    return {"model_name": name, "dimension": dim}


def embed_texts(texts: list[str]) -> list[list[float]]:
    """Generate L2-normalized embedding vectors for a list of strings."""
    cleaned = [t.strip() for t in texts if isinstance(t, str) and t.strip()]
    if not cleaned:
        raise ValueError("Cannot embed empty text list.")

    kind, model, _ = _load_embedder()
    if kind == "sentence_transformer":
        vectors = model.encode(cleaned, normalize_embeddings=True)
        return np.asarray(vectors, dtype=float).tolist()

    return model.encode(cleaned)


def embed_query(query: str) -> list[float]:
    """Generate an embedding vector for a single search query."""
    if not isinstance(query, str) or not query.strip():
        raise ValueError("Query cannot be empty.")
    return embed_texts([query])[0]
