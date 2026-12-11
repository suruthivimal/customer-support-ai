import os
import re

import httpx


SYSTEM_PROMPT = (
    "You are an experienced, empathetic e-commerce customer support specialist. "
    "Write a clear, helpful, customer-ready reply strictly grounded in the provided "
    "company policy excerpts. Do not invent policy rules, deadlines, phone numbers, "
    "URLs, or promises that are not supported by the context (never use placeholder "
    "numbers like 800-555-1234). Mention the relevant policy document name when "
    "stating rules, use '-' bullet points instead of numbered lists, and keep the "
    "tone respectful and concise."
)


def build_reply_prompt(
    ticket,
    chunks: list[dict],
    extra_instructions: str | None = None,
) -> str:
    """Build the grounded user prompt combining ticket metadata and RAG policy chunks."""
    context_block = (
        "\n\n".join(
            f"[{i}] Source: {c['document_title']} (Category: {c.get('category') or 'General'})\n{c['content']}"
            for i, c in enumerate(chunks, start=1)
        )
        if chunks
        else "No matching policy excerpts were found in the knowledge base."
    )

    instructions_block = (
        f"\nAgent instructions: {extra_instructions.strip()}"
        if extra_instructions and extra_instructions.strip()
        else ""
    )

    return (
        f"Customer Ticket #{getattr(ticket, 'id', '')}\n"
        f"Title: {ticket.title}\n"
        f"Description: {ticket.description}\n"
        f"Category: {ticket.category or 'Uncategorized'} | "
        f"Intent: {ticket.predicted_intent or 'Unknown'} | "
        f"Sentiment: {ticket.sentiment or 'neutral'} | "
        f"Priority: {getattr(ticket.priority, 'value', ticket.priority)}\n"
        f"{instructions_block}\n\n"
        f"Relevant Company Policy Excerpts:\n{context_block}\n\n"
        "Draft a polite, actionable response to the customer:"
    )


def _clean_markdown_snippet(text: str) -> str:
    """Strip markdown headings while keeping bullet points readable."""
    lines = []
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("#"):
            stripped = stripped.lstrip("#").strip()
            if stripped:
                lines.append(f"**{stripped}:**")
        else:
            lines.append(stripped)
    return "\n".join(lines)


def _build_template_reply(
    ticket,
    chunks: list[dict],
    extra_instructions: str | None = None,
) -> str:
    """
    Generate a clean, policy-grounded draft reply without requiring an external LLM key.
    """
    sentiment = (getattr(ticket, "sentiment", None) or "neutral").lower()
    category = (getattr(ticket, "category", None) or "support").lower()
    intent_label = (getattr(ticket, "predicted_intent", None) or "").replace("_", " ")

    if sentiment == "negative":
        opening = (
            "Thank you for reaching out, and we sincerely apologize for the "
            "frustration and inconvenience this has caused."
        )
    elif sentiment == "positive":
        opening = "Thank you for contacting us! We appreciate your kind message."
    else:
        opening = "Thank you for reaching out to Customer Support."

    topic = intent_label if intent_label else f"{category} inquiry"
    ack = f"We have received your request regarding your {topic} (Ticket #{getattr(ticket, 'id', '')})."

    if chunks:
        policy_points: list[str] = []
        seen_titles: list[str] = []
        for chunk in chunks[:2]:
            doc_title = chunk["document_title"]
            if doc_title not in seen_titles:
                seen_titles.append(doc_title)
            snippet = _clean_markdown_snippet(chunk["content"])
            snippet = re.sub(r"\n{2,}", "\n", snippet).strip()
            policy_points.append(f"From {doc_title}:\n{snippet}")

        guidance = (
            "Here is the relevant guidance from our policy:\n\n"
            + "\n\n".join(policy_points)
        )
    else:
        guidance = (
            "Our support team is reviewing the details of your request and will "
            "follow up with the next steps shortly."
        )

    extra_note = (
        f"\n\nAdditional Note: {extra_instructions.strip()}"
        if extra_instructions and extra_instructions.strip()
        else ""
    )

    closing = (
        "Please reply to this ticket if you have any additional details (such as "
        "your order number or screenshots) so we can assist you as quickly as possible.\n\n"
        "Best regards,\nCustomer Support Team"
    )

    return f"Hello,\n\n{opening} {ack}\n\n{guidance}{extra_note}\n\n{closing}"


def _call_openai_compatible(
    *,
    base_url: str,
    api_key: str | None,
    model: str,
    prompt: str,
) -> str:
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.3,
    }

    with httpx.Client(timeout=20.0) as client:
        response = client.post(
            f"{base_url.rstrip('/')}/chat/completions",
            headers=headers,
            json=payload,
        )
        response.raise_for_status()
        data = response.json()
        content = (data["choices"][0]["message"].get("content") or "").strip()
        # Strip reasoning blocks if a reasoning-capable model emits them
        content = re.sub(r"<think>.*?</think>", "", content, flags=re.DOTALL).strip()
        if not content:
            raise ValueError("LLM returned an empty response.")
        return content


def _call_gemini(*, api_key: str, model: str, prompt: str) -> str:
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model}:generateContent?key={api_key}"
    )
    payload = {
        "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.3},
    }
    with httpx.Client(timeout=20.0) as client:
        response = client.post(url, json=payload)
        response.raise_for_status()
        data = response.json()
        return data["candidates"][0]["content"]["parts"][0]["text"].strip()


def generate_ticket_reply(
    ticket,
    chunks: list[dict],
    extra_instructions: str | None = None,
) -> dict:
    """
    Generate a policy-grounded draft reply using the configured LLM provider,
    falling back to a deterministic policy-grounded template when no LLM key
    is configured or reachable.
    """
    provider = os.getenv("LLM_PROVIDER", "auto").strip().lower()
    model_override = os.getenv("LLM_MODEL", "").strip()
    prompt = build_reply_prompt(ticket, chunks, extra_instructions)

    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    ollama_url = os.getenv("OLLAMA_BASE_URL", "").strip()

    if provider != "template":
        try:
            if provider == "gemini" or (provider == "auto" and gemini_key):
                if gemini_key:
                    model = model_override or "gemini-2.5-flash"
                    text = _call_gemini(api_key=gemini_key, model=model, prompt=prompt)
                    return {"draft": text, "model": f"gemini:{model}"}

            if provider == "openai" or (provider == "auto" and openai_key):
                if openai_key:
                    model = model_override or "gpt-4o-mini"
                    text = _call_openai_compatible(
                        base_url="https://api.openai.com/v1",
                        api_key=openai_key,
                        model=model,
                        prompt=prompt,
                    )
                    return {"draft": text, "model": f"openai:{model}"}

            if provider == "groq" or (provider == "auto" and groq_key):
                if groq_key:
                    model = model_override or "openai/gpt-oss-20b"
                    text = _call_openai_compatible(
                        base_url="https://api.groq.com/openai/v1",
                        api_key=groq_key,
                        model=model,
                        prompt=prompt,
                    )
                    return {"draft": text, "model": f"groq:{model}"}

            if provider == "ollama" or (provider == "auto" and ollama_url):
                base = (ollama_url or "http://localhost:11434").rstrip("/") + "/v1"
                model = model_override or "llama3.2"
                text = _call_openai_compatible(
                    base_url=base,
                    api_key=None,
                    model=model,
                    prompt=prompt,
                )
                return {"draft": text, "model": f"ollama:{model}"}
        except (httpx.HTTPError, KeyError, IndexError, ValueError):
            draft = _build_template_reply(ticket, chunks, extra_instructions)
            return {
                "draft": draft,
                "model": "policy-grounded-template (llm-fallback)",
            }

    draft = _build_template_reply(ticket, chunks, extra_instructions)
    return {"draft": draft, "model": "policy-grounded-template"}
