import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminOrFounder, requireApiUser } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";

const noteSchema = z.object({
  note: z.string().trim().min(2, "Enter a note"),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json().catch(() => null);
  const parsed = noteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid note" },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdmin();
  const { data: deal } = await supabase
    .from("crm_deals")
    .select("id, owner_id")
    .eq("id", id)
    .maybeSingle();

  if (!deal) {
    return NextResponse.json({ error: "Deal not found" }, { status: 404 });
  }
  if (deal.owner_id !== auth.user.id && !isAdminOrFounder(auth.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data: note, error } = await supabase
    .from("crm_deal_notes")
    .insert({
      deal_id: id,
      author_id: auth.user.id,
      note: parsed.data.note,
      note_type: "note",
    })
    .select("id, note, note_type, created_at")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await supabase
    .from("crm_deals")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", id);

  return NextResponse.json({ ok: true, note });
}
