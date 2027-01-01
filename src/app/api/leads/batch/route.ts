import { NextRequest, NextResponse } from "next/server";
import { isAdminOrFounder, requireApiUser } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";

const DEFAULT_PAGE_SIZE = 24;
const MAX_PAGE_SIZE = 50;
const FACET_TTL_MS = 5 * 60 * 1000;

let cachedFacets: {
  expiresAt: number;
  cities: string[];
  verticals: Array<{ id: number; slug: string; name: string; rate: number }>;
  requireKyc: boolean;
  whatsappTemplates: unknown;
} | null = null;

const KNOWN_CITIES = [
  "Dombivli",
  "Kalyan",
  "Mumbai",
  "Navi Mumbai",
  "Pune",
  "Thane",
  "Nashik",
  "Nagpur",
  "Surat",
  "Ahmedabad",
  "Bengaluru",
  "Hyderabad",
  "Delhi",
  "Jaipur",
  "Indore",
  "Vadodara",
  "Goa",
];

async function getFacets(supabase: ReturnType<typeof getSupabaseAdmin>) {
  if (cachedFacets && Date.now() < cachedFacets.expiresAt) {
    return cachedFacets;
  }
  const [{ data: settingsRows }, { data: verticals }, cityChecks] =
    await Promise.all([
      supabase.from("crm_settings").select("key, value"),
      supabase
        .from("crm_verticals")
        .select("id, slug, name, rate")
        .order("rate", { ascending: false }),
      Promise.all(
        KNOWN_CITIES.map(async (city) => {
          const { count } = await supabase
            .from("crm_leads")
            .select("id", { count: "exact", head: true })
            .eq("city", city);
          return (count ?? 0) > 0 ? city : null;
        })
      ),
    ]);

  const settingsMap = new Map((settingsRows ?? []).map((s) => [s.key, s.value]));
  const cities = cityChecks
    .filter((c): c is string => Boolean(c))
    .sort((a, b) => a.localeCompare(b));

  cachedFacets = {
    expiresAt: Date.now() + FACET_TTL_MS,
    cities,
    verticals: verticals ?? [],
    requireKyc: Boolean(settingsMap.get("require_kyc_before_calling")),
    whatsappTemplates: settingsMap.get("whatsapp_templates") ?? [],
  };
  return cachedFacets;
}

export async function GET(req: NextRequest) {
  const auth = await requireApiUser();
  if (auth.error) return auth.error;

  const supabase = getSupabaseAdmin();
  const userId = auth.user.id;
  const searchParams = req.nextUrl.searchParams;

  const city = searchParams.get("city");
  const verticalIdParam = searchParams.get("vertical_id");
  const verticalId =
    verticalIdParam && verticalIdParam !== "all" ? Number(verticalIdParam) : null;
  const withoutWebsiteParam = searchParams.get("without_website");
  // Default to true (show only businesses without a website)
  const withoutWebsite = withoutWebsiteParam !== "false";
  const q = searchParams.get("q")?.trim() ?? "";

  const page = Math.max(1, Number(searchParams.get("page") || 1));
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(6, Number(searchParams.get("page_size") || DEFAULT_PAGE_SIZE))
  );
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  // Load cached facets (settings, verticals, cities — refreshed every 5 min)
  const facets = await getFacets(supabase);
  const kycBlocked =
    facets.requireKyc &&
    !isAdminOrFounder(auth.user.role) &&
    !auth.user.profile_locked;

  // Locked (claimed but unlogged) leads assigned to current caller
  const { data: lockedLeads } = await supabase
    .from("crm_leads")
    .select(
      "id, name, description, rating, reviews, website, has_website, main_category, address, city, vertical_id, workday_timing, is_temporarily_closed, is_spending_on_ads, maps_link, status, retry_count, phone_raw, phone_normalized, locked_at, last_remark, callback_at"
    )
    .eq("locked_by", userId)
    .order("locked_at", { ascending: false });

  const verticals = facets.verticals;
  const verticalMap = new Map(verticals.map((v) => [v.id, v]));
  const cities = facets.cities;

  let leads: Array<Record<string, unknown>> = [];
  let totalCount = 0;

  if (!kycBlocked) {
    const nowIso = new Date().toISOString();

    // IMPORTANT: Never select phone_raw / phone_normalized in the queue list!
    let query = supabase
      .from("crm_leads")
      .select(
        "id, name, description, rating, reviews, website, has_website, main_category, address, city, vertical_id, workday_timing, is_temporarily_closed, is_spending_on_ads, maps_link, status, retry_count, locked_by, last_remark, callback_at",
        { count: "exact" }
      )
      .or(`locked_by.is.null,locked_by.eq.${userId}`)
      .or(
        `status.eq.available,and(status.in.(cooldown_no_resp,cooldown_busy),available_after.lte.${nowIso})`
      );

    if (city && city !== "all") {
      query = query.eq("city", city);
    }
    if (verticalId && Number.isFinite(verticalId)) {
      query = query.eq("vertical_id", verticalId);
    }
    if (withoutWebsite) {
      query = query.eq("has_website", false);
    }
    if (q) {
      const safe = q.replace(/[%_,()]/g, " ").trim();
      if (safe) {
        query = query.or(
          `name.ilike.%${safe}%,main_category.ilike.%${safe}%,address.ilike.%${safe}%`
        );
      }
    }

    // Order by vertical_id priority is handled via reviews DESC for high-signal leads first
    const { data: pageRows, count, error } = await query
      .order("reviews", { ascending: false, nullsFirst: false })
      .order("rating", { ascending: false, nullsFirst: false })
      .range(from, to);

    if (error) {
      console.error("Queue fetch error:", error);
      return NextResponse.json(
        { error: "Failed to load leads" },
        { status: 500 }
      );
    }

    totalCount = count ?? 0;
    leads = (pageRows ?? []).map((l) => ({
      ...l,
      vertical: l.vertical_id ? verticalMap.get(l.vertical_id) ?? null : null,
      is_locked_by_me: l.locked_by === userId,
    }));
  }

  // Caller's scheduled callbacks
  const { data: callbackLogs } = await supabase
    .from("crm_call_logs")
    .select("lead_id")
    .eq("user_id", userId)
    .eq("status_after", "callback")
    .limit(100);

  const callbackLeadIds = Array.from(
    new Set((callbackLogs ?? []).map((c) => c.lead_id))
  );
  let callbacks: Array<Record<string, unknown>> = [];
  if (callbackLeadIds.length > 0) {
    const { data: cbLeads } = await supabase
      .from("crm_leads")
      .select(
        "id, name, rating, reviews, website, has_website, main_category, address, city, vertical_id, workday_timing, is_temporarily_closed, is_spending_on_ads, maps_link, status, last_remark, callback_at"
      )
      .in("id", callbackLeadIds)
      .eq("status", "callback")
      .order("callback_at", { ascending: true });
    callbacks = (cbLeads ?? []).map((l) => ({
      ...l,
      vertical: l.vertical_id ? verticalMap.get(l.vertical_id) ?? null : null,
    }));
  }

  return NextResponse.json({
    kyc_blocked: kycBlocked,
    locked_leads: (lockedLeads ?? []).map((l) => ({
      ...l,
      vertical: l.vertical_id ? verticalMap.get(l.vertical_id) ?? null : null,
    })),
    leads,
    callbacks,
    pagination: {
      page,
      page_size: pageSize,
      total: totalCount,
      total_pages: Math.max(1, Math.ceil(totalCount / pageSize)),
    },
    verticals: verticals.map(({ id, slug, name }) => ({ id, slug, name })),
    cities,
    whatsapp_templates: facets.whatsappTemplates,
  });
}
