"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import {
  AlertIcon,
  CheckCircleIcon,
  ClockIcon,
  PlusIcon,
  SparklesIcon,
  TicketIcon,
} from "@/components/Icons";
import { apiFetch, logout } from "@/lib/api";
import {
  Analytics,
  formatDate,
  formatLabel,
  getPriorityStyle,
  getSentimentStyle,
  getStatusStyle,
  getTicketSlaBadge,
  KnowledgeDocument,
  Ticket,
  User,
} from "@/lib/types";

export default function Dashboard() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [recentTickets, setRecentTickets] = useState<Ticket[]>([]);
  const [reviewQueue, setReviewQueue] = useState<Ticket[]>([]);
  const [kbDocs, setKbDocs] = useState<KnowledgeDocument[]>([]);
  const [nowMs, setNowMs] = useState<number>(0);
  const [lastUpdated, setLastUpdated] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const loadDashboard = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const userResponse = await apiFetch("/api/v1/auth/me");

        if (userResponse.status === 401 || userResponse.status === 403) {
          await logout();
          router.replace("/");
          return;
        }

        if (!userResponse.ok) {
          throw new Error("Unable to load user information");
        }

        const userData: User = await userResponse.json();
        setUser(userData);

        if (userData.role === "admin" || userData.role === "agent") {
          const [analyticsRes, recentRes, queueRes, kbRes] = await Promise.all([
            apiFetch("/api/v1/analytics/tickets"),
            apiFetch("/api/v1/tickets/?limit=5"),
            apiFetch("/api/v1/tickets/review-queue?limit=5"),
            apiFetch("/api/v1/knowledge-base/documents"),
          ]);

          if (!analyticsRes.ok) {
            throw new Error("Unable to load ticket analytics");
          }

          setAnalytics(await analyticsRes.json());
          if (recentRes.ok) setRecentTickets(await recentRes.json());
          if (queueRes.ok) setReviewQueue(await queueRes.json());
          if (kbRes.ok) setKbDocs(await kbRes.json());
        } else {
          const myTicketsRes = await apiFetch("/api/v1/tickets/?limit=5");
          if (myTicketsRes.ok) {
            setRecentTickets(await myTicketsRes.json());
          }
        }

        const now = Date.now();
        setNowMs(now);
        setLastUpdated(
          new Date(now).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })
        );
        setError("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Something went wrong");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [router]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDashboard(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [loadDashboard]);

  if (loading) {
    return (
      <AppShell
        title="Intelligence Dashboard"
        subtitle="Loading live support metrics, SLA health, and AI triage activity..."
      >
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white p-6"
            />
          ))}
        </div>
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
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
              void logout().then(() => router.replace("/"));
            }}
            className="mt-4 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Return to login
          </button>
        </div>
      </AppShell>
    );
  }

  const total = analytics?.total_tickets ?? 0;
  const openCount = analytics?.status_counts.open ?? 0;
  const inProgressCount = analytics?.status_counts.in_progress ?? 0;
  const resolvedCount = analytics?.status_counts.resolved ?? 0;
  const closedCount = analytics?.status_counts.closed ?? 0;

  const breachedCount = analytics?.sla_counts?.breached ?? 0;
  const metCount = analytics?.sla_counts?.met ?? 0;
  const onTrackCount = analytics?.sla_counts?.on_track ?? 0;
  const trackedSlaTotal = breachedCount + metCount + onTrackCount;
  const slaHealthyCount = metCount + onTrackCount;
  const slaCompliancePct =
    trackedSlaTotal > 0 ? Math.round((slaHealthyCount / trackedSlaTotal) * 100) : 100;

  const urgentCount = analytics?.priority_counts.urgent ?? 0;
  const highCount = analytics?.priority_counts.high ?? 0;
  const negativeCount = analytics?.sentiment_counts?.negative ?? 0;
  const positiveCount = analytics?.sentiment_counts?.positive ?? 0;
  const neutralCount = analytics?.sentiment_counts?.neutral ?? 0;
  const analyzedSentimentTotal = positiveCount + neutralCount + negativeCount;

  const totalKbChunks = kbDocs.reduce((acc, d) => acc + d.chunk_count, 0);

  return (
    <AppShell
      title={`Welcome back, ${user?.full_name ?? "User"}`}
      subtitle="Executive overview of AI triage accuracy, sentiment signals, SLA compliance, and active queues."
      user={user}
    >
      {analytics && (
        <div className="space-y-7">
          {/* Live Status Bar */}
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-5 py-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Live Triage Active
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-600">
                KB: {kbDocs.length} policies · {totalKbChunks} chunks
              </span>
              {lastUpdated && (
                <span className="text-slate-400">Updated {lastUpdated}</span>
              )}
            </div>

            <button
              type="button"
              onClick={() => void loadDashboard(true)}
              disabled={refreshing}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
          </section>

          {/* KPI Cards */}
          <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Total Tickets"
              value={total}
              subtitle={`${openCount + inProgressCount} active · ${resolvedCount + closedCount} completed`}
              badge={`${openCount} open`}
              badgeStyle="bg-indigo-50 text-indigo-700"
              icon={<TicketIcon className="h-5 w-5 text-indigo-600" />}
              iconBg="bg-indigo-50"
              accent="border-t-indigo-500"
              href="/tickets"
            />

            <StatCard
              title="SLA Compliance"
              value={`${slaCompliancePct}%`}
              subtitle={`${onTrackCount} on track · ${metCount} met · ${breachedCount} breached`}
              badge={breachedCount > 0 ? `${breachedCount} breached` : "Healthy"}
              badgeStyle={
                breachedCount > 0
                  ? "bg-rose-50 text-rose-700"
                  : "bg-emerald-50 text-emerald-700"
              }
              icon={<ClockIcon className="h-5 w-5 text-emerald-600" />}
              iconBg="bg-emerald-50"
              accent={breachedCount > 0 ? "border-t-amber-500" : "border-t-emerald-500"}
              href="/tickets?status=open"
            />

            <StatCard
              title="Urgent & High"
              value={urgentCount + highCount}
              subtitle={`${urgentCount} urgent · ${highCount} high · ${negativeCount} negative tone`}
              badge={urgentCount > 0 ? `${urgentCount} urgent` : "Normal"}
              badgeStyle={
                urgentCount > 0
                  ? "bg-orange-50 text-orange-700"
                  : "bg-slate-100 text-slate-700"
              }
              icon={<SparklesIcon className="h-5 w-5 text-orange-600" />}
              iconBg="bg-orange-50"
              accent="border-t-orange-500"
              href="/tickets?priority=urgent"
            />

            <StatCard
              title="Needs Review"
              value={analytics.needs_review_count}
              subtitle="Low decision-margin AI predictions"
              badge={
                total > 0
                  ? `${Math.round((analytics.needs_review_count / total) * 100)}% of total`
                  : "0%"
              }
              badgeStyle={
                analytics.needs_review_count > 0
                  ? "bg-rose-50 text-rose-700"
                  : "bg-emerald-50 text-emerald-700"
              }
              icon={<AlertIcon className="h-5 w-5 text-rose-600" />}
              iconBg="bg-rose-50"
              accent="border-t-rose-500"
              href="/review-queue"
            />
          </section>

          {/* Visual Rings: SLA Compliance + Sentiment Mix */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <RingSummaryCard
              title="SLA Health Overview"
              subtitle="First-response and resolution deadline tracking"
              centerValue={`${slaCompliancePct}%`}
              centerLabel="Within SLA"
              segments={[
                {
                  label: "Met",
                  value: metCount,
                  color: "#10b981",
                  dotClass: "bg-emerald-500",
                  href: "/tickets?status=resolved",
                },
                {
                  label: "On Track",
                  value: onTrackCount,
                  color: "#4f46e5",
                  dotClass: "bg-indigo-600",
                  href: "/tickets?status=open",
                },
                {
                  label: "Breached",
                  value: breachedCount,
                  color: "#f43f5e",
                  dotClass: "bg-rose-500",
                  href: "/tickets",
                },
              ]}
            />

            <RingSummaryCard
              title="Customer Sentiment Pulse"
              subtitle="RoBERTa 3-class sentiment signals across tickets"
              centerValue={String(analyzedSentimentTotal)}
              centerLabel="Analyzed"
              segments={[
                {
                  label: "Positive",
                  value: positiveCount,
                  color: "#10b981",
                  dotClass: "bg-emerald-500",
                  href: "/tickets?sentiment=positive",
                },
                {
                  label: "Neutral",
                  value: neutralCount,
                  color: "#94a3b8",
                  dotClass: "bg-slate-400",
                  href: "/tickets?sentiment=neutral",
                },
                {
                  label: "Negative",
                  value: negativeCount,
                  color: "#f43f5e",
                  dotClass: "bg-rose-500",
                  href: "/tickets?sentiment=negative",
                },
              ]}
            />
          </section>

          {/* Clickable Category & Priority Breakdowns */}
          <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <DistributionCard
              title="Tickets by Category"
              subtitle="Click any category to filter the ticket queue"
              total={total}
              entries={Object.entries(analytics.category_counts)}
              barColor={() => "bg-indigo-600"}
              hrefForKey={(key) =>
                key === "UNCATEGORIZED"
                  ? "/tickets"
                  : `/tickets?category=${encodeURIComponent(key)}`
              }
            />

            <DistributionCard
              title="Tickets by Priority"
              subtitle="Click any priority level to inspect matching tickets"
              total={total}
              entries={Object.entries(analytics.priority_counts)}
              barColor={(key) => {
                if (key === "urgent") return "bg-rose-500";
                if (key === "high") return "bg-orange-500";
                if (key === "medium") return "bg-amber-500";
                return "bg-emerald-500";
              }}
              hrefForKey={(key) => `/tickets?priority=${encodeURIComponent(key)}`}
            />
          </section>

          {/* Live Action Feeds: Priority Review Queue + Recent Tickets */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Priority Review Queue Preview */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Priority Review Queue
                  </h3>
                  <p className="text-xs text-slate-500">
                    Oldest &amp; highest-priority low-confidence predictions
                  </p>
                </div>
                <Link
                  href="/review-queue"
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:underline"
                >
                  Open Queue →
                </Link>
              </div>

              {reviewQueue.length === 0 ? (
                <div className="p-8 text-center">
                  <CheckCircleIcon className="mx-auto h-7 w-7 text-emerald-500" />
                  <p className="mt-2 text-xs font-semibold text-slate-700">
                    All caught up — no pending reviews
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {reviewQueue.map((ticket) => (
                    <li key={ticket.id}>
                      <Link
                        href={`/tickets/${ticket.id}`}
                        className="flex items-center justify-between gap-3 px-6 py-3.5 transition hover:bg-slate-50/80"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-slate-400">
                              #{ticket.id}
                            </span>
                            <p className="truncate text-sm font-semibold text-slate-900">
                              {ticket.title}
                            </p>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {ticket.predicted_category ?? "UNCATEGORIZED"} ·{" "}
                            {formatLabel(ticket.predicted_intent)} · Margin{" "}
                            <span className="font-mono">
                              {ticket.prediction_margin?.toFixed(2) ?? "—"}
                            </span>
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${getPriorityStyle(ticket.priority)}`}
                        >
                          {ticket.priority}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Recent Ticket Activity Feed */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Recent Ticket Activity
                  </h3>
                  <p className="text-xs text-slate-500">
                    Latest submissions with live sentiment &amp; SLA badges
                  </p>
                </div>
                <Link
                  href="/tickets"
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:underline"
                >
                  View All →
                </Link>
              </div>

              {recentTickets.length === 0 ? (
                <div className="p-8 text-center">
                  <p className="text-xs font-medium text-slate-500">
                    No tickets submitted yet.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {recentTickets.map((ticket) => {
                    const sla = getTicketSlaBadge(ticket, nowMs);
                    return (
                      <li key={ticket.id}>
                        <Link
                          href={`/tickets/${ticket.id}`}
                          className="flex items-center justify-between gap-3 px-6 py-3.5 transition hover:bg-slate-50/80"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-slate-400">
                                #{ticket.id}
                              </span>
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {ticket.title}
                              </p>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {formatDate(ticket.created_at)}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <span
                              className={`hidden rounded-full px-2 py-0.5 text-[11px] font-medium capitalize sm:inline-block ${getSentimentStyle(ticket.sentiment)}`}
                            >
                              {ticket.sentiment ?? "—"}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${sla.style}`}
                            >
                              {sla.label}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${getStatusStyle(ticket.status)}`}
                            >
                              {formatLabel(ticket.status)}
                            </span>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}

      {user?.role === "customer" && (
        <div className="space-y-6">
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

          {recentTickets.length > 0 && (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Your Recent Tickets
                </h2>
                <Link
                  href="/tickets"
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  View All →
                </Link>
              </div>
              <ul className="divide-y divide-slate-100">
                {recentTickets.map((ticket) => {
                  const sla = getTicketSlaBadge(ticket, nowMs);
                  return (
                    <li key={ticket.id}>
                      <Link
                        href={`/tickets/${ticket.id}`}
                        className="flex items-center justify-between gap-3 px-6 py-3.5 transition hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            #{ticket.id} {ticket.title}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {ticket.category ?? "General"} ·{" "}
                            {formatDate(ticket.created_at)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${sla.style}`}
                          >
                            {sla.label}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${getStatusStyle(ticket.status)}`}
                          >
                            {formatLabel(ticket.status)}
                          </span>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}

function StatCard({
  title,
  value,
  subtitle,
  badge,
  badgeStyle,
  icon,
  iconBg,
  accent,
  href,
}: {
  title: string;
  value: number | string;
  subtitle: string;
  badge?: string;
  badgeStyle?: string;
  icon: React.ReactNode;
  iconBg: string;
  accent: string;
  href?: string;
}) {
  const content = (
    <div
      className={`flex h-full flex-col justify-between rounded-2xl border border-t-4 border-slate-200/90 ${accent} bg-white p-5 shadow-xs transition hover:-translate-y-0.5 hover:shadow-md`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {title}
          </p>
          <div className="mt-2 flex items-baseline gap-2.5">
            <p className="text-3xl font-bold tracking-tight text-slate-900">
              {value}
            </p>
            {badge && (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeStyle ?? "bg-slate-100 text-slate-700"}`}
              >
                {badge}
              </span>
            )}
          </div>
        </div>
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconBg}`}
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

interface RingSegment {
  label: string;
  value: number;
  color: string;
  dotClass: string;
  href: string;
}

function RingSummaryCard({
  title,
  subtitle,
  centerValue,
  centerLabel,
  segments,
}: {
  title: string;
  subtitle: string;
  centerValue: string;
  centerLabel: string;
  segments: RingSegment[];
}) {
  const sum = segments.reduce((acc, s) => acc + s.value, 0);
  const radius = 44;
  const circumference = 2 * Math.PI * radius;

  const arcs = segments.reduce<Array<RingSegment & { dash: number; offset: number; pct: number }>>(
    (acc, seg) => {
      const prevDash = acc.reduce((s, item) => s + item.dash, 0);
      const frac = sum > 0 ? seg.value / sum : 0;
      const dash = frac * circumference;
      acc.push({
        ...seg,
        dash,
        offset: -prevDash,
        pct: Math.round(frac * 100),
      });
      return acc;
    },
    []
  );

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
      <div className="mb-5">
        <h3 className="text-base font-semibold text-slate-900">{title}</h3>
        <p className="text-xs text-slate-500">{subtitle}</p>
      </div>

      <div className="flex flex-col items-center gap-6 sm:flex-row">
        <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
          <svg className="h-32 w-32 -rotate-90" viewBox="0 0 112 112">
            <circle
              cx="56"
              cy="56"
              r={radius}
              fill="transparent"
              stroke="#f1f5f9"
              strokeWidth="12"
            />
            {sum > 0 &&
              arcs.map((seg) =>
                seg.dash > 0 ? (
                  <circle
                    key={seg.label}
                    cx="56"
                    cy="56"
                    r={radius}
                    fill="transparent"
                    stroke={seg.color}
                    strokeWidth="12"
                    strokeDasharray={`${seg.dash} ${circumference}`}
                    strokeDashoffset={seg.offset}
                    strokeLinecap="butt"
                  />
                ) : null
              )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-xl font-bold text-slate-900">{centerValue}</span>
            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              {centerLabel}
            </span>
          </div>
        </div>

        <div className="w-full flex-1 space-y-2.5">
          {arcs.map((seg) => (
            <Link
              key={seg.label}
              href={seg.href}
              className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-sm transition hover:border-indigo-200 hover:bg-indigo-50/40"
            >
              <span className="flex items-center gap-2.5 font-medium text-slate-700">
                <span className={`h-2.5 w-2.5 rounded-full ${seg.dotClass}`} />
                {seg.label}
              </span>
              <span className="text-xs font-semibold text-slate-700">
                {seg.value}{" "}
                <span className="font-normal text-slate-400">({seg.pct}%)</span>
              </span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

function DistributionCard({
  title,
  subtitle,
  total,
  entries,
  barColor,
  hrefForKey,
}: {
  title: string;
  subtitle?: string;
  total: number;
  entries: [string, number][];
  barColor: (key: string) => string;
  hrefForKey?: (key: string) => string;
}) {
  const sorted = [...entries].sort((a, b) => b[1] - a[1]);

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
      <div className="mb-5 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-500">
          {total} total
        </span>
      </div>

      {sorted.length === 0 ? (
        <p className="text-sm text-slate-400">No ticket data recorded yet.</p>
      ) : (
        <div className="space-y-3">
          {sorted.map(([key, count]) => {
            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
            const row = (
              <div className="rounded-xl p-1.5 transition hover:bg-slate-50">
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

            if (hrefForKey) {
              return (
                <Link key={key} href={hrefForKey(key)} className="block">
                  {row}
                </Link>
              );
            }

            return <div key={key}>{row}</div>;
          })}
        </div>
      )}
    </div>
  );
}
