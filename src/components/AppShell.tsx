"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  PhoneCall,
  Handshake,
  CheckSquare,
  Target,
  UserCheck,
  ShieldCheck,
  LogOut,
} from "lucide-react";

export interface ShellUser {
  id: string;
  full_name: string;
  email: string;
  role: "founder" | "admin" | "employee";
  profile_locked: boolean;
}

interface AppShellProps {
  user: ShellUser;
  title: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({
  user,
  title,
  subtitle,
  rightSlot,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const isFounder = user.role === "founder";
  const isAdminOrFounder = user.role === "founder" || user.role === "admin";

  // Reset optimistic nav indicator when route actually lands
  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  const effectivePath = pendingHref ?? pathname;

  const sidebarItems = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/queue", label: "Queue", icon: PhoneCall },
    { href: "/deals", label: "Deals", icon: Handshake },
    ...(isFounder
      ? [
          { href: "/tasks", label: "Tasks", icon: CheckSquare },
          { href: "/goals", label: "2027 Goals", icon: Target },
        ]
      : []),
    { href: "/profile", label: "Profile", icon: UserCheck },
    ...(isAdminOrFounder
      ? [{ href: "/admin", label: "Admin", icon: ShieldCheck }]
      : []),
  ];

  // Compact bottom nav for thumb-friendly mobile calling
  const mobileItems = isFounder
    ? [
        { href: "/dashboard", label: "Home", icon: LayoutDashboard },
        { href: "/tasks", label: "Tasks", icon: CheckSquare },
        { href: "/queue", label: "Queue", icon: PhoneCall },
        { href: "/deals", label: "Deals", icon: Handshake },
        { href: "/admin", label: "Admin", icon: ShieldCheck },
      ]
    : isAdminOrFounder
    ? [
        { href: "/dashboard", label: "Home", icon: LayoutDashboard },
        { href: "/queue", label: "Queue", icon: PhoneCall },
        { href: "/deals", label: "Deals", icon: Handshake },
        { href: "/admin", label: "Admin", icon: ShieldCheck },
        { href: "/profile", label: "Profile", icon: UserCheck },
      ]
    : [
        { href: "/dashboard", label: "Home", icon: LayoutDashboard },
        { href: "/queue", label: "Queue", icon: PhoneCall },
        { href: "/deals", label: "Deals", icon: Handshake },
        { href: "/profile", label: "Profile", icon: UserCheck },
      ];

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-alabaster text-ink lg:flex">
      {/* Desktop Sidebar (Fixed to viewport so it never scrolls or leaves empty space) */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-hairline lg:bg-surface">
        <div className="flex h-16 items-center gap-2.5 border-b border-hairline-light px-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-lilac border border-hairline">
            <Image
              src="/brand/symbol.svg"
              alt="SoWeBuild"
              width={18}
              height={18}
            />
          </div>
          <div className="leading-tight">
            <p className="text-sm font-extrabold tracking-tight text-ink">
              SoWeBuild<span className="text-violet-600">.</span>
            </p>
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
              Sales CRM
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          {sidebarItems.map((item) => {
            const active =
              effectivePath === item.href || effectivePath.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onClick={() => {
                  if (pathname !== item.href) setPendingHref(item.href);
                }}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold ${
                  active
                    ? "bg-lilac text-violet-700 border border-violet-200"
                    : "text-charcoal hover:bg-paper hover:text-ink border border-transparent"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-hairline-light p-4">
          <div className="mb-3 rounded-xl bg-paper px-3 py-2.5">
            <p className="truncate text-sm font-semibold text-ink">
              {user.full_name}
            </p>
            <p className="truncate font-mono text-[11px] text-violet-700">
              {user.role.toUpperCase()}
            </p>
          </div>
          <button
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-hairline bg-surface px-3 py-2 text-xs font-semibold text-charcoal hover:bg-danger-bg hover:border-danger-border hover:text-danger"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col overflow-x-clip pb-20 lg:pl-64 lg:pb-8">
        <header className="sticky top-0 z-30 border-b border-hairline bg-alabaster/95 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-lilac border border-hairline lg:hidden">
                <Image
                  src="/brand/symbol.svg"
                  alt="SoWeBuild"
                  width={18}
                  height={18}
                />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-base sm:text-lg font-extrabold tracking-tight text-ink">
                  {title}
                </h1>
                {subtitle && (
                  <p className="truncate text-xs text-muted">{subtitle}</p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {rightSlot}
              <button
                onClick={handleLogout}
                title="Sign out"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-hairline bg-surface text-charcoal hover:text-danger hover:border-danger-border lg:hidden"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6">
          {children}
        </main>
      </div>

      {/* Mobile Sticky Bottom Navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-surface/95 backdrop-blur-md lg:hidden">
        <div
          className={`mx-auto grid max-w-md ${
            mobileItems.length === 5 ? "grid-cols-5" : "grid-cols-4"
          }`}
        >
          {mobileItems.map((item) => {
            const active =
              effectivePath === item.href || effectivePath.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onClick={() => {
                  if (pathname !== item.href) setPendingHref(item.href);
                }}
                className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold ${
                  active ? "text-violet-700" : "text-muted"
                }`}
              >
                <span
                  className={`flex h-7 w-11 items-center justify-center rounded-full ${
                    active ? "bg-lilac text-violet-700" : ""
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
