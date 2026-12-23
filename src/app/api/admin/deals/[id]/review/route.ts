import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";

const reviewSchema = z.object({
  decision: z.enum(["approve", "return"]),
  admin_note: z.string().trim().max(500).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAdmin();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json().catch(() => null);
  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid review payload" }, { status: 400 });
  }

  if (parsed.data.decision === "return" && !parsed.data.admin_note?.trim()) {
    return NextResponse.json(
      { error: "Add a short reason when returning a deal." },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdmin();
  const nextStage =
    parsed.data.decision === "approve" ? "won" : "negotiation";

  const { data: deal, error } = await supabase
    .from("crm_deals")
    .update({
      stage: nextStage,
      approved_by: parsed.data.decision === "approve" ? auth.user.id : null,
      approved_at:
        parsed.data.decision === "approve" ? new Date().toISOString() : null,
      admin_note: parsed.data.admin_note || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await supabase.from("crm_deal_notes").insert({
    deal_id: id,
    author_id: auth.user.id,
    note:
      parsed.data.decision === "approve"
        ? `Admin approved deal${parsed.data.admin_note ? `: ${parsed.data.admin_note}` : "."}`
        : `Admin returned deal for revision: ${parsed.data.admin_note}`,
    note_type: "admin_review",
  });

  return NextResponse.json({ ok: true, deal });
}
