import io
import re
from pathlib import Path

TEXT_EXTENSIONS = {".txt", ".md", ".markdown", ".csv"}
PDF_EXTENSIONS = {".pdf"}


def clean_text(text: str) -> str:
    """Normalize line endings and collapse excessive whitespace."""
    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
    normalized = re.sub(r"[ \t]+", " ", normalized)
    normalized = re.sub(r"\n{3,}", "\n\n", normalized)
    return normalized.strip()


def extract_text(
    raw_bytes: bytes,
    filename: str,
    content_type: str | None = None,
) -> str:
    """
    Extract plain text from uploaded UTF-8 text/markdown or PDF bytes.
    """
    if not raw_bytes:
        raise ValueError("Uploaded file is empty.")

    ext = Path(filename or "").suffix.lower()

    if ext in PDF_EXTENSIONS or content_type == "application/pdf":
        try:
            from pypdf import PdfReader
        except ImportError as exc:
            raise ValueError(
                "PDF support requires 'pypdf'. Upload .txt/.md files or install pypdf."
            ) from exc

        reader = PdfReader(io.BytesIO(raw_bytes))
        pages = [page.extract_text() or "" for page in reader.pages]
        extracted = clean_text("\n\n".join(pages))
        if not extracted:
            raise ValueError("No extractable text found in the PDF file.")
        return extracted

    if ext in TEXT_EXTENSIONS or (content_type and content_type.startswith("text/")):
        try:
            decoded = raw_bytes.decode("utf-8")
        except UnicodeDecodeError:
            decoded = raw_bytes.decode("latin-1")

        cleaned = clean_text(decoded)
        if not cleaned:
            raise ValueError("Document contains no readable text.")
        return cleaned

    raise ValueError(
        f"Unsupported file type '{ext or content_type}'. Supported formats: .txt, .md, .pdf"
    )


def chunk_text(
    text: str,
    chunk_size: int = 500,
    overlap: int = 80,
) -> list[str]:
    """
    Split text into overlapping chunks while respecting word boundaries.
    """
    if chunk_size <= 0:
        raise ValueError("chunk_size must be positive.")
    if overlap < 0 or overlap >= chunk_size:
        raise ValueError("overlap must be >= 0 and < chunk_size.")

    cleaned = clean_text(text)
    if not cleaned:
        return []

    if len(cleaned) <= chunk_size:
        return [cleaned]

    chunks: list[str] = []
    start = 0
    length = len(cleaned)

    while start < length:
        end = min(length, start + chunk_size)

        if end < length:
            # Prefer breaking at a paragraph, sentence, or whitespace boundary
            para_break = cleaned.rfind("\n\n", start + chunk_size // 2, end)
            sent_break = cleaned.rfind(". ", start + chunk_size // 2, end)
            space_break = cleaned.rfind(" ", start + chunk_size // 2, end)

            if para_break != -1:
                end = para_break + 2
            elif sent_break != -1:
                end = sent_break + 2
            elif space_break != -1:
                end = space_break + 1

        chunk = cleaned[start:end].strip()
        if chunk:
            chunks.append(chunk)

        if end >= length:
            break

        next_start = max(end - overlap, start + 1)
        if next_start < end:
            # Snap overlap start forward to whitespace so chunks do not start mid-word
            ws = cleaned.find(" ", next_start, end)
            if ws != -1 and ws + 1 < end:
                next_start = ws + 1
        start = next_start

    return chunks
