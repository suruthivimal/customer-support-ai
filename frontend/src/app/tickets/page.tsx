"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { PlusIcon, SearchIcon } from "@/components/Icons";
import { API_URL, clearToken, getToken } from "@/lib/api";
import {
  CATEGORIES,
  formatLabel,
  getPriorityStyle,
  getSentimentStyle,
  getStatusStyle,
  getTicketSlaBadge,
  Ticket,
  User,
} from "@/lib/types";

export default function TicketsPage() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [nowMs, setNowMs] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [priority, setPriority] = useState("");
  const [status, setStatus] = useState("");
  const [sentiment, setSentiment] = useState("");
  const [needsReview, setNeedsReview] = useState("");
  const [queryInitialized, setQueryInitialized] = useState(false);

  // Read optional initial query params (e.g., ?needs_review=true or ?status=open)
  useEffect(() => {
    const timer = setTimeout(() => {
      const sp = new URLSearchParams(window.location.search);
      const initialStatus = sp.get("status") ?? "";
      const initialNeedsReview = sp.get("needs_review") ?? "";
      if (initialStatus) setStatus(initialStatus);
      if (initialNeedsReview) setNeedsReview(initialNeedsReview);
      setQueryInitialized(true);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const loadTickets = useCallback(async () => {
    const token = getToken();

    if (!token) {
      router.replace("/");
      return;
    }

    setLoading(true);
    setError("");

    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (category) params.set("category", category);
    if (priority) params.set("priority", priority);
    if (status) params.set("status", status);
    if (sentiment) params.set("sentiment", sentiment);
    if (needsReview) params.set("needs_review", needsReview);
    params.set("limit", "100");

    try {
      const [meResponse, ticketsResponse] = await Promise.all([
        user
          ? Promise.resolve(null)
          : fetch(`${API_URL}/api/v1/auth/me`, {
              headers: { Authorization: `Bearer ${token}` },
            }),
        fetch(`${API_URL}/api/v1/tickets/?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (meResponse) {
        if (meResponse.status === 401 || meResponse.status === 403) {
          clearToken();
          router.replace("/");
          return;
        }
        if (meResponse.ok) {
          setUser(await meResponse.json());
        }
      }

      if (ticketsResponse.status === 401 || ticketsResponse.status === 403) {
        clearToken();
        router.replace("/");
        return;
      }

      if (!ticketsResponse.ok) {
        throw new Error("Unable to retrieve tickets");
      }

      const data: Ticket[] = await ticketsResponse.json();
      setNowMs(Date.now());
      setTickets(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }, [router, user, search, category, priority, status, sentiment, needsReview]);

  useEffect(() => {
    if (!queryInitialized) return;
    const timer = setTimeout(() => {
      void loadTickets();
    }, 0);

    return () => clearTimeout(timer);
  }, [queryInitialized, loadTickets]);

  async function updateStatus(ticketId: number, newStatus: string) {
    const token = getToken();
    if (!token) {
      router.replace("/");
      return;
    }

    try {
      const response = await fetch(`${API_URL}/api/v1/tickets/${ticketId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: newStatus }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.detail || "Unable to update ticket");
      }

      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    }
  }

  const isStaff = user?.role === "admin" || user?.role === "agent";
  const hasFilters = Boolean(
    search || category || priority || status || sentiment || needsReview
  );

  return (
    <AppShell
      title="Support Tickets"
      subtitle="Search, filter, monitor SLAs, and review AI-triaged customer requests."
      user={user}
    >
      {/* Top action bar + Search & Filters */}
      <section className="mb-6 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-64">
            <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by ticket title or description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-3 focus:ring-indigo-100"
            />
          </div>

          <div className="flex items-center gap-2.5">
            {hasFilters && (
              <button
                onClick={() => {
                  setSearch("");
                  setCategory("");
                  setPriority("");
                  setStatus("");
                  setSentiment("");
                  setNeedsReview("");
                }}
                className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                Reset Filters
              </button>
            )}

            <button
              onClick={() => router.push("/tickets/new")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              <PlusIcon className="h-4 w-4" />
              New Ticket
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500"
          >
            <option value="">All Categories</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500"
          >
            <option value="">All Priorities</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500"
          >
            <option value="">All Statuses</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>

          <select
            value={sentiment}
            onChange={(e) => setSentiment(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500"
          >
            <option value="">All Sentiments</option>
            <option value="positive">Positive</option>
            <option value="neutral">Neutral</option>
            <option value="negative">Negative</option>
          </select>

          <select
            value={needsReview}
            onChange={(e) => setNeedsReview(e.target.value)}
            className="col-span-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500 sm:col-span-1"
          >
            <option value="">All Review States</option>
            <option value="true">Needs Review</option>
            <option value="false">No Review Needed</option>
          </select>
        </div>
      </section>

      {/* Ticket Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="text-sm font-semibold text-slate-800">Ticket Queue</h2>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
            {tickets.length} {tickets.length === 1 ? "ticket" : "tickets"}
          </span>
        </div>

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
              onClick={() => void loadTickets()}
              className="mt-3 rounded-lg border border-slate-200 px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Retry
            </button>
          </div>
        ) : tickets.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              No matching tickets found.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {hasFilters
                ? "Try clearing your active filters."
                : "Submit your first support ticket to see AI triage in action."}
            </p>
            <button
              onClick={() => router.push("/tickets/new")}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <PlusIcon className="h-3.5 w-3.5" />
              Create Ticket
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">ID</th>
                  <th className="px-5 py-3.5">Ticket</th>
                  <th className="px-5 py-3.5">Category &amp; Intent</th>
                  <th className="px-5 py-3.5">Sentiment</th>
                  <th className="px-5 py-3.5">Priority</th>
                  <th className="px-5 py-3.5">SLA</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Review</th>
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
                          {ticket.category ?? "UNCATEGORIZED"}
                        </span>
                        <p className="mt-1 text-xs capitalize text-slate-500">
                          {ticket.predicted_intent
                            ? formatLabel(ticket.predicted_intent)
                            : "—"}
                        </p>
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
                          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${getPriorityStyle(ticket.priority)}`}
                        >
                          {ticket.priority}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${sla.style}`}
                        >
                          {sla.label}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        {isStaff ? (
                          <select
                            value={ticket.status}
                            onChange={(e) =>
                              updateStatus(ticket.id, e.target.value)
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500"
                          >
                            <option value="open">Open</option>
                            <option value="in_progress">In Progress</option>
                            <option value="resolved">Resolved</option>
                            <option value="closed">Closed</option>
                          </select>
                        ) : (
                          <span
                            className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${getStatusStyle(ticket.status)}`}
                          >
                            {formatLabel(ticket.status)}
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-4">
                        {ticket.needs_review && !ticket.is_reviewed ? (
                          <span className="inline-block rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-600/20">
                            Review
                          </span>
                        ) : (
                          <span className="inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                            Clear
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-xs text-slate-500">
                        {new Date(ticket.created_at).toLocaleDateString()}
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-right">
                        <button
                          onClick={() => router.push(`/tickets/${ticket.id}`)}
                          className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-600 hover:text-white"
                        >
                          Details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  );
}
