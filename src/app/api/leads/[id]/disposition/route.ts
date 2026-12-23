import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminOrFounder, requireApiUser } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { MAX_RETRY_ATTEMPTS } from "@/lib/domain/constants";

const dispositionSchema = z.object({
  status: z.enum([
    "positive",
    "callback",
    "no_response",
    "busy",
    "negative",
    "wrong_number",
    "do_not_call",
  ]),
  remark: z
    .string()
    .trim()
    .min(3, "A remark (at least 3 characters) is required"),
  callback_at: z.string().nullable().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json().catch(() => null);
  const parsed = dispositionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid disposition" },
      { status: 400 }
    );
  }

  const { status, remark, callback_at } = parsed.data;
  if (status === "callback" && !callback_at) {
    return NextResponse.json(
      { error: "Please pick a callback date & time." },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdmin();
  const userId = auth.user.id;

  const { data: lead, error: leadErr } = await supabase
    .from("crm_leads")
    .select("id, locked_by, retry_count, status")
    .eq("id", id)
    .maybeSingle();

  if (leadErr || !lead) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }

  if (lead.locked_by !== userId && !isAdminOrFounder(auth.user.role)) {
    return NextResponse.json(
      { error: "Click Call Now first to assign this lead to you." },
      { status: 409 }
    );
  }

  const now = new Date();
  let dbStatus: string = status;
  let retryCount = lead.retry_count ?? 0;
  let availableAfter: string | null = null;
  let callbackAtIso: string | null = null;

  if (status === "no_response") {
    retryCount += 1;
    if (retryCount >= MAX_RETRY_ATTEMPTS) {
      dbStatus = "unreachable_archived";
    } else {
      dbStatus = "cooldown_no_resp";
      availableAfter = new Date(
        now.getTime() + 48 * 60 * 60 * 1000
      ).toISOString();
    }
  } else if (status === "busy") {
    retryCount += 1;
    if (retryCount >= MAX_RETRY_ATTEMPTS) {
      dbStatus = "unreachable_archived";
    } else {
      dbStatus = "cooldown_busy";
      availableAfter = new Date(
        now.getTime() + 24 * 60 * 60 * 1000
      ).toISOString();
    }
  } else if (status === "callback") {
    const parsedDate = new Date(callback_at as string);
    if (Number.isNaN(parsedDate.getTime())) {
      return NextResponse.json(
        { error: "Invalid callback date/time" },
        { status: 400 }
      );
    }
    callbackAtIso = parsedDate.toISOString();
  }

  const { error: updateErr } = await supabase
    .from("crm_leads")
    .update({
      status: dbStatus,
      retry_count: retryCount,
      available_after: availableAfter,
      callback_at: callbackAtIso,
      locked_by: null,
      locked_at: null,
      last_called_at: now.toISOString(),
      last_remark: remark,
      updated_at: now.toISOString(),
    })
    .eq("id", id);

  if (updateErr) {
    return NextResponse.json(
      { error: `Failed to save status: ${updateErr.message}` },
      { status: 500 }
    );
  }

  // Remove from active batch now that it has been called
  await supabase
    .from("crm_user_batches")
    .delete()
    .eq("lead_id", id);

  // Append immutable audit log
  await supabase.from("crm_call_logs").insert({
    lead_id: id,
    user_id: userId,
    action: "status_update",
    status_after: status,
    remark,
    callback_at: callbackAtIso,
  });

  // If positive, move to Deals pipeline
  let dealId: string | null = null;
  if (status === "positive") {
    const { data: deal } = await supabase
      .from("crm_deals")
      .upsert(
        {
          lead_id: id,
          owner_id: userId,
          stage: "new_positive",
          next_followup_at: new Date(
            now.getTime() + 24 * 60 * 60 * 1000
          ).toISOString(),
          updated_at: now.toISOString(),
        },
        { onConflict: "lead_id" }
      )
      .select("id")
      .single();

    if (deal?.id) {
      dealId = deal.id;
      await supabase.from("crm_deal_notes").insert({
        deal_id: deal.id,
        author_id: userId,
        note: `Initial positive call remark: ${remark}`,
        note_type: "stage_change",
      });
    }
  }

  return NextResponse.json({
    ok: true,
    status: dbStatus,
    retry_count: retryCount,
    deal_id: dealId,
  });
}
