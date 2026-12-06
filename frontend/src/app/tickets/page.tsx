
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface Ticket {
  id: number;
  title: string;
  description: string;
  customer_id: number;
  category: string | null;
  predicted_intent: string | null;
  prediction_margin: number | null;
  sentiment: string | null;
  needs_review: boolean;
  is_reviewed: boolean;
  status: string;
  priority: string;
  created_at: string;
}

export default function TicketsPage() {
  const router = useRouter();

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [priority, setPriority] = useState("");
  const [status, setStatus] = useState("");
  const [sentiment, setSentiment] = useState("");
  const [needsReview, setNeedsReview] = useState("");

  const loadTickets = useCallback(async () => {
    const token = sessionStorage.getItem("access_token");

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
      const apiUrl = process.env.NEXT_PUBLIC_API_URL;

      const response = await fetch(
        `${apiUrl}/api/v1/tickets/?${params.toString()}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (response.status === 401 || response.status === 403) {
        sessionStorage.removeItem("access_token");
        router.replace("/");
        return;
      }

      if (!response.ok) {
        throw new Error("Unable to retrieve tickets");
      }

      const data = await response.json();
      setTickets(data);

    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong"
      );
    } finally {
      setLoading(false);
    }
  }, [router, search, category, priority, status, sentiment, needsReview]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadTickets();
    }, 0);

    return () => clearTimeout(timer);
  }, [loadTickets]);

  async function updateStatus(ticketId: number, newStatus: string) {
    const token = sessionStorage.getItem("access_token");
    const apiUrl = process.env.NEXT_PUBLIC_API_URL;

    try {
      const response = await fetch(
        `${apiUrl}/api/v1/tickets/${ticketId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            status: newStatus,
          }),
        }
      );

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.detail || "Unable to update ticket");
      }

      await loadTickets();

    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Update failed"
      );
    }
  }

  function logout() {
    sessionStorage.removeItem("access_token");
    router.replace("/");
  }

  return (
    <main className="min-h-screen bg-slate-100">

      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 bg-white px-6 py-5 shadow-sm">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Customer Support AI
          </h1>
          <p className="text-sm text-slate-500">
            Ticket Management
          </p>
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => router.push("/dashboard")}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Dashboard
          </button>

          <button
            onClick={logout}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm text-white hover:bg-red-700"
          >
            Logout
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-7xl p-6">

        <div className="mb-6">
          <h2 className="text-2xl font-bold text-slate-900">
            Support Tickets
          </h2>
          <p className="mt-1 text-slate-500">
            Search, filter and manage customer support tickets.
          </p>
        </div>

        {/* Search and filters */}
        <section className="mb-6 grid grid-cols-1 gap-4 rounded-xl bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-6">

          <input
            type="text"
            placeholder="Search tickets..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
          />

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All Categories</option>
            <option value="ACCOUNT">Account</option>
            <option value="CANCEL">Cancel</option>
            <option value="CONTACT">Contact</option>
            <option value="DELIVERY">Delivery</option>
            <option value="FEEDBACK">Feedback</option>
            <option value="INVOICE">Invoice</option>
            <option value="ORDER">Order</option>
            <option value="PAYMENT">Payment</option>
            <option value="REFUND">Refund</option>
            <option value="SHIPPING">Shipping</option>
            <option value="SUBSCRIPTION">Subscription</option>
          </select>

          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700"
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
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700"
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
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All Sentiments</option>
            <option value="positive">Positive</option>
            <option value="neutral">Neutral</option>
            <option value="negative">Negative</option>
          </select>

          <select
            value={needsReview}
            onChange={(e) => setNeedsReview(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All Review States</option>
            <option value="true">Needs Review</option>
            <option value="false">No Review Needed</option>
          </select>

          <button
            onClick={() => {
              setSearch("");
              setCategory("");
              setPriority("");
              setStatus("");
              setSentiment("");
              setNeedsReview("");
            }}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 lg:col-span-6 lg:justify-self-end"
          >
            Clear Filters
          </button>

        </section>

        {/* Results */}
        <section className="overflow-hidden rounded-xl bg-white shadow-sm">

          <div className="flex items-center justify-between border-b border-slate-200 p-5">
            <h3 className="font-semibold text-slate-800">
              Ticket List
            </h3>

            <span className="text-sm text-slate-500">
              {tickets.length} tickets found
            </span>
          </div>

          {loading ? (
            <p className="p-8 text-center text-slate-500">
              Loading tickets...
            </p>
          ) : error ? (
            <p className="p-8 text-center text-red-600">
              {error}
            </p>
          ) : tickets.length === 0 ? (
            <p className="p-8 text-center text-slate-500">
              No tickets found.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">

                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="p-4">ID</th>
                    <th className="p-4">Ticket</th>
                    <th className="p-4">Category</th>
                    <th className="p-4">Intent</th>
                    <th className="p-4">Sentiment</th>
                    <th className="p-4">Priority</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Review</th>
                    <th className="p-4">Created</th>
                    <th className="p-4">Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {tickets.map((ticket) => (
                    <tr
                      key={ticket.id}
                      className="border-t border-slate-100 hover:bg-slate-50"
                    >
                      <td className="p-4 font-medium text-slate-700">
                        #{ticket.id}
                      </td>

                      <td className="min-w-56 p-4">
                        <p className="font-medium text-slate-900">
                          {ticket.title}
                        </p>
                        <p className="mt-1 max-w-xs truncate text-xs text-slate-500">
                          {ticket.description}
                        </p>
                      </td>

                      <td className="p-4 text-slate-600">
                        {ticket.category ?? "Uncategorized"}
                      </td>

                      <td className="p-4 text-slate-600">
                        {ticket.predicted_intent ?? "—"}
                      </td>

                      <td className="p-4">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${
                            ticket.sentiment === "positive"
                              ? "bg-green-100 text-green-700"
                              : ticket.sentiment === "negative"
                                ? "bg-red-100 text-red-700"
                                : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {ticket.sentiment ?? "—"}
                        </span>
                      </td>

                      <td className="p-4">
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium capitalize text-slate-700">
                          {ticket.priority}
                        </span>
                      </td>

                      <td className="p-4">
                        <select
                          value={ticket.status}
                          onChange={(e) =>
                            updateStatus(ticket.id, e.target.value)
                          }
                          className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700"
                        >
                          <option value="open">Open</option>
                          <option value="in_progress">In Progress</option>
                          <option value="resolved">Resolved</option>
                          <option value="closed">Closed</option>
                        </select>
                      </td>

                      <td className="p-4">
                        {ticket.needs_review && !ticket.is_reviewed ? (
                          <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-medium text-red-700">
                            Review
                          </span>
                        ) : (
                          <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700">
                            Clear
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap p-4 text-slate-500">
                        {new Date(ticket.created_at).toLocaleDateString()}
                      </td>
                      <td className="whitespace-nowrap p-4">
                        <button
                          onClick={() => router.push(`/tickets/${ticket.id}`)}
                          className="rounded-lg bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700"
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>

              </table>
            </div>
          )}

        </section>

      </div>
    </main>
  );
}
