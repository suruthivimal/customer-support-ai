"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import {
  ArrowLeftIcon,
  BookOpenIcon,
  ClockIcon,
  SparklesIcon,
} from "@/components/Icons";
import { apiFetch, logout } from "@/lib/api";
import {
  CATEGORIES,
  DraftGroundingReport,
  formatDate,
  formatLabel,
  getPriorityStyle,
  getSentimentStyle,
  getStatusStyle,
  getTicketSlaBadge,
  KnowledgeChunkResult,
  Ticket,
  User,
} from "@/lib/types";

export default function TicketDetailsPage() {
  const router = useRouter();
  const params = useParams<{ ticketId: string }>();
  const ticketId = params.ticketId;

  const [user, setUser] = useState<User | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [nowMs, setNowMs] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Human review form
  const [reviewCategory, setReviewCategory] = useState("");
  const [reviewedIntent, setReviewedIntent] = useState("");
  const [reviewNotes, setReviewNotes] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [reviewSuccess, setReviewSuccess] = useState("");

  // Staff status quick-update
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // RAG policy context
  const [policyChunks, setPolicyChunks] = useState<KnowledgeChunkResult[]>([]);

  // AI Draft Response assistant
  const [draftText, setDraftText] = useState("");
  const [extraInstructions, setExtraInstructions] = useState("");
  const [draftNextStatus, setDraftNextStatus] = useState("in_progress");
  const [generatingDraft, setGeneratingDraft] = useState(false);
  const [decidingDraft, setDecidingDraft] = useState(false);
  const [draftError, setDraftError] = useState("");
  const [draftSuccess, setDraftSuccess] = useState("");
  const [draftGrounding, setDraftGrounding] =
    useState<DraftGroundingReport | null>(null);

  const isStaff = user?.role === "admin" || user?.role === "agent";

  const loadTicket = useCallback(async () => {
    try {
      const userResponse = await apiFetch("/api/v1/auth/me");

      if (userResponse.status === 401 || userResponse.status === 403) {
        await logout();
        router.replace("/");
        return;
      }

      if (!userResponse.ok) {
        throw new Error("Unable to verify the logged-in user.");
      }

      const userData: User = await userResponse.json();
      setUser(userData);

      const response = await apiFetch(`/api/v1/tickets/${ticketId}`);

      if (response.status === 401 || response.status === 403) {
        await logout();
        router.replace("/");
        return;
      }

      if (!response.ok) {
        if (response.status === 404) {
          throw new Error("Ticket not found.");
        }
        throw new Error("Unable to load ticket details.");
      }

      const data: Ticket = await response.json();
      setNowMs(Date.now());
      setTicket(data);
      setReviewCategory(data.category || "");
      setDraftText(data.ai_draft_response || "");
      setError("");

      if (userData.role === "admin" || userData.role === "agent") {
        const ctxRes = await apiFetch(
          `/api/v1/tickets/${ticketId}/context?top_k=3`
        );
        if (ctxRes.ok) {
          const ctxData = await ctxRes.json();
          setPolicyChunks(ctxData.results ?? []);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }, [ticketId, router]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadTicket();
    }, 0);

    return () => clearTimeout(timer);
  }, [loadTicket]);

  async function handleStatusChange(newStatus: string) {
    if (!ticket) return;

    setUpdatingStatus(true);
    try {
      const response = await apiFetch(`/api/v1/tickets/${ticket.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: newStatus }),
      });

      if (response.ok) {
        const updated: Ticket = await response.json();
        setNowMs(Date.now());
        setTicket(updated);
      }
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function submitReview(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!reviewCategory.trim()) {
      setReviewError("Please select a corrected category.");
      return;
    }

    try {
      setReviewing(true);
      setReviewError("");
      setReviewSuccess("");

      const response = await apiFetch(`/api/v1/tickets/${ticketId}/review`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          category: reviewCategory,
          reviewed_intent: reviewedIntent.trim() || null,
          review_notes: reviewNotes.trim() || null,
        }),
      });

      if (response.status === 401 || response.status === 403) {
        await logout();
        router.replace("/");
        return;
      }

      if (response.status === 409) {
        throw new Error("This ticket has already been reviewed.");
      }

      const responseData = await response.json();

      if (!response.ok) {
        throw new Error(
          responseData.detail || "Unable to submit the review."
        );
      }

      setTicket(responseData);
      setReviewSuccess("Human review submitted successfully.");
      setReviewedIntent("");
      setReviewNotes("");
    } catch (err) {
      setReviewError(
        err instanceof Error
          ? err.message
          : "Something went wrong while submitting the review."
      );
    } finally {
      setReviewing(false);
    }
  }

  async function handleGenerateDraft() {
    if (!ticket) return;

    setGeneratingDraft(true);
    setDraftError("");
    setDraftSuccess("");

    try {
      const response = await apiFetch(
        `/api/v1/tickets/${ticket.id}/draft-response`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            top_k: 3,
            extra_instructions: extraInstructions.trim() || null,
          }),
        }
      );

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Unable to generate AI draft.");
      }

      setNowMs(Date.now());
      setTicket(data.ticket);
      setDraftText(data.ticket.ai_draft_response || "");
      if (Array.isArray(data.sources)) {
        setPolicyChunks(data.sources);
      }
      setDraftGrounding(data.grounding ?? null);
      setDraftSuccess("Policy-grounded draft generated.");
    } catch (err) {
      setDraftError(
        err instanceof Error ? err.message : "Failed to generate draft."
      );
    } finally {
      setGeneratingDraft(false);
    }
  }

  async function handleDraftDecision(action: "approve" | "reject") {
    if (!ticket) return;

    setDecidingDraft(true);
    setDraftError("");
    setDraftSuccess("");

    try {
      const original = (ticket.ai_draft_response || "").trim();
      const current = draftText.trim();

      let payload: {
        action: "approve" | "edit" | "reject";
        edited_response?: string;
        new_status?: string;
      };

      if (action === "reject") {
        payload = { action: "reject" };
      } else if (current && current !== original) {
        payload = {
          action: "edit",
          edited_response: current,
          ...(draftNextStatus ? { new_status: draftNextStatus } : {}),
        };
      } else {
        payload = {
          action: "approve",
          ...(draftNextStatus ? { new_status: draftNextStatus } : {}),
        };
      }

      const response = await apiFetch(
        `/api/v1/tickets/${ticket.id}/draft-response/decision`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }
      );

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Unable to record draft decision.");
      }

      setNowMs(Date.now());
      setTicket(data);
      setDraftSuccess(
        action === "reject"
          ? "Draft marked as rejected."
          : payload.action === "edit"
            ? "Edited response approved and saved."
            : "AI draft approved and saved."
      );
    } catch (err) {
      setDraftError(
        err instanceof Error ? err.message : "Failed to submit decision."
      );
    } finally {
      setDecidingDraft(false);
    }
  }

  function getDeadlineBadge(
    dueValue: string | null,
    completedValue: string | null,
    ticketStatus: string
  ) {
    if (!dueValue) {
      return {
        label: "Not set",
        style: "bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-500/20",
      };
    }
    const dueMs = new Date(dueValue).getTime();
    if (completedValue) {
      const doneMs = new Date(completedValue).getTime();
      return doneMs <= dueMs
        ? {
            label: "Met",
            style:
              "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20",
          }
        : {
            label: "Breached",
            style: "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20",
          };
    }
    if (ticketStatus === "resolved" || ticketStatus === "closed") {
      return {
        label: "Completed",
        style:
          "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20",
      };
    }
    return nowMs > dueMs
      ? {
          label: "Breached",
          style: "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20",
        }
      : {
          label: "On Track",
          style:
            "bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20",
        };
  }

  if (loading) {
    return (
      <AppShell title="Ticket Details" subtitle="Loading ticket record...">
        <div className="space-y-4">
          <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        </div>
      </AppShell>
    );
  }

  if (error || !ticket) {
    return (
      <AppShell title="Ticket Details" user={user}>
        <div className="mx-auto max-w-2xl rounded-2xl border border-rose-200 bg-white p-8 shadow-xs">
          <h2 className="text-lg font-bold text-rose-600">
            Unable to display ticket
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            {error || "Ticket not found."}
          </p>
          <button
            onClick={() => router.push("/tickets")}
            className="mt-5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Back to Tickets
          </button>
        </div>
      </AppShell>
    );
  }

  const overallSla = getTicketSlaBadge(ticket, nowMs);
  const marginPct =
    ticket.prediction_margin !== null
      ? Math.min(100, Math.max(0, Math.round((ticket.prediction_margin / 1.5) * 100)))
      : 0;

  return (
    <AppShell
      title={`Ticket #${ticket.id}: ${ticket.title}`}
      subtitle={`Created ${formatDate(ticket.created_at)} · Customer #${ticket.customer_id}`}
      user={user}
    >
      {/* Top breadcrumb + quick actions */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <button
          onClick={() => router.push("/tickets")}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-indigo-600"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" />
          Back to Ticket Queue
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          {isStaff ? (
            <select
              value={ticket.status}
              disabled={updatingStatus}
              onChange={(e) => handleStatusChange(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500 disabled:opacity-60"
            >
              <option value="open">Status: Open</option>
              <option value="in_progress">Status: In Progress</option>
              <option value="resolved">Status: Resolved</option>
              <option value="closed">Status: Closed</option>
            </select>
          ) : (
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${getStatusStyle(ticket.status)}`}
            >
              {formatLabel(ticket.status)}
            </span>
          )}

          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${getPriorityStyle(ticket.priority)}`}
          >
            {formatLabel(ticket.priority)} priority
          </span>

          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${overallSla.style}`}
          >
            SLA: {overallSla.label}
          </span>
        </div>
      </div>

      {/* Ticket Information */}
      <section className="mb-6 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
        <h2 className="mb-4 text-base font-semibold text-slate-900">
          Ticket Information
        </h2>

        <div className="grid grid-cols-2 gap-5 md:grid-cols-4">
          <div>
            <p className="text-xs font-medium text-slate-500">Customer ID</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              #{ticket.customer_id}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">
              Active Category
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {ticket.category || "Not classified"}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Created At</p>
            <p className="mt-1 text-sm font-medium text-slate-800">
              {formatDate(ticket.created_at)}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Last Updated</p>
            <p className="mt-1 text-sm font-medium text-slate-800">
              {formatDate(ticket.updated_at)}
            </p>
          </div>
        </div>

        <div className="mt-5 border-t border-slate-100 pt-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Customer Message
          </p>
          <p className="whitespace-pre-wrap text-sm leading-7 text-slate-800">
            {ticket.description}
          </p>
        </div>
      </section>

      {/* ML Classification */}
      <section className="mb-6 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SparklesIcon className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">
              ML Classification &amp; Signals
            </h2>
          </div>

          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              ticket.needs_review
                ? "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20"
                : "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20"
            }`}
          >
            {ticket.needs_review
              ? "Flagged for human review"
              : "High-confidence prediction"}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
            <p className="text-xs font-medium text-slate-500">
              Predicted Category
            </p>
            <p className="mt-2 text-lg font-bold text-indigo-700">
              {ticket.predicted_category || "Not available"}
            </p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
            <p className="text-xs font-medium text-slate-500">
              Predicted Intent
            </p>
            <p className="mt-2 break-words text-base font-semibold capitalize text-slate-900">
              {formatLabel(ticket.predicted_intent)}
            </p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
            <p className="text-xs font-medium text-slate-500">
              Customer Sentiment
            </p>
            <p className="mt-2">
              <span
                className={`inline-block rounded-full px-3 py-1 text-xs font-semibold capitalize ${getSentimentStyle(ticket.sentiment)}`}
              >
                {ticket.sentiment || "Not available"}
              </span>
            </p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">
                Decision Margin
              </p>
              <span className="text-[11px] font-medium text-slate-400">
                Min 0.75
              </span>
            </div>
            <p className="mt-2 font-mono text-lg font-bold text-slate-900">
              {ticket.prediction_margin !== null
                ? ticket.prediction_margin.toFixed(4)
                : "Not available"}
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full rounded-full ${
                  (ticket.prediction_margin ?? 0) >= 0.75
                    ? "bg-emerald-500"
                    : "bg-amber-500"
                }`}
                style={{ width: `${marginPct}%` }}
              />
            </div>
          </div>
        </div>

        <p className="mt-4 text-xs text-slate-500">
          The decision margin measures the gap between the LinearSVC
          model&apos;s top two class scores (tickets below 0.75 are queued for
          review).
        </p>
      </section>

      {/* SLA Tracking */}
      <section className="mb-6 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <ClockIcon className="h-4 w-4 text-indigo-600" />
          <h2 className="text-base font-semibold text-slate-900">
            SLA Tracking
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-800">
                First Response SLA
              </p>
              {(() => {
                const badge = getDeadlineBadge(
                  ticket.first_response_due_at,
                  ticket.first_responded_at,
                  ticket.status
                );
                return (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.style}`}
                  >
                    {badge.label}
                  </span>
                );
              })()}
            </div>
            <p className="mt-3 text-xs text-slate-600">
              <span className="font-medium text-slate-500">Due:</span>{" "}
              {formatDate(ticket.first_response_due_at)}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              <span className="font-medium text-slate-500">Responded:</span>{" "}
              {formatDate(ticket.first_responded_at)}
            </p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-800">
                Resolution SLA
              </p>
              {(() => {
                const badge = getDeadlineBadge(
                  ticket.resolution_due_at,
                  ticket.resolved_at,
                  ticket.status
                );
                return (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.style}`}
                  >
                    {badge.label}
                  </span>
                );
              })()}
            </div>
            <p className="mt-3 text-xs text-slate-600">
              <span className="font-medium text-slate-500">Due:</span>{" "}
              {formatDate(ticket.resolution_due_at)}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              <span className="font-medium text-slate-500">Resolved:</span>{" "}
              {formatDate(ticket.resolved_at)}
            </p>
          </div>
        </div>
      </section>

      {/* Relevant Policy Context (RAG) - Staff only */}
      {isStaff && (
        <section className="mb-6 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpenIcon className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Relevant Policy Context (RAG)
              </h2>
            </div>
            <button
              onClick={() => router.push("/knowledge-base")}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Manage Knowledge Base
            </button>
          </div>

          {policyChunks.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
              No matching policy excerpts found yet. Upload company policies in
              the Knowledge Base to surface grounded guidance here.
            </p>
          ) : (
            <div className="space-y-3">
              {policyChunks.map((chunk) => (
                <div
                  key={chunk.chunk_id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                >
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-indigo-700">
                      {chunk.document_title}
                      {chunk.category ? ` · ${chunk.category}` : ""}
                    </span>
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-700">
                      Match: {(chunk.score * 100).toFixed(1)}%
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                    {chunk.content}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* AI Draft Response Assistant - Staff only */}
      {isStaff && (
        <section className="mb-6 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <SparklesIcon className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">
                AI Draft Response Assistant
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {ticket.ai_draft_model && (
                <span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-[11px] text-slate-600">
                  {ticket.ai_draft_model}
                </span>
              )}
              {ticket.ai_draft_status && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                    ticket.ai_draft_status === "approved" ||
                    ticket.ai_draft_status === "edited"
                      ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20"
                      : ticket.ai_draft_status === "rejected"
                        ? "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20"
                        : "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20"
                  }`}
                >
                  {ticket.ai_draft_status}
                </span>
              )}
            </div>
          </div>

          <div className="mb-4 flex flex-wrap gap-3">
            <input
              type="text"
              value={extraInstructions}
              onChange={(e) => setExtraInstructions(e.target.value)}
              placeholder="Optional agent instructions (e.g., offer free replacement, keep concise)..."
              maxLength={500}
              className="flex-1 min-w-60 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500"
            />
            <button
              type="button"
              onClick={() => void handleGenerateDraft()}
              disabled={generatingDraft}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
            >
              <SparklesIcon className="h-3.5 w-3.5" />
              {generatingDraft
                ? "Generating Draft..."
                : ticket.ai_draft_response
                  ? "Regenerate Draft"
                  : "Generate AI Draft"}
            </button>
          </div>

          {(draftText || ticket.ai_draft_response) && (
            <div className="space-y-4">
              {draftGrounding && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-700">
                        Faithfulness Check:
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold capitalize ${
                          draftGrounding.status === "grounded"
                            ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20"
                            : draftGrounding.status === "partial"
                              ? "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20"
                              : "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20"
                        }`}
                      >
                        {draftGrounding.status} (
                        {Math.round(draftGrounding.grounding_score * 100)}%)
                      </span>
                    </div>
                    <span className="text-slate-500">
                      {draftGrounding.supported_sentences}/
                      {draftGrounding.total_sentences} sentences grounded
                    </span>
                  </div>

                  {draftGrounding.unverified_numbers.length > 0 && (
                    <p className="mt-2 font-medium text-rose-700">
                      Warning — unverified numbers/timelines:{" "}
                      {draftGrounding.unverified_numbers.join(", ")}
                    </p>
                  )}

                  {draftGrounding.notes.length > 0 && (
                    <p className="mt-1 text-slate-500">
                      {draftGrounding.notes.join(" ")}
                    </p>
                  )}
                </div>
              )}

              <textarea
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                rows={8}
                placeholder="Generated reply will appear here..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-4 text-sm leading-relaxed text-slate-800 outline-none focus:border-indigo-500 focus:bg-white focus:ring-3 focus:ring-indigo-100"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-medium text-slate-600">
                    Update status on send:
                  </label>
                  <select
                    value={draftNextStatus}
                    onChange={(e) => setDraftNextStatus(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                  >
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="">Keep Current Status</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={decidingDraft}
                    onClick={() => void handleDraftDecision("reject")}
                    className="rounded-xl border border-rose-200 px-4 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-60"
                  >
                    Reject Draft
                  </button>
                  <button
                    type="button"
                    disabled={decidingDraft || !draftText.trim()}
                    onClick={() => void handleDraftDecision("approve")}
                    className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {decidingDraft
                      ? "Saving..."
                      : draftText.trim() !==
                          (ticket.ai_draft_response || "").trim()
                        ? "Save Edited & Approve"
                        : "Approve & Send"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {draftError && (
            <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
              {draftError}
            </p>
          )}
          {draftSuccess && (
            <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700">
              {draftSuccess}
            </p>
          )}
        </section>
      )}

      {/* Final Published Agent Response */}
      {ticket.final_response && (
        <section className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-6 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              Support Response
            </h2>
            <span className="text-xs font-medium text-emerald-700">
              Responded {formatDate(ticket.responded_at)}
            </span>
          </div>
          <p className="whitespace-pre-wrap text-sm leading-7 text-slate-800">
            {ticket.final_response}
          </p>
        </section>
      )}

      {/* Human Review */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">
            Human Review
          </h2>

          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              ticket.is_reviewed
                ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20"
                : "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20"
            }`}
          >
            {ticket.is_reviewed ? "Review completed" : "Awaiting review"}
          </span>
        </div>

        {ticket.is_reviewed ? (
          <>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Verified Category
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  {ticket.category || "Not available"}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Reviewed Intent
                </p>
                <p className="mt-1 text-sm font-semibold capitalize text-slate-900">
                  {formatLabel(ticket.reviewed_intent)}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Reviewed By
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  User #{ticket.reviewed_by_user_id ?? "N/A"}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Review Date
                </p>
                <p className="mt-1 text-sm font-medium text-slate-800">
                  {formatDate(ticket.reviewed_at)}
                </p>
              </div>
            </div>

            <div className="mt-5 border-t border-slate-100 pt-5">
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Review Notes
              </p>
              <p className="whitespace-pre-wrap text-sm text-slate-800">
                {ticket.review_notes || "No review notes provided."}
              </p>
            </div>
          </>
        ) : isStaff ? (
          <form onSubmit={submitReview} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label
                  htmlFor="reviewCategory"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Verified Category
                </label>
                <select
                  id="reviewCategory"
                  value={reviewCategory}
                  onChange={(e) => setReviewCategory(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-100"
                >
                  <option value="">Select verified category</option>
                  {CATEGORIES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="reviewedIntent"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Reviewed Intent{" "}
                  <span className="text-xs font-normal text-slate-400">
                    (Optional)
                  </span>
                </label>
                <input
                  id="reviewedIntent"
                  type="text"
                  value={reviewedIntent}
                  onChange={(e) => setReviewedIntent(e.target.value)}
                  placeholder="e.g., get_refund"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-100"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="reviewNotes"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Review Notes{" "}
                <span className="text-xs font-normal text-slate-400">
                  (Optional)
                </span>
              </label>
              <textarea
                id="reviewNotes"
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="Explain why the classification was confirmed or corrected..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-100"
              />
            </div>

            {reviewError && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {reviewError}
              </p>
            )}

            {reviewSuccess && (
              <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                {reviewSuccess}
              </p>
            )}

            <button
              type="submit"
              disabled={reviewing}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {reviewing ? "Submitting Review..." : "Submit Review"}
            </button>
          </form>
        ) : (
          <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
            This ticket is queued for verification by a support agent or
            administrator.
          </p>
        )}
      </section>
    </AppShell>
  );
}
