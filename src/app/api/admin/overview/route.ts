import { NextResponse } from "next/server";
import { requireApiAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getIstDateString } from "@/lib/domain/constants";

export async function GET() {
  const auth = await requireApiAdmin();
  if (auth.error) return auth.error;

  const supabase = getSupabaseAdmin();
  const istToday = getIstDateString();
  const todayStartIso = new Date(`${istToday}T00:00:00+05:30`).toISOString();

  const [
    { count: totalLeads },
    { count: availableLeads },
    { count: noWebsiteLeads },
    { count: callsToday },
    { data: todayLogs },
    { data: deals },
    { data: employees },
    { data: leadsBreakdown },
    { data: verticals },
  ] = await Promise.all([
    supabase.from("crm_leads").select("id", { count: "exact", head: true }),
    supabase
      .from("crm_leads")
      .select("id", { count: "exact", head: true })
      .eq("status", "available"),
    supabase
      .from("crm_leads")
      .select("id", { count: "exact", head: true })
      .eq("has_website", false),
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
    supabase
      .from("crm_users")
      .select("id, full_name, is_active, role")
      .eq("role", "employee")
      .order("full_name", { ascending: true }),
    supabase
      .from("crm_leads")
      .select("city, vertical_id, status")
      .limit(5000),
    supabase.from("crm_verticals").select("id, name, rate"),
  ]);

  const positivesToday = (todayLogs ?? []).filter(
    (l) => l.status_after === "positive"
  ).length;
  const positiveRate =
    (callsToday ?? 0) > 0
      ? Math.round((positivesToday / (callsToday ?? 1)) * 100)
      : 0;

  const pendingApprovals = (deals ?? []).filter(
    (d) => d.stage === "pending_approval"
  ).length;
  const wonDeals = (deals ?? []).filter((d) => d.stage === "won");
  const wonRevenue = wonDeals.reduce(
    (sum, d) => sum + Number(d.quoted_amount ?? 0),
    0
  );
  const advanceCollected = wonDeals.reduce(
    (sum, d) => sum + Number(d.advance_amount ?? 0),
    0
  );

  // Per-employee today stats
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
  for (const log of todayLogs ?? []) {
    const row = empMap.get(log.user_id);
    if (row) {
      row.calls_today += 1;
      if (log.status_after === "positive") row.positives_today += 1;
    }
  }
  for (const d of wonDeals) {
    const row = empMap.get(d.owner_id);
    if (row) row.won_deals += 1;
  }

  // City & vertical conversion breakdown
  const verticalMap = new Map((verticals ?? []).map((v) => [v.id, v]));
  const cityStats = new Map<string, { city: string; total: number; positive: number; available: number }>();
  const vertStats = new Map<number, { name: string; rate: number; total: number; positive: number }>();

  for (const l of leadsBreakdown ?? []) {
    const c = l.city || "Unknown";
    const cRow = cityStats.get(c) ?? { city: c, total: 0, positive: 0, available: 0 };
    cRow.total += 1;
    if (l.status === "positive") cRow.positive += 1;
    if (l.status === "available") cRow.available += 1;
    cityStats.set(c, cRow);

    if (l.vertical_id) {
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
  }

  return NextResponse.json({
    kpis: {
      total_leads: totalLeads ?? 0,
      available_leads: availableLeads ?? 0,
      no_website_leads: noWebsiteLeads ?? 0,
      calls_today: callsToday ?? 0,
      positives_today: positivesToday,
      positive_rate: positiveRate,
      pending_approvals: pendingApprovals,
      won_count: wonDeals.length,
      won_revenue: wonRevenue,
      advance_collected: advanceCollected,
    },
    employees: Array.from(empMap.values()).sort(
      (a, b) => b.calls_today - a.calls_today
    ),
    by_city: Array.from(cityStats.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 12),
    by_vertical: Array.from(vertStats.values()).sort((a, b) => b.rate - a.rate),
  });
}
