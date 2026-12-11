"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { CheckCircleIcon, ClipboardCheckIcon } from "@/components/Icons";
import { PaginationBar } from "@/components/PaginationBar";
import { apiFetch, logout } from "@/lib/api";
import {
  CATEGORIES,
  formatDate,
  formatLabel,
  getPriorityStyle,
  getSentimentStyle,
  getStatusStyle,
  getTicketSlaBadge,
  Ticket,
  User,
} from "@/lib/types";

export default function ReviewQueuePage() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [nowMs, setNowMs] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Pagination
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [hasNext, setHasNext] = useState(false);

  // Quick inline review panel
  const [activeTicket, setActiveTicket] = useState<Ticket | null>(null);
  const [reviewCategory, setReviewCategory] = useState("");
  const [reviewedIntent, setReviewedIntent] = useState("");
  const [reviewNotes, setReviewNotes] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [reviewSuccess, setReviewSuccess] = useState("");

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      let currentUser = user;
      if (!currentUser) {
        const userRes = await apiFetch("/api/v1/auth/me");

        if (userRes.status === 401 || userRes.status === 403) {
          await logout();
          router.replace("/");
          return;
        }
        if (!userRes.ok) {
          throw new Error("Unable to verify user.");
        }
        currentUser = await userRes.json();
        setUser(currentUser);
      }

      if (currentUser && currentUser.role !== "admin" && currentUser.role !== "agent") {
        setError("Only staff (admin or agent) can access the Review Queue.");
        setLoading(false);
        return;
      }

      const params = new URLSearchParams({
        skip: String(page * pageSize),
        limit: String(pageSize + 1),
      });

      const queueRes = await apiFetch(
        `/api/v1/tickets/review-queue?${params.toString()}`
      );

      if (queueRes.status === 401 || queueRes.status === 403) {
        setError("Only staff (admin or agent) can access the Review Queue.");
        setLoading(false);
        return;
      }
      if (!queueRes.ok) {
        throw new Error("Unable to load the review queue.");
      }

      const rows: Ticket[] = await queueRes.json();
      setNowMs(Date.now());
      setHasNext(rows.length > pageSize);
      setTickets(rows.slice(0, pageSize));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load review queue."
      );
    } finally {
      setLoading(false);
    }
  }, [router, user, page, pageSize]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadQueue();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadQueue]);

  function openQuickReview(ticket: Ticket) {
    setActiveTicket(ticket);
    setReviewCategory(ticket.category || CATEGORIES[0]);
    setReviewedIntent(ticket.predicted_intent || "");
    setReviewNotes("");
    setReviewError("");
  }

  async function handleSubmitReview(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!activeTicket) return;

    setSubmittingReview(true);
    setReviewError("");
    setReviewSuccess("");

    try {
      const response = await apiFetch(`/api/v1/tickets/${activeTicket.id}/review`, {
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

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.detail || "Unable to submit review.");
      }

      setReviewSuccess(
        `Ticket #${activeTicket.id} marked as reviewed (${data.category}).`
      );
      setActiveTicket(null);
      await loadQueue();
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : "Unable to submit review."
      );
    } finally {
      setSubmittingReview(false);
    }
  }

  const isStaff = user?.role === "admin" || user?.role === "agent";

  return (
    <AppShell
      title="Human Review Queue"
      subtitle="Low-confidence AI predictions ordered by highest priority and oldest first."
      user={user}
    >
      {user && !isStaff ? (
        <div className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs">
          <p className="text-sm font-medium text-rose-600">
            {error || "Only staff (admin or agent) can access the Review Queue."}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Status / Info bar */}
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white px-6 py-4 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <ClipboardCheckIcon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Prioritized Triage Queue
                </p>
                <p className="text-xs text-slate-500">
                  Sorted Urgent → High → Medium → Low, then oldest created date first
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-600/20">
                {tickets.length} pending on page
              </span>
              <button
                type="button"
                onClick={() => void loadQueue()}
                disabled={loading}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Refresh Queue
              </button>
            </div>
          </section>

          {reviewSuccess && (
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-xs font-medium text-emerald-800">
              <CheckCircleIcon className="h-4 w-4 text-emerald-600" />
              {reviewSuccess}
            </div>
          )}

          {/* Quick Review Drawer Card */}
          {activeTicket && (
            <section className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="font-mono text-xs font-semibold text-indigo-600">
                    Reviewing Ticket #{activeTicket.id}
                  </span>
                  <h2 className="mt-0.5 text-base font-bold text-slate-900">
                    {activeTicket.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    {activeTicket.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTicket(null)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>

              <form
                onSubmit={handleSubmitReview}
                className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3"
              >
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Verified Category
                  </label>
                  <select
                    value={reviewCategory}
                    onChange={(e) => setReviewCategory(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 outline-none focus:border-indigo-500 focus:bg-white"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Corrected Intent (Optional)
                  </label>
                  <input
                    type="text"
                    value={reviewedIntent}
                    onChange={(e) => setReviewedIntent(e.target.value)}
                    placeholder="e.g., request_refund"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Review Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                    placeholder="Reason for confirmation or override"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>

                {reviewError && (
                  <p className="sm:col-span-3 rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
                    {reviewError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 sm:col-span-3">
                  <button
                    type="button"
                    onClick={() => router.push(`/tickets/${activeTicket.id}`)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Open Full Ticket &amp; AI Draft
                  </button>
                  <button
                    type="submit"
                    disabled={submittingReview}
                    className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {submittingReview ? "Submitting..." : "Confirm Review"}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Queue Table */}
          <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
            {loading ? (
              <div className="space-y-3 p-6">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-14 animate-pulse rounded-xl bg-slate-100"
                  />
                ))}
              </div>
            ) : error ? (
              <div className="p-10 text-center">
                <p className="text-sm font-medium text-rose-600">{error}</p>
                <button
                  type="button"
                  onClick={() => void loadQueue()}
                  className="mt-3 rounded-lg border border-slate-200 px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Retry
                </button>
              </div>
            ) : tickets.length === 0 ? (
              <div className="p-12 text-center">
                <CheckCircleIcon className="mx-auto h-9 w-9 text-emerald-500" />
                <p className="mt-3 text-sm font-semibold text-slate-800">
                  Review queue is empty
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  All flagged low-confidence tickets have been reviewed.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3.5">ID</th>
                      <th className="px-5 py-3.5">Priority &amp; SLA</th>
                      <th className="px-5 py-3.5">Ticket</th>
                      <th className="px-5 py-3.5">AI Prediction</th>
                      <th className="px-5 py-3.5">Margin</th>
                      <th className="px-5 py-3.5">Sentiment</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5">Created</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100">
                    {tickets.map((ticket) => {
                      const sla = getTicketSlaBadge(ticket, nowMs);
                      return (
                        <tr
                          key={ticket.id}
                          className="transition hover:bg-slate-50/80"
                        >
                          <td className="px-5 py-4 font-mono text-xs font-semibold text-slate-500">
                            #{ticket.id}
                          </td>

                          <td className="px-5 py-4">
                            <div className="flex flex-col items-start gap-1.5">
                              <span
                                className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${getPriorityStyle(ticket.priority)}`}
                              >
                                {ticket.priority}
                              </span>
                              <span
                                className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium ${sla.style}`}
                              >
                                {sla.label}
                              </span>
                            </div>
                          </td>

                          <td className="min-w-60 px-5 py-4">
                            <p className="font-semibold text-slate-900">
                              {ticket.title}
                            </p>
                            <p className="mt-0.5 max-w-xs truncate text-xs text-slate-500">
                              {ticket.description}
                            </p>
                          </td>

                          <td className="px-5 py-4">
                            <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                              {ticket.predicted_category ??
                                ticket.category ??
                                "UNCATEGORIZED"}
                            </span>
                            <p className="mt-1 text-xs capitalize text-slate-500">
                              {ticket.predicted_intent
                                ? formatLabel(ticket.predicted_intent)
                                : "—"}
                            </p>
                          </td>

                          <td className="px-5 py-4 font-mono text-xs text-slate-600">
                            {ticket.prediction_margin !== null &&
                            ticket.prediction_margin !== undefined
                              ? ticket.prediction_margin.toFixed(3)
                              : "—"}
                          </td>

                          <td className="px-5 py-4">
                            <span
                              className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${getSentimentStyle(ticket.sentiment)}`}
                            >
                              {ticket.sentiment ?? "—"}
                            </span>
                          </td>

                          <td className="px-5 py-4">
                            <span
                              className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${getStatusStyle(ticket.status)}`}
                            >
                              {formatLabel(ticket.status)}
                            </span>
                          </td>

                          <td className="whitespace-nowrap px-5 py-4 text-xs text-slate-500">
                            {formatDate(ticket.created_at)}
                          </td>

                          <td className="whitespace-nowrap px-5 py-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openQuickReview(ticket)}
                                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
                              >
                                Review
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  router.push(`/tickets/${ticket.id}`)
                                }
                                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                              >
                                Details
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <PaginationBar
              page={page}
              pageSize={pageSize}
              itemCount={tickets.length}
              hasNext={hasNext}
              loading={loading}
              label="tickets"
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(0);
              }}
            />
          </section>
        </div>
      )}
    </AppShell>
  );
}
