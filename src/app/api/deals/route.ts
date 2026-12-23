import { NextRequest, NextResponse } from "next/server";
import { isAdminOrFounder, requireApiUser } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export async function GET(req: NextRequest) {
  const auth = await requireApiUser();
  if (auth.error) return auth.error;

  const supabase = getSupabaseAdmin();
  const stage = req.nextUrl.searchParams.get("stage");
  const ownerId = req.nextUrl.searchParams.get("owner_id");

  let query = supabase
    .from("crm_deals")
    .select(
      `
      id,
      lead_id,
      owner_id,
      stage,
      service_package,
      quoted_amount,
      advance_amount,
      next_followup_at,
      approved_by,
      approved_at,
      admin_note,
      lost_reason,
      created_at,
      updated_at,
      lead:crm_leads (
        id,
        name,
        phone_raw,
        phone_normalized,
        city,
        main_category,
        website,
        has_website,
        rating,
        reviews,
        address,
        maps_link,
        last_remark,
        vertical:crm_verticals (id, name, rate)
      ),
      owner:crm_users!crm_deals_owner_id_fkey (id, full_name, email)
      `
    )
    .order("updated_at", { ascending: false });

  // Employees see only their own positive deals; Admin & Founder see all
  if (!isAdminOrFounder(auth.user.role)) {
    query = query.eq("owner_id", auth.user.id);
  } else if (ownerId && ownerId !== "all") {
    query = query.eq("owner_id", ownerId);
  }

  if (stage && stage !== "all") {
    if (stage === "followup_due") {
      const endOfToday = new Date();
      endOfToday.setHours(23, 59, 59, 999);
      query = query
        .not("stage", "in", "(won,lost,pending_approval)")
        .lte("next_followup_at", endOfToday.toISOString());
    } else {
      query = query.eq("stage", stage);
    }
  }

  const { data: deals, error } = await query;
  if (error) {
    return NextResponse.json(
      { error: `Failed to fetch deals: ${error.message}` },
      { status: 500 }
    );
  }

  const dealIds = (deals ?? []).map((d) => d.id);
  let notesByDeal = new Map<string, Array<Record<string, unknown>>>();

  if (dealIds.length > 0) {
    const { data: notes } = await supabase
      .from("crm_deal_notes")
      .select(
        "id, deal_id, note, note_type, created_at, author:crm_users (full_name)"
      )
      .in("deal_id", dealIds)
      .order("created_at", { ascending: false });

    notesByDeal = new Map();
    for (const n of notes ?? []) {
      const list = notesByDeal.get(n.deal_id) ?? [];
      list.push(n);
      notesByDeal.set(n.deal_id, list);
    }
  }

  const [{ data: waSetting }, { data: verticals }] = await Promise.all([
    supabase
      .from("crm_settings")
      .select("value")
      .eq("key", "whatsapp_templates")
      .maybeSingle(),
    supabase
      .from("crm_verticals")
      .select("id, name")
      .order("rate", { ascending: false }),
  ]);

  return NextResponse.json({
    deals: (deals ?? []).map((d) => ({
      ...d,
      notes: notesByDeal.get(d.id) ?? [],
    })),
    verticals: verticals ?? [],
    whatsapp_templates: waSetting?.value ?? [],
  });
}
