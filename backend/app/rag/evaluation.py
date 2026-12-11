import re

import numpy as np

from app.rag.embeddings import embed_texts

_STOPWORDS = frozenset({
    "the", "a", "an", "and", "or", "but", "if", "in", "on", "at", "to",
    "for", "of", "with", "by", "from", "as", "is", "are", "was", "were",
    "be", "been", "being", "have", "has", "had", "do", "does", "did",
    "will", "would", "can", "could", "should", "may", "might", "must",
    "you", "your", "we", "our", "us", "they", "their", "this", "that",
    "these", "those", "it", "its", "please", "thank", "hello", "best",
    "regards", "team", "support", "customer", "ticket", "dear",
})

_BOILERPLATE_PREFIXES = (
    "hello",
    "hi ",
    "dear ",
    "thank you for reaching out",
    "thank you for contacting",
    "here is the relevant guidance",
    "additional note:",
    "best regards",
    "sincerely",
    "kind regards",
    "customer support team",
    "please reply to this ticket",
)


def _content_tokens(text: str) -> set[str]:
    return {
        tok
        for tok in re.findall(r"[a-z]{3,}", text.lower())
        if tok not in _STOPWORDS
    }


def _extract_numbers(text: str) -> set[str]:
    # Ignore markdown ordered-list prefixes like "1. " at the start of a line
    without_list_markers = re.sub(r"(?m)^\s*\d+\.\s+", "", text)
    return set(re.findall(r"\b\d+(?:\.\d+)?%?(?!\w)", without_list_markers))


def _split_sentences(draft: str) -> list[str]:
    raw_lines = [line.strip() for line in draft.splitlines() if line.strip()]
    sentences: list[str] = []
    for line in raw_lines:
        lower = line.lower()
        if any(lower.startswith(prefix) for prefix in _BOILERPLATE_PREFIXES):
            continue
        # Strip markdown bullet/bold markers
        cleaned = re.sub(r"^[-*•]\s*", "", line).replace("**", "").strip()
        if not cleaned or cleaned.endswith(":"):
            continue
        for part in re.split(r"(?<=[.!?])\s+", cleaned):
            part = part.strip()
            if len(part) >= 12:
                sentences.append(part)
    return sentences


def evaluate_draft_grounding(
    draft: str,
    chunks: list[dict],
    ticket=None,
) -> dict:
    """
    Verify how faithfully a generated draft reply sticks to retrieved policy chunks.

    Combines:
    1. Numeric/timeline claim verification against policy chunks and ticket text.
    2. Semantic + lexical sentence-level faithfulness against retrieved chunks.
    3. Retrieved source coverage.
    """
    if not draft or not draft.strip():
        return {
            "grounding_score": 0.0,
            "status": "ungrounded",
            "supported_sentences": 0,
            "total_sentences": 0,
            "cited_sources": [],
            "unverified_numbers": [],
            "notes": ["Draft is empty."],
        }

    if not chunks:
        return {
            "grounding_score": 0.0,
            "status": "ungrounded",
            "supported_sentences": 0,
            "total_sentences": len(_split_sentences(draft)),
            "cited_sources": [],
            "unverified_numbers": sorted(_extract_numbers(draft)),
            "notes": ["No Knowledge Base policy chunks were retrieved for grounding."],
        }

    chunk_texts = [c["content"] for c in chunks if c.get("content")]
    combined_context = " ".join(chunk_texts)
    context_numbers = _extract_numbers(combined_context)

    ticket_text = ""
    if ticket is not None:
        ticket_text = f"{getattr(ticket, 'title', '')} {getattr(ticket, 'description', '')}"
        ticket_id = getattr(ticket, "id", None)
        if ticket_id is not None:
            context_numbers.add(str(ticket_id))
    context_numbers |= _extract_numbers(ticket_text)

    # Check numeric/timeline claims in draft
    draft_numbers = _extract_numbers(draft)
    unverified_numbers = sorted(draft_numbers - context_numbers)

    # Check explicit source title references
    draft_lower = draft.lower()
    cited_sources = []
    for c in chunks:
        title = c.get("document_title", "")
        if title and title not in cited_sources and title.lower() in draft_lower:
            cited_sources.append(title)

    # Sentence-level semantic + lexical grounding
    sentences = _split_sentences(draft)
    if not sentences:
        sentences = [draft.strip()]

    chunk_vecs = np.asarray(embed_texts(chunk_texts), dtype=float)
    sent_vecs = np.asarray(embed_texts(sentences), dtype=float)
    sim_matrix = sent_vecs @ chunk_vecs.T

    chunk_token_sets = [_content_tokens(ct) for ct in chunk_texts]
    ticket_tokens = _content_tokens(ticket_text)

    supported = 0
    sentence_scores: list[float] = []

    for idx, sent in enumerate(sentences):
        max_sem_sim = float(np.max(sim_matrix[idx]))
        sent_tokens = _content_tokens(sent)
        max_lex_overlap = 0.0
        if sent_tokens:
            for c_toks in chunk_token_sets:
                overlap = len(sent_tokens & c_toks) / len(sent_tokens)
                max_lex_overlap = max(max_lex_overlap, overlap)

        # Acknowledging the customer's own ticket details is acceptable if no unverified numbers
        ticket_overlap = (
            len(sent_tokens & ticket_tokens) / len(sent_tokens)
            if sent_tokens and ticket_tokens
            else 0.0
        )

        combined_sent_score = max(max_sem_sim, max_lex_overlap, ticket_overlap * 0.8)
        sentence_scores.append(combined_sent_score)

        sent_nums = _extract_numbers(sent)
        has_bad_num = bool(sent_nums - context_numbers)
        if not has_bad_num and (max_sem_sim >= 0.32 or max_lex_overlap >= 0.25 or ticket_overlap >= 0.35):
            supported += 1

    avg_support_ratio = supported / len(sentences)
    avg_sim = float(np.mean(sentence_scores)) if sentence_scores else 0.0

    # Penalize unverified numeric/timeline promises heavily
    numeric_penalty = min(0.45, 0.20 * len(unverified_numbers))
    raw_score = (0.65 * avg_support_ratio) + (0.35 * min(1.0, avg_sim / 0.65)) - numeric_penalty
    grounding_score = round(max(0.0, min(1.0, raw_score)), 4)

    notes: list[str] = []
    if unverified_numbers:
        notes.append(
            f"Unverified numeric/timeline claims not found in retrieved policy: {', '.join(unverified_numbers)}"
        )
    if not cited_sources:
        notes.append("Draft does not name the source policy document explicitly.")
    if not notes:
        notes.append("All draft claims and timelines align with retrieved policy context.")

    if grounding_score >= 0.70 and not unverified_numbers:
        status = "grounded"
    elif grounding_score >= 0.45:
        status = "partial"
    else:
        status = "ungrounded"

    return {
        "grounding_score": grounding_score,
        "status": status,
        "supported_sentences": supported,
        "total_sentences": len(sentences),
        "cited_sources": cited_sources,
        "unverified_numbers": unverified_numbers,
        "notes": notes,
    }
