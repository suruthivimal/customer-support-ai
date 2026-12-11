export interface User {
  id: number;
  full_name: string;
  email: string;
  role: "admin" | "agent" | "customer" | string;
  is_active: boolean;
  customer_id: number | null;
  created_at?: string;
}

export interface Customer {
  id: number;
  full_name: string;
  email: string;
  created_at?: string;
}

export interface Ticket {
  id: number;
  title: string;
  description: string;
  customer_id: number;
  category: string | null;
  predicted_category: string | null;
  predicted_intent: string | null;
  prediction_margin: number | null;
  sentiment: string | null;
  reviewed_intent: string | null;
  is_reviewed: boolean;
  reviewed_by_user_id: number | null;
  reviewed_at: string | null;
  review_notes: string | null;
  needs_review: boolean;
  status: string;
  priority: string;
  first_response_due_at: string | null;
  first_responded_at: string | null;
  resolution_due_at: string | null;
  resolved_at: string | null;
  ai_draft_response?: string | null;
  ai_draft_status?: string | null;
  ai_draft_model?: string | null;
  ai_draft_generated_at?: string | null;
  final_response?: string | null;
  responded_by_user_id?: number | null;
  responded_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Analytics {
  total_tickets: number;
  needs_review_count: number;
  status_counts: Record<string, number>;
  priority_counts: Record<string, number>;
  category_counts: Record<string, number>;
  sentiment_counts: Record<string, number>;
  sla_counts?: Record<string, number>;
}

export interface KnowledgeDocument {
  id: number;
  title: string;
  filename: string;
  content_type: string;
  category: string | null;
  embedding_model: string;
  embedding_dim: number;
  chunk_count: number;
  uploaded_by_user_id: number | null;
  created_at: string;
}

export interface KnowledgeChunkResult {
  chunk_id: number;
  document_id: number;
  document_title: string;
  category: string | null;
  chunk_index: number;
  content: string;
  score: number;
}

export interface KnowledgeSearchResponse {
  query: string;
  results: KnowledgeChunkResult[];
}

export interface DraftGroundingReport {
  grounding_score: number;
  status: "grounded" | "partial" | "ungrounded";
  supported_sentences: number;
  total_sentences: number;
  cited_sources: string[];
  unverified_numbers: string[];
  notes: string[];
}

export const CATEGORIES = [
  "ACCOUNT",
  "CANCEL",
  "CONTACT",
  "DELIVERY",
  "FEEDBACK",
  "INVOICE",
  "ORDER",
  "PAYMENT",
  "REFUND",
  "SHIPPING",
  "SUBSCRIPTION",
] as const;

export function formatLabel(value: string | null | undefined): string {
  if (!value) return "Not available";
  return value.replaceAll("_", " ");
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function getStatusStyle(status: string): string {
  switch (status) {
    case "resolved":
      return "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20";
    case "closed":
      return "bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-500/20";
    case "in_progress":
      return "bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20";
    default:
      return "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20";
  }
}

export function getPriorityStyle(priority: string): string {
  switch (priority) {
    case "urgent":
      return "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20";
    case "high":
      return "bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-600/20";
    case "medium":
      return "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20";
    default:
      return "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20";
  }
}

export function getSentimentStyle(sentiment: string | null | undefined): string {
  switch (sentiment) {
    case "positive":
      return "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20";
    case "negative":
      return "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20";
    case "neutral":
      return "bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-500/20";
    default:
      return "bg-slate-50 text-slate-500 ring-1 ring-inset ring-slate-400/20";
  }
}

export function getTicketSlaBadge(ticket: Ticket, nowMs: number) {
  if (!ticket.first_response_due_at && !ticket.resolution_due_at) {
    return {
      label: "Untracked",
      style: "bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-500/20",
    };
  }

  const frDue = ticket.first_response_due_at
    ? new Date(ticket.first_response_due_at).getTime()
    : null;
  const frAt = ticket.first_responded_at
    ? new Date(ticket.first_responded_at).getTime()
    : null;
  const resDue = ticket.resolution_due_at
    ? new Date(ticket.resolution_due_at).getTime()
    : null;
  const resAt = ticket.resolved_at
    ? new Date(ticket.resolved_at).getTime()
    : null;

  const isDone = ticket.status === "resolved" || ticket.status === "closed";

  const frBreached =
    frDue !== null && (frAt !== null ? frAt > frDue : !isDone && nowMs > frDue);
  const resBreached =
    resDue !== null &&
    (resAt !== null ? resAt > resDue : !isDone && nowMs > resDue);

  if (frBreached || resBreached) {
    return {
      label: "Breached",
      style: "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20",
    };
  }
  if (isDone || resAt !== null) {
    return {
      label: "Met",
      style: "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20",
    };
  }
  return {
    label: "On Track",
    style: "bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20",
  };
}
