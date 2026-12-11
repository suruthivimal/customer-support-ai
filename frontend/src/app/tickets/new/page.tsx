"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import {
  ArrowLeftIcon,
  CheckCircleIcon,
  SparklesIcon,
} from "@/components/Icons";
import { API_URL, clearToken, getToken } from "@/lib/api";
import { Customer, User } from "@/lib/types";

export default function NewTicketPage() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const loadContext = useCallback(async () => {
    const token = getToken();

    if (!token) {
      router.replace("/");
      return;
    }

    try {
      const userRes = await fetch(`${API_URL}/api/v1/auth/me`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (userRes.status === 401 || userRes.status === 403) {
        clearToken();
        router.replace("/");
        return;
      }

      if (!userRes.ok) {
        throw new Error("Unable to load user profile.");
      }

      const userData: User = await userRes.json();
      setUser(userData);

      if (userData.role === "admin" || userData.role === "agent") {
        const custRes = await fetch(`${API_URL}/api/v1/customers/`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (custRes.ok) {
          const custList: Customer[] = await custRes.json();
          setCustomers(custList);
          if (custList.length > 0) {
            setCustomerId(String(custList[0].id));
          }
        }
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load form context."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadContext();
    }, 0);

    return () => clearTimeout(timer);
  }, [loadContext]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const token = getToken();
    if (!token) {
      router.replace("/");
      return;
    }

    const isStaff = user?.role === "admin" || user?.role === "agent";

    if (isStaff && !customerId) {
      setError("Please select a customer for this ticket.");
      return;
    }

    setSubmitting(true);

    try {
      const payload: {
        title: string;
        description: string;
        customer_id?: number;
      } = {
        title: title.trim(),
        description: description.trim(),
      };

      if (isStaff) {
        payload.customer_id = Number(customerId);
      }

      const response = await fetch(`${API_URL}/api/v1/tickets/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      if (response.status === 401 || response.status === 403) {
        const data = await response.json().catch(() => ({}));
        throw new Error(
          data.detail || "You are not authorized to create this ticket."
        );
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to create ticket.");
      }

      router.push(`/tickets/${data.id}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to submit ticket."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <AppShell
        title="Submit Support Ticket"
        subtitle="Preparing ticket submission form..."
      >
        <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </AppShell>
    );
  }

  const isStaff = user?.role === "admin" || user?.role === "agent";

  return (
    <AppShell
      title="Submit Support Ticket"
      subtitle="Describe the issue and our AI pipeline will classify, prioritize, and set SLA deadlines automatically."
      user={user}
    >
      <div className="mb-5">
        <button
          onClick={() => router.push("/tickets")}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-indigo-600"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" />
          Back to Ticket Queue
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs sm:p-8 lg:col-span-2">
          <form onSubmit={handleSubmit} className="space-y-5">
            {isStaff && (
              <div>
                <label
                  htmlFor="customerId"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Customer Account
                </label>

                {customers.length > 0 ? (
                  <select
                    id="customerId"
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-600 focus:ring-3 focus:ring-indigo-100"
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.id} — {c.full_name} ({c.email})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="customerId"
                    type="number"
                    min={1}
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    placeholder="Enter customer ID"
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-600 focus:ring-3 focus:ring-indigo-100"
                  />
                )}
              </div>
            )}

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="ticketTitle"
                  className="block text-sm font-medium text-slate-700"
                >
                  Title
                </label>
                <span className="text-xs text-slate-400">
                  {title.length}/200
                </span>
              </div>
              <input
                id="ticketTitle"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Charged twice for order #4821"
                minLength={5}
                maxLength={200}
                required
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-600 focus:ring-3 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label
                htmlFor="ticketDescription"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Description
              </label>
              <textarea
                id="ticketDescription"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Include order numbers, error messages, or relevant context..."
                minLength={10}
                rows={6}
                required
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-indigo-600 focus:ring-3 focus:ring-indigo-100"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <SparklesIcon className="h-4 w-4" />
                {submitting ? "Running AI Triage..." : "Submit Ticket"}
              </button>

              <button
                type="button"
                onClick={() => router.push("/tickets")}
                className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>

        {/* AI Triage Info Panel */}
        <aside className="rounded-2xl border border-indigo-100 bg-gradient-to-b from-indigo-50/80 to-white p-6 shadow-xs">
          <div className="inline-flex items-center gap-2 rounded-full bg-indigo-100 px-3 py-1 text-xs font-semibold text-indigo-700">
            <SparklesIcon className="h-3.5 w-3.5" />
            Automated Triage Pipeline
          </div>

          <h3 className="mt-4 text-base font-semibold text-slate-900">
            What happens on submission?
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Every ticket is processed immediately through four intelligence
            stages:
          </p>

          <ul className="mt-5 space-y-3.5 text-xs text-slate-700">
            <li className="flex items-start gap-2.5">
              <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <span>
                <strong className="font-semibold text-slate-900">
                  Intent &amp; Category:
                </strong>{" "}
                Hierarchical SVM classifies 27 intents into 11 support
                categories.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <span>
                <strong className="font-semibold text-slate-900">
                  Sentiment Detection:
                </strong>{" "}
                Identifies positive, neutral, or negative customer tone.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <span>
                <strong className="font-semibold text-slate-900">
                  Priority &amp; SLA Targets:
                </strong>{" "}
                Assigns urgency and response/resolution deadlines automatically.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <span>
                <strong className="font-semibold text-slate-900">
                  Confidence Guard:
                </strong>{" "}
                Low-margin predictions (&lt; 0.75) are flagged for human review.
              </span>
            </li>
          </ul>
        </aside>
      </div>
    </AppShell>
  );
}
