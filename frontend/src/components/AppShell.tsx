"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { logout } from "@/lib/api";
import { User } from "@/lib/types";
import {
  BookOpenIcon,
  ClipboardCheckIcon,
  DashboardIcon,
  LogoutIcon,
  PlusIcon,
  SparklesIcon,
  TicketIcon,
  UsersIcon,
} from "./Icons";

interface AppShellProps {
  title: string;
  subtitle?: string;
  user?: User | null;
  children: React.ReactNode;
}

export function AppShell({ title, subtitle, user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    await logout();
    router.replace("/");
  }

  const isStaff = user?.role === "admin" || user?.role === "agent";

  const navItems = [
    { href: "/dashboard", label: "Dashboard", icon: DashboardIcon },
    { href: "/tickets", label: "Tickets", icon: TicketIcon },
    ...(isStaff
      ? [
          {
            href: "/review-queue",
            label: "Review Queue",
            icon: ClipboardCheckIcon,
          },
        ]
      : []),
    { href: "/tickets/new", label: "New Ticket", icon: PlusIcon },
    ...(isStaff
      ? [
          {
            href: "/customers",
            label: "Customers",
            icon: UsersIcon,
          },
          {
            href: "/knowledge-base",
            label: "Knowledge Base",
            icon: BookOpenIcon,
          },
        ]
      : []),
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/dashboard" className="flex items-center gap-3 group">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white shadow-sm shadow-indigo-600/20 transition group-hover:scale-105">
                <SparklesIcon className="h-5 w-5" />
              </div>
              <div>
                <span className="block text-sm font-bold tracking-tight text-slate-900">
                  SupportAI
                </span>
                <span className="block text-[11px] font-medium text-slate-500">
                  Intelligence Platform
                </span>
              </div>
            </Link>

            <nav className="hidden items-center gap-1 sm:flex">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.href === "/tickets"
                    ? pathname === "/tickets" ||
                      (pathname.startsWith("/tickets/") &&
                        pathname !== "/tickets/new")
                    : pathname === item.href;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
                      isActive
                        ? "bg-indigo-50 text-indigo-700"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {user && (
              <div className="hidden items-center gap-2.5 rounded-full border border-slate-200 bg-slate-50 py-1 pl-1.5 pr-3 md:flex">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white">
                  {user.full_name.charAt(0).toUpperCase()}
                </span>
                <span className="text-xs font-medium text-slate-700">
                  {user.full_name}
                </span>
                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                  {user.role}
                </span>
              </div>
            )}

            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-xs transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <LogoutIcon className="h-3.5 w-3.5" />
              Logout
            </button>
          </div>
        </div>

        {/* Mobile navigation */}
        <div className="flex items-center gap-1 overflow-x-auto border-t border-slate-100 px-4 py-2 sm:hidden">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/tickets"
                ? pathname === "/tickets" ||
                  (pathname.startsWith("/tickets/") &&
                    pathname !== "/tickets/new")
                : pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                  isActive
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </Link>
            );
          })}
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
          )}
        </div>

        {children}
      </div>
    </div>
  );
}
