import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminOrFounder, requireApiUser } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";

const updateDealSchema = z.object({
  stage: z
    .enum([
      "new_positive",
      "follow_up",
      "proposal_sent",
      "negotiation",
      "pending_approval",
      "lost",
    ])
    .optional(),
  service_package: z.string().trim().max(120).nullable().optional(),
  quoted_amount: z.number().nonnegative().nullable().optional(),
  advance_amount: z.number().nonnegative().nullable().optional(),
  next_followup_at: z.string().nullable().optional(),
  lost_reason: z.string().trim().max(500).nullable().optional(),
  owner_id: z.string().uuid().optional(),
  note: z.string().trim().max(1000).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json().catch(() => null);
  const parsed = updateDealSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid deal update" },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdmin();
  const { data: existing } = await supabase
    .from("crm_deals")
    .select("id, owner_id, stage")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Deal not found" }, { status: 404 });
  }

  if (existing.owner_id !== auth.user.id && !isAdminOrFounder(auth.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (existing.stage === "won" && !isAdminOrFounder(auth.user.role)) {
    return NextResponse.json(
      { error: "Approved deals can only be edited by Admin." },
      { status: 403 }
    );
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (parsed.data.stage) updates.stage = parsed.data.stage;
  if (parsed.data.service_package !== undefined) {
    updates.service_package = parsed.data.service_package;
  }
  if (parsed.data.quoted_amount !== undefined) {
    updates.quoted_amount = parsed.data.quoted_amount;
  }
  if (parsed.data.advance_amount !== undefined) {
    updates.advance_amount = parsed.data.advance_amount;
  }
  if (parsed.data.next_followup_at !== undefined) {
    updates.next_followup_at = parsed.data.next_followup_at
      ? new Date(parsed.data.next_followup_at).toISOString()
      : null;
  }
  if (parsed.data.lost_reason !== undefined) {
    updates.lost_reason = parsed.data.lost_reason;
  }
  if (parsed.data.owner_id && isAdminOrFounder(auth.user.role)) {
    updates.owner_id = parsed.data.owner_id;
  }

  const { data: updated, error } = await supabase
    .from("crm_deals")
    .update(updates)
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return NextResponse.json(
      { error: `Failed to update deal: ${error.message}` },
      { status: 500 }
    );
  }

  if (parsed.data.note) {
    await supabase.from("crm_deal_notes").insert({
      deal_id: id,
      author_id: auth.user.id,
      note: parsed.data.note,
      note_type: parsed.data.stage ? "stage_change" : "note",
    });
  } else if (parsed.data.stage && parsed.data.stage !== existing.stage) {
    await supabase.from("crm_deal_notes").insert({
      deal_id: id,
      author_id: auth.user.id,
      note: `Moved stage from ${existing.stage.replaceAll("_", " ")} to ${parsed.data.stage.replaceAll("_", " ")}.`,
      note_type: "stage_change",
    });
  }

  return NextResponse.json({ ok: true, deal: updated });
}
