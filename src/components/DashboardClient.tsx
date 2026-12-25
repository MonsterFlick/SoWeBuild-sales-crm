"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  PhoneCall,
  Handshake,
  CheckSquare,
  ArrowRight,
  Clock,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { AppShell, type ShellUser } from "@/components/AppShell";
import { formatCurrencyINR, formatDateTimeIST } from "@/lib/domain/constants";

interface FounderDashboardData {
  role: "founder";
  full_name: string;
  daily_call_target: number;
  kpis: {
    total_leads: number;
    available_leads: number;
    calls_today: number;
    positives_today: number;
    pending_approvals: number;
    won_count: number;
    won_revenue: number;
  };
  team_today: Array<{
    id: string;
    full_name: string;
    is_active: boolean;
    calls_today: number;
    positives_today: number;
    won_deals: number;
  }>;
  upcoming_tasks: Array<{
    id: string;
    title: string;
    due_at: string | null;
    priority: string;
    status: string;
    tags?: string[];
  }>;
  by_vertical: Array<{
    name: string;
    rate: number;
    total: number;
    positive: number;
  }>;
}

interface MemberDashboardData {
  role: "admin" | "employee";
  full_name: string;
  daily_call_target: number;
  kpis: {
    calls_today: number;
    positives_today: number;
    callbacks_due: number;
    active_deals: number;
    won_count: number;
    won_revenue: number;
    conversion_rate: number;
  };
  weekly_calls: Array<{
    date: string;
    label: string;
    calls: number;
    positives: number;
  }>;
}

type DashboardData = FounderDashboardData | MemberDashboardData;

export function DashboardClient({ user }: { user: ShellUser }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const cacheKey = `swb_dash_cache_${user.id}`;
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        setData(JSON.parse(cached));
        setLoading(false);
      }
    } catch {
      // ignore storage errors
    }

    fetch("/api/dashboard")
      .then((res) => {
        if (res.status === 401) {
          window.location.href = "/login";
          return null;
        }
        return res.json();
      })
      .then((json) => {
        if (json) {
          setData(json);
          try {
            sessionStorage.setItem(cacheKey, JSON.stringify(json));
          } catch {
            // ignore storage errors
          }
        }
      })
      .finally(() => setLoading(false));
  }, [user.id]);

  const greetingName = user.full_name || "there";

  return (
    <AppShell
      user={user}
      title={`Hello ${greetingName}`}
      subtitle={
        user.role === "founder"
          ? "Founder overview · Team activity & your tasks"
          : "Your daily calling progress & deal pipeline"
      }
      rightSlot={
        <Link
          href={user.role === "founder" ? "/tasks" : "/queue"}
          className="inline-flex items-center gap-1.5 rounded-xl bg-violet-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-800"
        >
          {user.role === "founder" ? (
            <>
              <CheckSquare className="h-3.5 w-3.5" />
              Tasks
            </>
          ) : (
            <>
              <PhoneCall className="h-3.5 w-3.5" />
              Start Calling
            </>
          )}
        </Link>
      }
    >
      {loading || !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="swb-card h-28 animate-pulse bg-paper" />
          ))}
        </div>
      ) : data.role === "founder" ? (
        <div className="space-y-5">
          {/* Founder KPI Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="swb-card p-4">
              <p className="text-xs font-semibold text-muted">Total Leads</p>
              <p className="mt-1 font-mono text-2xl font-bold text-ink">
                {data.kpis.total_leads}
              </p>
              <p className="mt-0.5 text-[11px] text-charcoal">
                {data.kpis.available_leads} ready to call
              </p>
            </div>
            <div className="swb-card p-4">
              <p className="text-xs font-semibold text-muted">Team Calls Today</p>
              <p className="mt-1 font-mono text-2xl font-bold text-violet-700">
                {data.kpis.calls_today}
              </p>
              <p className="mt-0.5 text-[11px] text-mint">
                {data.kpis.positives_today} positive
              </p>
            </div>
            <div className="swb-card p-4">
              <p className="text-xs font-semibold text-muted">Pending Approvals</p>
              <p className="mt-1 font-mono text-2xl font-bold text-warning">
                {data.kpis.pending_approvals}
              </p>
              <Link
                href="/admin"
                className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-violet-700 hover:underline"
              >
                Review queue <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="swb-card p-4">
              <p className="text-xs font-semibold text-muted">Won Revenue</p>
              <p className="mt-1 font-mono text-2xl font-bold text-mint">
                {formatCurrencyINR(data.kpis.won_revenue)}
              </p>
              <p className="mt-0.5 text-[11px] text-charcoal">
                {data.kpis.won_count} approved deals
              </p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Upcoming Founder Tasks */}
            <section className="swb-card min-w-0 overflow-hidden p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
                  <CheckSquare className="h-4 w-4 shrink-0 text-violet-700" />
                  Upcoming Founder Tasks
                </h2>
                <Link
                  href="/tasks"
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-violet-700 hover:underline"
                >
                  Open Tasks <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {data.upcoming_tasks.length === 0 ? (
                <p className="rounded-xl bg-paper px-4 py-6 text-center text-xs text-muted">
                  No pending tasks right now. Enjoy the focus time!
                </p>
              ) : (
                <div className="space-y-2">
                  {data.upcoming_tasks.map((t) => {
                    const overdue =
                      Boolean(t.due_at) &&
                      new Date(t.due_at as string).getTime() < Date.now();
                    return (
                      <Link
                        key={t.id}
                        href="/tasks"
                        className="flex min-w-0 items-start justify-between gap-3 rounded-xl border border-hairline-light bg-paper px-3.5 py-2.5 hover:border-violet-200 hover:bg-lilac/40"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm font-semibold leading-snug text-ink">
                            {t.title}
                          </p>
                          <p
                            className={`mt-1 flex flex-wrap items-center gap-1 text-[11px] ${
                              overdue ? "font-semibold text-danger" : "text-muted"
                            }`}
                          >
                            <Clock className="h-3 w-3 shrink-0" />
                            <span>
                              {t.due_at ? formatDateTimeIST(t.due_at) : "Unscheduled"}
                            </span>
                            {overdue ? <span>· Overdue</span> : null}
                          </p>
                        </div>
                        <span
                          className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            t.priority === "high"
                              ? "bg-danger-bg text-danger border border-danger-border"
                              : t.priority === "medium"
                              ? "bg-lilac text-violet-700 border border-violet-200"
                              : "bg-mint-bg text-mint border border-mint-border"
                          }`}
                        >
                          {t.priority}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Team Today (Employees Only — Founder Excluded) */}
            <section className="swb-card min-w-0 overflow-hidden p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
                  <ShieldCheck className="h-4 w-4 text-violet-700" />
                  Team Today
                </h2>
                <Link
                  href="/admin"
                  className="text-xs font-semibold text-violet-700 hover:underline"
                >
                  Manage Team
                </Link>
              </div>
              {data.team_today.length === 0 ? (
                <p className="rounded-xl bg-paper px-4 py-6 text-center text-xs text-muted">
                  No caller employees added yet. Add employees from Admin Console.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {data.team_today.map((e) => (
                    <div
                      key={e.id}
                      className="flex items-center justify-between rounded-xl bg-paper px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-ink">{e.full_name}</p>
                        <p className="text-[11px] text-muted">
                          {e.is_active ? "Active" : "Inactive"} · {e.won_deals} won deals
                        </p>
                      </div>
                      <div className="text-right font-mono">
                        <p className="font-bold text-violet-700">
                          {e.calls_today} calls
                        </p>
                        <p className="text-[11px] text-mint">
                          {e.positives_today} positive
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Personal KPIs */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="swb-card p-4">
              <p className="text-xs font-semibold text-muted">Calls Today</p>
              <p className="mt-1 font-mono text-2xl font-bold text-violet-700">
                {data.kpis.calls_today}
              </p>
              <p className="mt-0.5 text-[11px] text-charcoal">
                Logged today
              </p>
            </div>
            <div className="swb-card p-4">
              <p className="text-xs font-semibold text-muted">Positives Today</p>
              <p className="mt-1 font-mono text-2xl font-bold text-mint">
                {data.kpis.positives_today}
              </p>
              <p className="mt-0.5 text-[11px] text-charcoal">
                {data.kpis.conversion_rate}% (7-day rate)
              </p>
            </div>
            <div className="swb-card p-4">
              <p className="text-xs font-semibold text-muted">Callbacks Due</p>
              <p className="mt-1 font-mono text-2xl font-bold text-violet-700">
                {data.kpis.callbacks_due}
              </p>
              <Link
                href="/queue"
                className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-violet-700 hover:underline"
              >
                Open Queue <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="swb-card p-4">
              <p className="text-xs font-semibold text-muted">Active Deals</p>
              <p className="mt-1 font-mono text-2xl font-bold text-ink">
                {data.kpis.active_deals}
              </p>
              <Link
                href="/deals"
                className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-violet-700 hover:underline"
              >
                View Deals <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="swb-card p-4">
              <p className="text-xs font-semibold text-muted">Won Deals</p>
              <p className="mt-1 font-mono text-2xl font-bold text-mint">
                {data.kpis.won_count}
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-charcoal">
                {formatCurrencyINR(data.kpis.won_revenue)}
              </p>
            </div>
          </div>

          {/* 7-Day Activity Bar Chart */}
          <section className="swb-card p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
                <TrendingUp className="h-4 w-4 text-violet-700" />
                Last 7 Days Activity
              </h2>
              <span className="text-[11px] text-muted">Calls logged per day</span>
            </div>
            <div className="grid grid-cols-7 gap-2 items-end h-36">
              {(() => {
                const maxVal = Math.max(
                  5,
                  ...data.weekly_calls.map((d) => d.calls)
                );
                return data.weekly_calls.map((day) => {
                  const pct = Math.max(4, Math.round((day.calls / maxVal) * 100));
                  return (
                    <div
                      key={day.date}
                      className="flex h-full flex-col items-center justify-end gap-1.5"
                    >
                      <span className="font-mono text-[10px] font-semibold text-charcoal">
                        {day.calls}
                      </span>
                      <div className="flex w-full max-w-[36px] flex-1 items-end rounded-lg bg-paper p-0.5">
                        <div
                          className="w-full rounded-md bg-violet-600 transition-all"
                          style={{ height: `${pct}%` }}
                          title={`${day.calls} calls, ${day.positives} positive`}
                        />
                      </div>
                      <span className="text-[11px] font-medium text-muted">
                        {day.label}
                      </span>
                    </div>
                  );
                });
              })()}
            </div>
          </section>

          <div className="flex flex-wrap gap-3">
            <Link
              href="/queue"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-violet-700 px-4 py-3 text-sm font-semibold text-white hover:bg-violet-800"
            >
              <PhoneCall className="h-4 w-4" />
              Open Calling Queue
            </Link>
            <Link
              href="/deals"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-hairline bg-surface px-4 py-3 text-sm font-semibold text-ink hover:bg-paper"
            >
              <Handshake className="h-4 w-4" />
              Manage Positive Deals
            </Link>
          </div>
        </div>
      )}
    </AppShell>
  );
}
