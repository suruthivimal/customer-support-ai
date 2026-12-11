"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { API_URL, setToken } from "@/lib/api";
import { CheckCircleIcon, SparklesIcon } from "@/components/Icons";

export default function Home() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const formData = new URLSearchParams();
      formData.append("username", email);
      formData.append("password", password);

      const response = await fetch(`${API_URL}/api/v1/auth/token`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: formData.toString(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Login failed");
      }

      setToken(data.access_token);
      router.push("/dashboard");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl shadow-slate-200/70 md:grid-cols-5">
        {/* Left brand showcase */}
        <div className="hidden flex-col justify-between bg-gradient-to-br from-slate-900 via-indigo-950 to-blue-900 p-8 text-white md:col-span-2 md:flex">
          <div>
            <div className="inline-flex items-center gap-2.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-indigo-200 backdrop-blur-xs">
              <SparklesIcon className="h-4 w-4 text-indigo-300" />
              SupportAI v2.0
            </div>

            <h1 className="mt-6 text-2xl font-bold leading-snug tracking-tight">
              Intelligent Customer Support & Triage
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Automated intent routing, sentiment analysis, priority scoring,
              and SLA deadline tracking in one workspace.
            </p>
          </div>

          <ul className="space-y-3 text-xs text-slate-200">
            <li className="flex items-center gap-2.5">
              <CheckCircleIcon className="h-4 w-4 shrink-0 text-emerald-400" />
              27-intent hierarchical AI classification
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircleIcon className="h-4 w-4 shrink-0 text-emerald-400" />
              Real-time sentiment &amp; priority rules
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircleIcon className="h-4 w-4 shrink-0 text-emerald-400" />
              Human-in-the-loop review &amp; SLA tracking
            </li>
          </ul>
        </div>

        {/* Right login form */}
        <div className="p-8 sm:p-10 md:col-span-3">
          <div className="mb-8">
            <div className="mb-3 flex items-center gap-2 md:hidden">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
                <SparklesIcon className="h-4 w-4" />
              </div>
              <span className="text-sm font-bold text-slate-900">SupportAI</span>
            </div>

            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              Welcome back
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              Sign in to access your support dashboard and tickets.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Email address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                required
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-600 focus:ring-3 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-600 focus:ring-3 focus:ring-indigo-100"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-600">
            Don&apos;t have an account?{" "}
            <Link
              href="/register"
              className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
            >
              Create one
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
