"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Sparkles,
  CheckCircle2,
  Circle,
  Lock,
  Trophy,
  Rocket,
  Code2,
  Megaphone,
  Dumbbell,
} from "lucide-react";
import { AppShell, type ShellUser } from "@/components/AppShell";

type PillarId =
  | "all"
  | "milestones"
  | "ventures"
  | "engineering"
  | "content"
  | "health_leverage";

interface FounderGoal {
  id: string;
  pillar: Exclude<PillarId, "all">;
  title: string;
  subtitle: string;
  motivation: string;
  done: boolean;
  progress: number;
}

const PILLARS: Array<{
  id: Exclude<PillarId, "all">;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  tagline: string;
}> = [
  {
    id: "milestones",
    label: "Milestones & Rewards",
    icon: Trophy,
    tagline: "Earned proof of the work.",
  },
  {
    id: "ventures",
    label: "Products & Ventures",
    icon: Rocket,
    tagline: "Build assets, brands & equity.",
  },
  {
    id: "engineering",
    label: "Engineering Mastery",
    icon: Code2,
    tagline: "Depth creates an unfair advantage.",
  },
  {
    id: "content",
    label: "Content, Brand & Network",
    icon: Megaphone,
    tagline: "Show up, ship loud, compound trust.",
  },
  {
    id: "health_leverage",
    label: "Health & Leverage",
    icon: Dumbbell,
    tagline: "Strong body. Sharp delegation.",
  },
];

export function GoalsClient({ user }: { user: ShellUser }) {
  const [goals, setGoals] = useState<FounderGoal[]>([]);
  const [pillarFilter, setPillarFilter] = useState<PillarId>("all");
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/goals")
      .then((res) => {
        if (res.status === 401) {
          window.location.href = "/login";
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (data?.goals) setGoals(data.goals);
      })
      .finally(() => setLoading(false));
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  async function persistGoals(next: FounderGoal[]) {
    setGoals(next);
    await fetch("/api/goals", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ goals: next }),
    });
  }

  function toggleGoalDone(id: string) {
    const next = goals.map((g) =>
      g.id === id
        ? { ...g, done: !g.done, progress: !g.done ? 100 : g.progress === 100 ? 0 : g.progress }
        : g
    );
    const updated = next.find((g) => g.id === id);
    showToast(updated?.done ? "Goal achieved! Keep going, Om." : "Moved back to active.");
    persistGoals(next);
  }

  function updateProgress(id: string, value: number) {
    const next = goals.map((g) =>
      g.id === id ? { ...g, progress: value, done: value === 100 } : g
    );
    persistGoals(next);
  }

  const completedCount = useMemo(() => goals.filter((g) => g.done).length, [goals]);
  const avgProgress = useMemo(() => {
    if (goals.length === 0) return 0;
    const sum = goals.reduce((acc, g) => acc + (g.done ? 100 : g.progress), 0);
    return Math.round(sum / goals.length);
  }, [goals]);

  const visiblePillars = PILLARS.filter(
    (p) => pillarFilter === "all" || p.id === pillarFilter
  );

  return (
    <AppShell
      user={user}
      title="2027 Vision & Goals"
      subtitle="Private Founder roadmap · Visible only to Om Thakur"
      rightSlot={
        <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-lilac px-3 py-1.5 font-mono text-[10px] font-bold uppercase text-violet-700">
          <Lock className="h-3 w-3" />
          Founder Only
        </span>
      }
    >
      {toast && (
        <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-alabaster shadow-lg lg:bottom-6">
          {toast}
        </div>
      )}

      {/* Hero Motivation Banner */}
      <section className="relative mb-6 overflow-hidden rounded-3xl border border-ink-elevated bg-ink p-6 sm:p-8 text-alabaster shadow-xl">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(124, 58, 237, 0.35) 0%, rgba(147, 51, 234, 0.1) 48%, transparent 72%)",
          }}
        />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/30 bg-violet-500/15 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-violet-300">
              <Sparkles className="h-3 w-3" />
              2027 · Private Founder Manifesto
            </span>
            <h2 className="mt-3 font-serif text-3xl sm:text-4xl leading-tight tracking-tight">
              Build louder. Master the craft.{" "}
              <span className="italic text-violet-400">Own everything.</span>
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-alabaster/75">
              Zero shortcuts, zero excuses. Every venture shipped, every skill
              sharpened, and every rep completed brings 2027 into focus.
            </p>
          </div>

          <div className="shrink-0 rounded-2xl border border-violet-400/20 bg-ink-elevated px-5 py-4 sm:min-w-[190px]">
            <p className="font-mono text-[10px] uppercase tracking-wider text-violet-300">
              Year Progress
            </p>
            <p className="mt-1 font-mono text-3xl font-bold text-alabaster">
              {avgProgress}%
            </p>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-violet-500 transition-all duration-300"
                style={{ width: `${avgProgress}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-alabaster/65">
              {completedCount} of {goals.length} goals achieved
            </p>
          </div>
        </div>
      </section>

      {/* Pillar Filter Chips */}
      <div className="no-scrollbar mb-6 flex gap-1.5 overflow-x-auto pb-1">
        <button
          onClick={() => setPillarFilter("all")}
          className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
            pillarFilter === "all"
              ? "border-violet-600 bg-violet-700 text-white"
              : "border-hairline bg-surface text-charcoal hover:bg-paper"
          }`}
        >
          All Pillars ({goals.length})
        </button>
        {PILLARS.map((p) => {
          const count = goals.filter((g) => g.pillar === p.id).length;
          return (
            <button
              key={p.id}
              onClick={() => setPillarFilter(p.id)}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                pillarFilter === p.id
                  ? "border-violet-600 bg-violet-700 text-white"
                  : "border-hairline bg-surface text-charcoal hover:bg-paper"
              }`}
            >
              {p.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Pillars Grid */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="swb-card h-36 animate-pulse bg-paper" />
          ))}
        </div>
      ) : (
        <div className="space-y-7">
          {visiblePillars.map((pillar) => {
            const Icon = pillar.icon;
            const items = goals.filter((g) => g.pillar === pillar.id);
            if (items.length === 0) return null;

            return (
              <section key={pillar.id} className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-violet-200 bg-lilac text-violet-700">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-ink">
                      {pillar.label}
                    </h3>
                    <p className="text-xs text-muted">{pillar.tagline}</p>
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  {items.map((goal) => (
                    <article
                      key={goal.id}
                      className={`swb-card flex flex-col justify-between p-4 sm:p-5 ${
                        goal.done ? "border-mint-border bg-mint-bg/40" : ""
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => toggleGoalDone(goal.id)}
                          className="mt-0.5 shrink-0 text-violet-700"
                          title={goal.done ? "Mark active" : "Mark achieved"}
                        >
                          {goal.done ? (
                            <CheckCircle2 className="h-5 w-5 text-mint" />
                          ) : (
                            <Circle className="h-5 w-5 text-muted hover:text-violet-700" />
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <h4
                            className={`break-words text-sm font-bold leading-snug ${
                              goal.done ? "line-through text-muted" : "text-ink"
                            }`}
                          >
                            {goal.title}
                          </h4>
                          <p className="mt-1 text-xs leading-relaxed text-charcoal">
                            {goal.subtitle}
                          </p>
                          <p className="mt-2 rounded-lg border border-hairline-light bg-paper px-2.5 py-1.5 text-[11px] italic text-violet-800">
                            &ldquo;{goal.motivation}&rdquo;
                          </p>
                        </div>
                      </div>

                      <div className="mt-3.5 border-t border-hairline-light pt-3">
                        <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-muted">
                          <span>Progress</span>
                          <span className="font-mono text-violet-700">
                            {goal.done ? 100 : goal.progress}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={goal.done ? 100 : goal.progress}
                          onChange={(e) =>
                            updateProgress(goal.id, Number(e.target.value))
                          }
                          className="h-1.5 w-full cursor-pointer accent-violet-600"
                        />
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
