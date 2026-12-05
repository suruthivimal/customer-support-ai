
"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

interface Ticket {
  id: number;
  title: string;
  description: string;
  customer_id: number;

  category: string | null;
  predicted_category: string | null;
  predicted_intent: string | null;
  prediction_margin: number | null;

  reviewed_intent: string | null;
  is_reviewed: boolean;
  reviewed_by_user_id: number | null;
  reviewed_at: string | null;
  review_notes: string | null;

  needs_review: boolean;

  status: string;
  priority: string;

  created_at: string;
  updated_at: string;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL;

const CATEGORIES = [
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
];

export default function TicketDetailsPage() {
  const router = useRouter();
  const params = useParams<{ ticketId: string }>();

  const ticketId = params.ticketId;

  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Logged-in user's role
  const [userRole, setUserRole] = useState("");

  // Human review form
  const [reviewCategory, setReviewCategory] = useState("");
  const [reviewedIntent, setReviewedIntent] = useState("");
  const [reviewNotes, setReviewNotes] = useState("");

  const [reviewing, setReviewing] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [reviewSuccess, setReviewSuccess] = useState("");

  const isStaff = userRole === "admin" || userRole === "agent";

  const loadTicket = useCallback(async () => {
    const token = sessionStorage.getItem("access_token");

    if (!token) {
      router.replace("/");
      return;
    }

    try {
      // First, retrieve the logged-in user's role.
      const userResponse = await fetch(`${API_URL}/api/v1/auth/me`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (
        userResponse.status === 401 ||
        userResponse.status === 403
      ) {
        sessionStorage.removeItem("access_token");
        router.replace("/");
        return;
      }

      if (!userResponse.ok) {
        throw new Error("Unable to verify the logged-in user.");
      }

      const userData = await userResponse.json();
      setUserRole(userData.role);
      setError("");

      // Retrieve ticket details.
      const response = await fetch(
        `${API_URL}/api/v1/tickets/${ticketId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (
        response.status === 401 ||
        response.status === 403
      ) {
        sessionStorage.removeItem("access_token");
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
      setTicket(data);
      setReviewCategory(data.category || "");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong."
      );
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

  async function submitReview(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const token = sessionStorage.getItem("access_token");

    if (!token) {
      router.replace("/");
      return;
    }

    if (!reviewCategory.trim()) {
      setReviewError("Please select a corrected category.");
      return;
    }

    try {
      setReviewing(true);
      setReviewError("");
      setReviewSuccess("");

      const response = await fetch(
        `${API_URL}/api/v1/tickets/${ticketId}/review`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            category: reviewCategory,
            reviewed_intent: reviewedIntent.trim() || null,
            review_notes: reviewNotes.trim() || null,
          }),
        }
      );

      if (response.status === 401 || response.status === 403) {
        sessionStorage.removeItem("access_token");
        router.replace("/");
        return;
      }

      if (response.status === 409) {
        throw new Error(
          "This ticket has already been reviewed."
        );
      }

      const responseData = await response.json();

      if (!response.ok) {
        throw new Error(
          responseData.detail || "Unable to submit the review."
        );
      }

      // Update the ticket with the response from the backend.
      setTicket(responseData);

      setReviewSuccess("Human review submitted successfully.");

      // Clear the form.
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

  function logout() {
    sessionStorage.removeItem("access_token");
    router.replace("/");
  }

  function formatDate(value: string | null) {
    if (!value) return "Not available";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return "Not available";
    }

    return date.toLocaleString();
  }

  function formatLabel(value: string | null) {
    if (!value) return "Not available";

    return value.replaceAll("_", " ");
  }

  function getStatusStyle(status: string) {
    switch (status) {
      case "resolved":
        return "bg-green-100 text-green-700";
      case "closed":
        return "bg-slate-200 text-slate-700";
      case "in_progress":
        return "bg-blue-100 text-blue-700";
      default:
        return "bg-yellow-100 text-yellow-700";
    }
  }

  function getPriorityStyle(priority: string) {
    switch (priority) {
      case "urgent":
        return "bg-red-100 text-red-700";
      case "high":
        return "bg-orange-100 text-orange-700";
      case "medium":
        return "bg-yellow-100 text-yellow-700";
      default:
        return "bg-green-100 text-green-700";
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-slate-600">Loading ticket details...</p>
      </main>
    );
  }

  if (error || !ticket) {
    return (
      <main className="min-h-screen bg-slate-50 p-6">
        <div className="max-w-3xl mx-auto bg-white rounded-xl shadow-sm p-8">
          <h1 className="text-xl font-bold text-red-600">
            Unable to display ticket
          </h1>

          <p className="text-slate-600 mt-3">
            {error || "Ticket not found."}
          </p>

          <button
            onClick={() => router.push("/tickets")}
            className="mt-6 bg-blue-600 text-white px-5 py-2 rounded-lg hover:bg-blue-700"
          >
            Back to Tickets
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-4 flex flex-wrap justify-between items-center gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Customer Support AI
            </h1>
            <p className="text-sm text-slate-500">
              Ticket Details
            </p>
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => router.push("/tickets")}
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100"
            >
              All Tickets
            </button>

            <button
              onClick={() => router.push("/dashboard")}
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100"
            >
              Dashboard
            </button>

            <button
              onClick={logout}
              className="px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto p-6">
        {/* Ticket heading */}
        <div className="flex flex-wrap justify-between items-start gap-4 mb-6">
          <div>
            <p className="text-sm text-slate-500">
              Ticket #{ticket.id}
            </p>

            <h2 className="text-3xl font-bold text-slate-900 mt-1">
              {ticket.title}
            </h2>

            <p className="text-sm text-slate-500 mt-2">
              Created: {formatDate(ticket.created_at)}
            </p>
          </div>

          <div className="flex gap-2 flex-wrap">
            <span
              className={`px-3 py-1 rounded-full text-sm font-medium ${getStatusStyle(ticket.status)}`}
            >
              {formatLabel(ticket.status)}
            </span>

            <span
              className={`px-3 py-1 rounded-full text-sm font-medium ${getPriorityStyle(ticket.priority)}`}
            >
              {formatLabel(ticket.priority)} priority
            </span>
          </div>
        </div>

        {/* Ticket information */}
        <section className="bg-white rounded-xl shadow-sm p-6 mb-6">
          <h3 className="text-lg font-semibold text-slate-900 mb-4">
            Ticket Information
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <p className="text-sm text-slate-500">Customer ID</p>
              <p className="font-medium text-slate-900">
                {ticket.customer_id}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">Current Category</p>
              <p className="font-medium text-slate-900">
                {ticket.category || "Not classified"}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">Ticket Status</p>
              <p className="font-medium text-slate-900">
                {formatLabel(ticket.status)}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">Priority</p>
              <p className="font-medium text-slate-900">
                {formatLabel(ticket.priority)}
              </p>
            </div>
          </div>

          <div className="mt-6 border-t pt-5">
            <p className="text-sm text-slate-500 mb-2">
              Description
            </p>

            <p className="text-slate-800 whitespace-pre-wrap leading-7">
              {ticket.description}
            </p>
          </div>
        </section>

        {/* ML prediction */}
        <section className="bg-white rounded-xl shadow-sm p-6 mb-6">
          <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
            <h3 className="text-lg font-semibold text-slate-900">
              ML Classification
            </h3>

            <span
              className={`px-3 py-1 rounded-full text-sm font-medium ${
                ticket.needs_review
                  ? "bg-yellow-100 text-yellow-800"
                  : "bg-green-100 text-green-800"
              }`}
            >
              {ticket.needs_review
                ? "Flagged for review"
                : "Not flagged for review"}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="bg-slate-50 rounded-lg p-4">
              <p className="text-sm text-slate-500">
                Predicted Category
              </p>
              <p className="text-xl font-bold text-blue-700 mt-2">
                {ticket.predicted_category || "Not available"}
              </p>
            </div>

            <div className="bg-slate-50 rounded-lg p-4">
              <p className="text-sm text-slate-500">
                Predicted Intent
              </p>
              <p className="text-lg font-semibold text-slate-900 mt-2 break-words">
                {formatLabel(ticket.predicted_intent)}
              </p>
            </div>

            <div className="bg-slate-50 rounded-lg p-4">
              <p className="text-sm text-slate-500">
                Decision Margin
              </p>
              <p className="text-xl font-bold text-slate-900 mt-2">
                {ticket.prediction_margin !== null
                  ? ticket.prediction_margin.toFixed(4)
                  : "Not available"}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-500 mt-4">
            The decision margin measures the difference between the
            model&apos;s top two classification scores. It is not a
            calibrated probability or confidence percentage.
          </p>
        </section>

        {/* Human review */}
        <section className="bg-white rounded-xl shadow-sm p-6 mb-6">
          <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
            <h3 className="text-lg font-semibold text-slate-900">
              Human Review
            </h3>

            <span
              className={`px-3 py-1 rounded-full text-sm font-medium ${
                ticket.is_reviewed
                  ? "bg-green-100 text-green-800"
                  : "bg-yellow-100 text-yellow-800"
              }`}
            >
              {ticket.is_reviewed
                ? "Review completed"
                : "Awaiting review"}
            </span>
          </div>

          {ticket.is_reviewed ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <p className="text-sm text-slate-500">
                    Corrected Category
                  </p>
                  <p className="font-semibold text-slate-900 mt-1">
                    {ticket.category || "Not available"}
                  </p>
                </div>

                <div>
                  <p className="text-sm text-slate-500">
                    Reviewed Intent
                  </p>
                  <p className="font-semibold text-slate-900 mt-1">
                    {formatLabel(ticket.reviewed_intent)}
                  </p>
                </div>

                <div>
                  <p className="text-sm text-slate-500">
                    Reviewed By (User ID)
                  </p>
                  <p className="font-semibold text-slate-900 mt-1">
                    {ticket.reviewed_by_user_id ?? "Not available"}
                  </p>
                </div>

                <div>
                  <p className="text-sm text-slate-500">
                    Review Date
                  </p>
                  <p className="font-semibold text-slate-900 mt-1">
                    {formatDate(ticket.reviewed_at)}
                  </p>
                </div>
              </div>

              <div className="mt-6 border-t pt-5">
                <p className="text-sm text-slate-500 mb-2">
                  Review Notes
                </p>

                <p className="text-slate-800 whitespace-pre-wrap">
                  {ticket.review_notes || "No review notes provided."}
                </p>
              </div>
            </>
          ) : (
            <>
              <p className="text-slate-600 mb-5">
                This ticket has not been reviewed by an admin or agent.
              </p>

              {isStaff ? (
                <form onSubmit={submitReview} className="space-y-5">
                  <div>
                    <label
                      htmlFor="reviewCategory"
                      className="block text-sm font-medium text-slate-700 mb-2"
                    >
                      Corrected Category
                    </label>

                    <select
                      id="reviewCategory"
                      value={reviewCategory}
                      onChange={(e) =>
                        setReviewCategory(e.target.value)
                      }
                      required
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">Select corrected category</option>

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
                      className="block text-sm font-medium text-slate-700 mb-2"
                    >
                      Reviewed Intent
                      <span className="ml-2 text-slate-400">
                        (Optional)
                      </span>
                    </label>

                    <input
                      id="reviewedIntent"
                      type="text"
                      value={reviewedIntent}
                      onChange={(e) =>
                        setReviewedIntent(e.target.value)
                      }
                      placeholder="Example: get_refund"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="reviewNotes"
                      className="block text-sm font-medium text-slate-700 mb-2"
                    >
                      Review Notes
                      <span className="ml-2 text-slate-400">
                        (Optional)
                      </span>
                    </label>

                    <textarea
                      id="reviewNotes"
                      value={reviewNotes}
                      onChange={(e) =>
                        setReviewNotes(e.target.value)
                      }
                      rows={4}
                      maxLength={2000}
                      placeholder="Explain why the classification was corrected..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  {reviewError && (
                    <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                      {reviewError}
                    </p>
                  )}

                  {reviewSuccess && (
                    <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">
                      {reviewSuccess}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={reviewing}
                    className="rounded-lg bg-blue-600 px-5 py-2.5 font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {reviewing ? "Submitting Review..." : "Submit Review"}
                  </button>
                </form>
              ) : (
                <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
                  Only admin and agent users can submit a human review.
                </p>
              )}
            </>
          )}
        </section>

        {/* Ticket timestamps */}
        <section className="bg-white rounded-xl shadow-sm p-6">
          <h3 className="text-lg font-semibold text-slate-900 mb-4">
            Activity Information
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <p className="text-sm text-slate-500">
                Created At
              </p>
              <p className="text-slate-800 mt-1">
                {formatDate(ticket.created_at)}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">
                Last Updated
              </p>
              <p className="text-slate-800 mt-1">
                {formatDate(ticket.updated_at)}
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
