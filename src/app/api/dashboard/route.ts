import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getIstDateString } from "@/lib/domain/constants";

export async function GET() {
  const auth = await requireApiUser();
  if (auth.error) return auth.error;

  const supabase = getSupabaseAdmin();
  const user = auth.user;
  const istToday = getIstDateString();
  const todayStartIso = new Date(`${istToday}T00:00:00+05:30`).toISOString();

  const { data: targetSetting } = await supabase
    .from("crm_settings")
    .select("value")
    .eq("key", "daily_call_target")
    .maybeSingle();
  const dailyCallTarget = Math.max(1, Number(targetSetting?.value ?? 50));

  if (user.role === "founder") {
    const [
      { count: totalLeads },
      { count: availableLeads },
      { count: callsToday },
      { data: todayLogs },
      { data: deals },
      { data: employees },
      { data: upcomingTasks },
      { data: verticals },
      { data: leadsBreakdown },
    ] = await Promise.all([
      supabase.from("crm_leads").select("id", { count: "exact", head: true }),
      supabase
        .from("crm_leads")
        .select("id", { count: "exact", head: true })
        .eq("status", "available"),
      supabase
        .from("crm_call_logs")
        .select("id", { count: "exact", head: true })
        .eq("action", "status_update")
        .gte("created_at", todayStartIso),
      supabase
        .from("crm_call_logs")
        .select("user_id, status_after")
        .eq("action", "status_update")
        .gte("created_at", todayStartIso),
      supabase
        .from("crm_deals")
        .select("stage, quoted_amount, advance_amount, owner_id"),
      // Track employees only — exclude Founder!
      supabase
        .from("crm_users")
        .select("id, full_name, is_active, role")
        .eq("role", "employee")
        .order("full_name", { ascending: true }),
      supabase
        .from("crm_tasks")
        .select("id, title, due_at, priority, status, reminder_preset, tags")
        .eq("owner_id", user.id)
        .in("status", ["pending", "in_progress"])
        .order("due_at", { ascending: true, nullsFirst: false })
        .limit(6),
      supabase.from("crm_verticals").select("id, name, rate"),
      supabase.from("crm_leads").select("vertical_id, status").limit(5000),
    ]);

    const employeeIds = new Set((employees ?? []).map((e) => e.id));
    const empLogsToday = (todayLogs ?? []).filter((l) =>
      employeeIds.has(l.user_id)
    );
    const positivesToday = empLogsToday.filter(
      (l) => l.status_after === "positive"
    ).length;

    const empMap = new Map(
      (employees ?? []).map((e) => [
        e.id,
        {
          id: e.id,
          full_name: e.full_name,
          is_active: e.is_active,
          calls_today: 0,
          positives_today: 0,
          won_deals: 0,
        },
      ])
    );

    for (const log of empLogsToday) {
      const row = empMap.get(log.user_id);
      if (row) {
        row.calls_today += 1;
        if (log.status_after === "positive") row.positives_today += 1;
      }
    }

    const wonDeals = (deals ?? []).filter((d) => d.stage === "won");
    for (const d of wonDeals) {
      const row = empMap.get(d.owner_id);
      if (row) row.won_deals += 1;
    }

    const verticalMap = new Map((verticals ?? []).map((v) => [v.id, v]));
    const vertStats = new Map<
      number,
      { name: string; rate: number; total: number; positive: number }
    >();
    for (const l of leadsBreakdown ?? []) {
      if (!l.vertical_id) continue;
      const vDef = verticalMap.get(l.vertical_id);
      const vRow = vertStats.get(l.vertical_id) ?? {
        name: vDef?.name ?? `Vertical ${l.vertical_id}`,
        rate: vDef?.rate ?? 0,
        total: 0,
        positive: 0,
      };
      vRow.total += 1;
      if (l.status === "positive") vRow.positive += 1;
      vertStats.set(l.vertical_id, vRow);
    }

    return NextResponse.json({
      role: "founder",
      full_name: user.full_name,
      daily_call_target: dailyCallTarget,
      kpis: {
        total_leads: totalLeads ?? 0,
        available_leads: availableLeads ?? 0,
        calls_today: callsToday ?? 0,
        positives_today: positivesToday,
        pending_approvals: (deals ?? []).filter(
          (d) => d.stage === "pending_approval"
        ).length,
        won_count: wonDeals.length,
        won_revenue: wonDeals.reduce(
          (s, d) => s + Number(d.quoted_amount ?? 0),
          0
        ),
      },
      team_today: Array.from(empMap.values()).sort(
        (a, b) => b.calls_today - a.calls_today
      ),
      upcoming_tasks: upcomingTasks ?? [],
      by_vertical: Array.from(vertStats.values())
        .sort((a, b) => b.rate - a.rate)
        .slice(0, 6),
    });
  }

  // Personal dashboard for employee or admin
  const sevenDaysAgo = new Date(`${istToday}T00:00:00+05:30`);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

  const [{ data: myLogs }, { data: myDeals }, { data: myCallbacks }] =
    await Promise.all([
      supabase
        .from("crm_call_logs")
        .select("status_after, created_at")
        .eq("user_id", user.id)
        .eq("action", "status_update")
        .gte("created_at", sevenDaysAgo.toISOString()),
      supabase
        .from("crm_deals")
        .select("stage, quoted_amount, advance_amount")
        .eq("owner_id", user.id),
      supabase
        .from("crm_call_logs")
        .select("lead_id")
        .eq("user_id", user.id)
        .eq("status_after", "callback")
        .limit(100),
    ]);

  const weeklyMap = new Map<string, { date: string; label: string; calls: number; positives: number }>();
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(`${istToday}T06:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() - i);
    const key = dt.toISOString().slice(0, 10);
    const label = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      weekday: "short",
    }).format(dt);
    weeklyMap.set(key, { date: key, label, calls: 0, positives: 0 });
  }

  let callsToday = 0;
  let positivesToday = 0;
  let totalWeekCalls = 0;
  let totalWeekPositives = 0;

  for (const log of myLogs ?? []) {
    const dayKey = getIstDateString(new Date(log.created_at));
    const bucket = weeklyMap.get(dayKey);
    if (bucket) {
      bucket.calls += 1;
      if (log.status_after === "positive") bucket.positives += 1;
    }
    totalWeekCalls += 1;
    if (log.status_after === "positive") totalWeekPositives += 1;
    if (dayKey === istToday) {
      callsToday += 1;
      if (log.status_after === "positive") positivesToday += 1;
    }
  }

  const activeDeals = (myDeals ?? []).filter(
    (d) => !["won", "lost"].includes(d.stage)
  ).length;
  const wonDeals = (myDeals ?? []).filter((d) => d.stage === "won");
  const wonRevenue = wonDeals.reduce(
    (s, d) => s + Number(d.quoted_amount ?? 0),
    0
  );

  // Count active callbacks belonging to user
  const cbIds = Array.from(new Set((myCallbacks ?? []).map((c) => c.lead_id)));
  let callbacksDue = 0;
  if (cbIds.length > 0) {
    const { count } = await supabase
      .from("crm_leads")
      .select("id", { count: "exact", head: true })
      .in("id", cbIds)
      .eq("status", "callback");
    callbacksDue = count ?? 0;
  }

  return NextResponse.json({
    role: user.role,
    full_name: user.full_name,
    daily_call_target: dailyCallTarget,
    kpis: {
      calls_today: callsToday,
      positives_today: positivesToday,
      callbacks_due: callbacksDue,
      active_deals: activeDeals,
      won_count: wonDeals.length,
      won_revenue: wonRevenue,
      conversion_rate:
        totalWeekCalls > 0
          ? Math.round((totalWeekPositives / totalWeekCalls) * 100)
          : 0,
    },
    weekly_calls: Array.from(weeklyMap.values()),
  });
}
