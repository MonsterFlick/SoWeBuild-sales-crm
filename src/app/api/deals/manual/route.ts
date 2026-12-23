import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { normalizeIndianPhone } from "@/lib/domain/phone";

const manualDealSchema = z.object({
  business_name: z.string().trim().min(2, "Enter business / client name").max(200),
  phone: z.string().trim().min(10, "Enter a valid phone number"),
  city: z.string().trim().min(2, "Enter city").max(80),
  vertical_id: z.number().int().positive().nullable().optional(),
  website: z.string().trim().max(300).nullable().optional(),
  stage: z
    .enum([
      "new_positive",
      "follow_up",
      "proposal_sent",
      "negotiation",
      "pending_approval",
    ])
    .default("new_positive"),
  service_package: z.string().trim().max(120).nullable().optional(),
  quoted_amount: z.number().nonnegative().nullable().optional(),
  advance_amount: z.number().nonnegative().nullable().optional(),
  next_followup_at: z.string().nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireApiUser();
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = manualDealSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid deal data" },
      { status: 400 }
    );
  }

  const phoneNorm = normalizeIndianPhone(parsed.data.phone);
  if (!phoneNorm) {
    return NextResponse.json(
      { error: "Please enter a valid 10-digit Indian phone number." },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdmin();
  const nowIso = new Date().toISOString();
  const cleanWebsite = parsed.data.website?.trim() || null;

  // Reuse existing lead if this phone number is already in crm_leads
  const { data: existingLead } = await supabase
    .from("crm_leads")
    .select("id")
    .eq("phone_normalized", phoneNorm)
    .maybeSingle();

  let leadId = existingLead?.id ?? null;

  if (!leadId) {
    const { data: createdLead, error: leadErr } = await supabase
      .from("crm_leads")
      .insert({
        name: parsed.data.business_name,
        phone_raw: parsed.data.phone,
        phone_normalized: phoneNorm,
        city: parsed.data.city,
        vertical_id: parsed.data.vertical_id ?? null,
        website: cleanWebsite,
        has_website: Boolean(cleanWebsite),
        status: "positive",
        last_called_at: nowIso,
        last_remark: parsed.data.note || "Manually added deal",
      })
      .select("id")
      .single();

    if (leadErr || !createdLead) {
      return NextResponse.json(
        { error: leadErr?.message || "Failed to save lead record" },
        { status: 500 }
      );
    }
    leadId = createdLead.id;
  } else {
    // Check if deal already exists for this lead
    const { data: existingDeal } = await supabase
      .from("crm_deals")
      .select("id")
      .eq("lead_id", leadId)
      .maybeSingle();
    if (existingDeal) {
      return NextResponse.json(
        { error: "A deal already exists for this phone number." },
        { status: 409 }
      );
    }
  }

  const { data: deal, error: dealErr } = await supabase
    .from("crm_deals")
    .insert({
      lead_id: leadId,
      owner_id: auth.user.id,
      stage: parsed.data.stage,
      service_package: parsed.data.service_package || null,
      quoted_amount: parsed.data.quoted_amount ?? null,
      advance_amount: parsed.data.advance_amount ?? null,
      next_followup_at: parsed.data.next_followup_at
        ? new Date(parsed.data.next_followup_at).toISOString()
        : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      updated_at: nowIso,
    })
    .select("id")
    .single();

  if (dealErr || !deal) {
    return NextResponse.json(
      { error: dealErr?.message || "Failed to create deal" },
      { status: 500 }
    );
  }

  await supabase.from("crm_deal_notes").insert({
    deal_id: deal.id,
    author_id: auth.user.id,
    note: parsed.data.note?.trim() || "Manually added client/deal.",
    note_type: "stage_change",
  });

  return NextResponse.json({ ok: true, deal_id: deal.id }, { status: 201 });
}
