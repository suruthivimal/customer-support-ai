
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface User {
  id: number;
  full_name: string;
  email: string;
  role: string;
  is_active: boolean;
}

interface Analytics {
  total_tickets: number;
  needs_review_count: number;
  status_counts: Record<string, number>;
  priority_counts: Record<string, number>;
  category_counts: Record<string, number>;
  sentiment_counts: Record<string, number>;
}

export default function Dashboard() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadDashboard() {
      const token = sessionStorage.getItem("access_token");

      if (!token) {
        router.replace("/");
        return;
      }

      const apiUrl = process.env.NEXT_PUBLIC_API_URL;

      try {
        // Get logged-in user information
        const userResponse = await fetch(
          `${apiUrl}/api/v1/auth/me`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (userResponse.status === 401 || userResponse.status === 403) {
          sessionStorage.removeItem("access_token");
          router.replace("/");
          return;
        }

        if (!userResponse.ok) {
          throw new Error("Unable to load user information");
        }

        const userData = await userResponse.json();
        setUser(userData);

        // Load analytics for staff accounts
        if (userData.role === "admin" || userData.role === "agent") {
          const analyticsResponse = await fetch(
            `${apiUrl}/api/v1/analytics/tickets`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            }
          );

          if (!analyticsResponse.ok) {
            throw new Error("Unable to load ticket analytics");
          }

          const analyticsData = await analyticsResponse.json();
          setAnalytics(analyticsData);
        }

      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Something went wrong"
        );
      } finally {
        setLoading(false);
      }
    }

    loadDashboard();
  }, [router]);

  function handleLogout() {
    sessionStorage.removeItem("access_token");
    router.replace("/");
  }

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-100">
        <p className="text-slate-600">Loading dashboard...</p>
      </main>
    );
  }

  if (error) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center bg-slate-100 gap-4">
        <p className="text-red-600">{error}</p>
        <button
          onClick={handleLogout}
          className="rounded-lg bg-blue-700 px-5 py-2 text-white"
        >
          Return to login
        </button>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100">

      {/* Navigation */}
      <header className="flex items-center justify-between bg-white px-6 py-5 shadow-sm">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Customer Support AI
          </h1>
          <p className="text-sm text-slate-500">
            Intelligence Dashboard
          </p>
        </div>

        <button
          onClick={handleLogout}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
        >
          Logout
        </button>
      </header>

      <div className="mx-auto max-w-7xl p-6">

        {/* Welcome section */}
        <section className="mb-8">
          <h2 className="text-2xl font-bold text-slate-900">
            Welcome, {user?.full_name}!
          </h2>

          <p className="mt-1 text-slate-500">
            Here&apos;s an overview of your customer support platform.
          </p>

          <div className="mt-3 flex flex-wrap gap-3 text-sm">
            <span className="rounded-full bg-blue-100 px-3 py-1 text-blue-800">
              Role: {user?.role}
            </span>

            <span className="rounded-full bg-green-100 px-3 py-1 text-green-800">
              Account: Active
            </span>
          </div>
        </section>

        {/* Analytics cards */}
        {analytics && (
          <>
            <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">

              <StatCard
                title="Total Tickets"
                value={analytics.total_tickets}
                color="border-blue-500"
              />

              <StatCard
                title="Open Tickets"
                value={analytics.status_counts.open ?? 0}
                color="border-orange-500"
              />

              <StatCard
                title="Resolved Tickets"
                value={analytics.status_counts.resolved ?? 0}
                color="border-green-500"
              />

              <StatCard
                title="Needs Review"
                value={analytics.needs_review_count}
                color="border-red-500"
              />

            </section>

            {/* Category, priority, and sentiment overview */}
            <section className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">

              <div className="rounded-xl bg-white p-6 shadow-sm">
                <h3 className="mb-5 text-lg font-semibold text-slate-800">
                  Tickets by Category
                </h3>

                {Object.entries(analytics.category_counts).map(
                  ([category, count]) => (
                    <div
                      key={category}
                      className="mb-4 flex justify-between border-b border-slate-100 pb-3"
                    >
                      <span className="text-slate-600">{category}</span>
                      <span className="font-semibold text-slate-900">
                        {count}
                      </span>
                    </div>
                  )
                )}
              </div>

              <div className="rounded-xl bg-white p-6 shadow-sm">
                <h3 className="mb-5 text-lg font-semibold text-slate-800">
                  Tickets by Priority
                </h3>

                {Object.entries(analytics.priority_counts).map(
                  ([priority, count]) => (
                    <div
                      key={priority}
                      className="mb-4 flex justify-between border-b border-slate-100 pb-3"
                    >
                      <span className="capitalize text-slate-600">
                        {priority.replace("_", " ")}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {count}
                      </span>
                    </div>
                  )
                )}
              </div>

              <div className="rounded-xl bg-white p-6 shadow-sm">
                <h3 className="mb-5 text-lg font-semibold text-slate-800">
                  Tickets by Sentiment
                </h3>

                {Object.entries(analytics.sentiment_counts ?? {}).map(
                  ([sentiment, count]) => (
                    <div
                      key={sentiment}
                      className="mb-4 flex justify-between border-b border-slate-100 pb-3"
                    >
                      <span className="capitalize text-slate-600">
                        {sentiment}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {count}
                      </span>
                    </div>
                  )
                )}
              </div>

            </section>
          </>
        )}

        {user?.role === "customer" && (
          <section className="mt-8 rounded-xl bg-white p-6 shadow-sm">
            <h3 className="text-lg font-semibold text-slate-800">
              Your Support Account
            </h3>
            <p className="mt-2 text-slate-500">
              Welcome to your customer dashboard. You can use this
              account to manage and track your support tickets.
            </p>
          </section>
        )}

      </div>
    </main>
  );
}

function StatCard({
  title,
  value,
  color,
}: {
  title: string;
  value: number;
  color: string;
}) {
  return (
    <div className={`rounded-xl border-l-4 ${color} bg-white p-6 shadow-sm`}>
      <p className="text-sm text-slate-500">{title}</p>
      <p className="mt-3 text-3xl font-bold text-slate-900">
        {value}
      </p>
    </div>
  );
}
