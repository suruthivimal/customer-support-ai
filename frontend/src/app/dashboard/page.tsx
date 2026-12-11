"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import {
  AlertIcon,
  CheckCircleIcon,
  ClockIcon,
  PlusIcon,
  TicketIcon,
} from "@/components/Icons";
import { API_URL, clearToken, getToken } from "@/lib/api";
import { Analytics, User } from "@/lib/types";

export default function Dashboard() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadDashboard() {
      const token = getToken();

      if (!token) {
        router.replace("/");
        return;
      }

      try {
        const userResponse = await fetch(`${API_URL}/api/v1/auth/me`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (userResponse.status === 401 || userResponse.status === 403) {
          clearToken();
          router.replace("/");
          return;
        }

        if (!userResponse.ok) {
          throw new Error("Unable to load user information");
        }

        const userData: User = await userResponse.json();
        setUser(userData);

        if (userData.role === "admin" || userData.role === "agent") {
          const analyticsResponse = await fetch(
            `${API_URL}/api/v1/analytics/tickets`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            }
          );

          if (!analyticsResponse.ok) {
            throw new Error("Unable to load ticket analytics");
          }

          const analyticsData: Analytics = await analyticsResponse.json();
          setAnalytics(analyticsData);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Something went wrong");
      } finally {
        setLoading(false);
      }
    }

    void loadDashboard();
  }, [router]);

  if (loading) {
    return (
      <AppShell
        title="Intelligence Dashboard"
        subtitle="Loading workspace metrics..."
      >
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white p-6"
            />
          ))}
        </div>
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell title="Intelligence Dashboard" user={user}>
        <div className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs">
          <p className="text-sm font-medium text-rose-600">{error}</p>
          <button
            onClick={() => {
              clearToken();
              router.replace("/");
            }}
            className="mt-4 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Return to login
          </button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title={`Welcome back, ${user?.full_name ?? "User"}`}
      subtitle="Monitor support volume, AI triage confidence, customer sentiment, and SLA deadlines."
      user={user}
    >
      {analytics && (
        <>
          {/* KPI Cards */}
          <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Total Tickets"
              value={analytics.total_tickets}
              subtitle="All recorded tickets"
              icon={<TicketIcon className="h-5 w-5 text-indigo-600" />}
              iconBg="bg-indigo-50"
            />

            <StatCard
              title="Open Queue"
              value={analytics.status_counts.open ?? 0}
              subtitle={`${analytics.status_counts.in_progress ?? 0} in progress`}
              icon={<ClockIcon className="h-5 w-5 text-amber-600" />}
              iconBg="bg-amber-50"
              href="/tickets?status=open"
            />

            <StatCard
              title="Resolved"
              value={analytics.status_counts.resolved ?? 0}
              subtitle={`${analytics.status_counts.closed ?? 0} closed`}
              icon={<CheckCircleIcon className="h-5 w-5 text-emerald-600" />}
              iconBg="bg-emerald-50"
              href="/tickets?status=resolved"
            />

            <StatCard
              title="Needs Human Review"
              value={analytics.needs_review_count}
              subtitle="Low decision-margin tickets"
              icon={<AlertIcon className="h-5 w-5 text-rose-600" />}
              iconBg="bg-rose-50"
              href="/tickets?needs_review=true"
            />
          </section>

          {/* Breakdown Distributions */}
          <section className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
            <DistributionCard
              title="Tickets by Category"
              total={analytics.total_tickets}
              entries={Object.entries(analytics.category_counts)}
              barColor={() => "bg-indigo-600"}
            />

            <DistributionCard
              title="Tickets by Priority"
              total={analytics.total_tickets}
              entries={Object.entries(analytics.priority_counts)}
              barColor={(key) => {
                if (key === "urgent") return "bg-rose-500";
                if (key === "high") return "bg-orange-500";
                if (key === "medium") return "bg-amber-500";
                return "bg-emerald-500";
              }}
            />

            <DistributionCard
              title="Tickets by Sentiment"
              total={analytics.total_tickets}
              entries={Object.entries(analytics.sentiment_counts ?? {})}
              barColor={(key) => {
                if (key === "positive") return "bg-emerald-500";
                if (key === "negative") return "bg-rose-500";
                return "bg-slate-400";
              }}
            />

            <DistributionCard
              title="Tickets by SLA Status"
              total={analytics.total_tickets}
              entries={Object.entries(analytics.sla_counts ?? {})}
              barColor={(key) => {
                if (key === "breached") return "bg-rose-500";
                if (key === "met") return "bg-emerald-500";
                if (key === "on_track") return "bg-indigo-600";
                return "bg-slate-400";
              }}
            />
          </section>
        </>
      )}

      {user?.role === "customer" && (
        <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-xs">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <PlusIcon className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-900">
              Submit a Support Ticket
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              Describe your issue and our system will route it to the right
              team with an immediate response target.
            </p>
            <button
              onClick={() => router.push("/tickets/new")}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              <PlusIcon className="h-4 w-4" />
              New Support Ticket
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-xs">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <TicketIcon className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-900">
              Track Your Requests
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              View live ticket progress, assigned category, priority, and SLA
              resolution deadlines.
            </p>
            <button
              onClick={() => router.push("/tickets")}
              className="mt-5 inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <TicketIcon className="h-4 w-4" />
              View My Tickets
            </button>
          </div>
        </section>
      )}
    </AppShell>
  );
}

function StatCard({
  title,
  value,
  subtitle,
  icon,
  iconBg,
  href,
}: {
  title: string;
  value: number;
  subtitle: string;
  icon: React.ReactNode;
  iconBg: string;
  href?: string;
}) {
  const content = (
    <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs transition hover:border-indigo-200 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {title}
          </p>
          <p className="mt-2.5 text-3xl font-bold tracking-tight text-slate-900">
            {value}
          </p>
        </div>
        <div
          className={`flex h-10 w-10 items-center justify-center rounded-xl ${iconBg}`}
        >
          {icon}
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-500">{subtitle}</p>
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block">
        {content}
      </Link>
    );
  }

  return content;
}

function DistributionCard({
  title,
  total,
  entries,
  barColor,
}: {
  title: string;
  total: number;
  entries: [string, number][];
  barColor: (key: string) => string;
}) {
  const sorted = [...entries].sort((a, b) => b[1] - a[1]);

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
      <div className="mb-5 flex items-center justify-between">
        <h3 className="text-base font-semibold text-slate-900">{title}</h3>
        <span className="text-xs font-medium text-slate-400">
          {total} total
        </span>
      </div>

      {sorted.length === 0 ? (
        <p className="text-sm text-slate-400">No ticket data recorded yet.</p>
      ) : (
        <div className="space-y-4">
          {sorted.map(([key, count]) => {
            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
            return (
              <div key={key}>
                <div className="mb-1.5 flex items-center justify-between text-sm">
                  <span className="font-medium capitalize text-slate-700">
                    {key.replaceAll("_", " ")}
                  </span>
                  <span className="text-xs font-semibold text-slate-600">
                    {count}{" "}
                    <span className="font-normal text-slate-400">
                      ({pct}%)
                    </span>
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColor(key)}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
