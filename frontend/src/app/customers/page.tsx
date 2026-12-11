"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { PlusIcon, SearchIcon, UsersIcon } from "@/components/Icons";
import { PaginationBar } from "@/components/PaginationBar";
import { apiFetch, logout } from "@/lib/api";
import {
  Customer,
  formatDate,
  formatLabel,
  getPriorityStyle,
  getStatusStyle,
  Ticket,
  User,
} from "@/lib/types";

export default function CustomersPage() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Search & pagination
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [hasNext, setHasNext] = useState(false);

  // Create customer form
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createSuccess, setCreateSuccess] = useState("");

  // Selected customer inspection panel
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerTickets, setCustomerTickets] = useState<Ticket[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const loadCustomers = useCallback(async () => {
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
        setError("Only staff (admin or agent) can manage customers.");
        setLoading(false);
        return;
      }

      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      params.set("skip", String(page * pageSize));
      params.set("limit", String(pageSize + 1));

      const custRes = await apiFetch(`/api/v1/customers/?${params.toString()}`);

      if (custRes.status === 401 || custRes.status === 403) {
        setError("Only staff (admin or agent) can view customers.");
        setLoading(false);
        return;
      }
      if (!custRes.ok) {
        throw new Error("Unable to load customers.");
      }

      const rows: Customer[] = await custRes.json();
      setHasNext(rows.length > pageSize);
      setCustomers(rows.slice(0, pageSize));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load customers.");
    } finally {
      setLoading(false);
    }
  }, [router, user, search, page, pageSize]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCustomers();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadCustomers]);

  async function handleCreateCustomer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreateError("");
    setCreateSuccess("");

    setCreating(true);
    try {
      const response = await apiFetch("/api/v1/customers/", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          full_name: fullName.trim(),
          email: email.trim(),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.detail || "Unable to create customer.");
      }

      setCreateSuccess(`Created customer #${data.id} (${data.full_name}).`);
      setFullName("");
      setEmail("");
      setPage(0);
      await loadCustomers();
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "Unable to create customer."
      );
    } finally {
      setCreating(false);
    }
  }

  async function inspectCustomer(customerId: number) {
    setLoadingDetails(true);
    try {
      const [custRes, ticketsRes] = await Promise.all([
        apiFetch(`/api/v1/customers/${customerId}`),
        apiFetch(`/api/v1/tickets/?customer_id=${customerId}&limit=10`),
      ]);

      if (custRes.ok) {
        setSelectedCustomer(await custRes.json());
      }
      if (ticketsRes.ok) {
        setCustomerTickets(await ticketsRes.json());
      } else {
        setCustomerTickets([]);
      }
    } finally {
      setLoadingDetails(false);
    }
  }

  const isStaff = user?.role === "admin" || user?.role === "agent";

  return (
    <AppShell
      title="Customers"
      subtitle="Browse, search, and onboard customer records linked to support tickets."
      user={user}
    >
      {user && !isStaff ? (
        <div className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs">
          <p className="text-sm font-medium text-rose-600">
            {error || "Only staff (admin or agent) can access customer records."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left column: Create Customer + Selected Customer Inspector */}
          <div className="space-y-6 lg:col-span-4">
            <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
              <div className="mb-4 flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <UsersIcon className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Add Customer
                  </h2>
                  <p className="text-xs text-slate-500">
                    Create a customer profile for ticket intake
                  </p>
                </div>
              </div>

              <form onSubmit={handleCreateCustomer} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Jane Doe"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-3 focus:ring-indigo-100"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="jane@example.com"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-3 focus:ring-indigo-100"
                  />
                </div>

                {createError && (
                  <p className="rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
                    {createError}
                  </p>
                )}

                {createSuccess && (
                  <p className="rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-700">
                    {createSuccess}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <PlusIcon className="h-4 w-4" />
                  {creating ? "Creating..." : "Create Customer"}
                </button>
              </form>
            </section>

            {/* Selected Customer Inspector */}
            {selectedCustomer && (
              <section className="rounded-2xl border border-indigo-200/80 bg-white p-6 shadow-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-semibold text-indigo-600">
                      Customer #{selectedCustomer.id}
                    </span>
                    <h3 className="mt-0.5 text-base font-bold text-slate-900">
                      {selectedCustomer.full_name}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {selectedCustomer.email}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      Joined {formatDate(selectedCustomer.created_at)}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedCustomer(null)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Close
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      router.push(`/tickets?customer_id=${selectedCustomer.id}`)
                    }
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    All Tickets
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      router.push(
                        `/tickets/new?customer_id=${selectedCustomer.id}`
                      )
                    }
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    + New Ticket
                  </button>
                </div>

                <div className="mt-5 border-t border-slate-100 pt-4">
                  <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Recent Tickets ({customerTickets.length})
                  </h4>

                  {loadingDetails ? (
                    <div className="space-y-2">
                      <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
                      <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
                    </div>
                  ) : customerTickets.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No tickets recorded for this customer yet.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {customerTickets.map((t) => (
                        <li key={t.id}>
                          <button
                            type="button"
                            onClick={() => router.push(`/tickets/${t.id}`)}
                            className="w-full rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-left transition hover:border-indigo-200 hover:bg-indigo-50/40"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-xs font-semibold text-slate-800">
                                #{t.id} {t.title}
                              </span>
                              <span
                                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${getPriorityStyle(t.priority)}`}
                              >
                                {t.priority}
                              </span>
                            </div>
                            <div className="mt-1 flex items-center gap-2">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${getStatusStyle(t.status)}`}
                              >
                                {formatLabel(t.status)}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {t.category ?? "Uncategorized"}
                              </span>
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            )}
          </div>

          {/* Right column: Search + Paginated Customer Directory */}
          <div className="space-y-5 lg:col-span-8">
            <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative min-w-60 flex-1">
                  <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(0);
                    }}
                    placeholder="Search customers by name or email..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-3 focus:ring-indigo-100"
                  />
                </div>

                {search && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setPage(0);
                    }}
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                  >
                    Clear Search
                  </button>
                )}
              </div>
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                <h2 className="text-sm font-semibold text-slate-800">
                  Customer Directory
                </h2>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                  {customers.length} shown
                </span>
              </div>

              {loading ? (
                <div className="space-y-3 p-6">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-12 animate-pulse rounded-xl bg-slate-100"
                    />
                  ))}
                </div>
              ) : error ? (
                <div className="p-10 text-center">
                  <p className="text-sm font-medium text-rose-600">{error}</p>
                  <button
                    type="button"
                    onClick={() => void loadCustomers()}
                    className="mt-3 rounded-lg border border-slate-200 px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Retry
                  </button>
                </div>
              ) : customers.length === 0 ? (
                <div className="p-12 text-center">
                  <p className="text-sm font-medium text-slate-700">
                    No customers found.
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {search
                      ? "Try adjusting your search query."
                      : "Create a customer using the form on the left."}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-5 py-3.5">ID</th>
                        <th className="px-5 py-3.5">Name</th>
                        <th className="px-5 py-3.5">Email</th>
                        <th className="px-5 py-3.5">Created</th>
                        <th className="px-5 py-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {customers.map((customer) => {
                        const isSelected =
                          selectedCustomer?.id === customer.id;
                        return (
                          <tr
                            key={customer.id}
                            className={`transition hover:bg-slate-50/80 ${
                              isSelected ? "bg-indigo-50/40" : ""
                            }`}
                          >
                            <td className="px-5 py-4 font-mono text-xs font-semibold text-slate-500">
                              #{customer.id}
                            </td>
                            <td className="px-5 py-4 font-semibold text-slate-900">
                              {customer.full_name}
                            </td>
                            <td className="px-5 py-4 text-xs text-slate-600">
                              {customer.email}
                            </td>
                            <td className="whitespace-nowrap px-5 py-4 text-xs text-slate-500">
                              {formatDate(customer.created_at)}
                            </td>
                            <td className="whitespace-nowrap px-5 py-4 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void inspectCustomer(customer.id)}
                                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-600 hover:text-white"
                                >
                                  Inspect
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    router.push(
                                      `/tickets?customer_id=${customer.id}`
                                    )
                                  }
                                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                                >
                                  Tickets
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
                itemCount={customers.length}
                hasNext={hasNext}
                loading={loading}
                label="customers"
                onPageChange={setPage}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize);
                  setPage(0);
                }}
              />
            </section>
          </div>
        </div>
      )}
    </AppShell>
  );
}
