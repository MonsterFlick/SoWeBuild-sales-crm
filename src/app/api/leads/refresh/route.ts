import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminOrFounder, requireApiUser } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getIstDateString, MAX_DAILY_REFRESHES } from "@/lib/domain/constants";
import { fillUserBatch } from "@/lib/leads/batch";

const refreshSchema = z.object({
  city: z.string().nullable().optional(),
  vertical_id: z.number().int().positive().nullable().optional(),
  without_website: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireApiUser();
  if (auth.error) return auth.error;

  try {
    const body = await req.json().catch(() => ({}));
    const parsed = refreshSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid refresh filters" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const userId = auth.user.id;
    const istDate = getIstDateString();

    // Enforce KYC gate if enabled
    const { data: kycSetting } = await supabase
      .from("crm_settings")
      .select("value")
      .eq("key", "require_kyc_before_calling")
      .maybeSingle();
    if (
      Boolean(kycSetting?.value) &&
      !isAdminOrFounder(auth.user.role) &&
      !auth.user.profile_locked
    ) {
      return NextResponse.json(
        { error: "Complete and lock your profile KYC before loading leads." },
        { status: 403 }
      );
    }

    // Check daily IST refresh quota
    const { count: usedCount } = await supabase
      .from("crm_refresh_logs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("ist_date", istDate);

    const used = usedCount ?? 0;
    if (used >= MAX_DAILY_REFRESHES) {
      return NextResponse.json(
        {
          error: `Daily refresh limit reached (${MAX_DAILY_REFRESHES}/${MAX_DAILY_REFRESHES}). Resets at 12:00 AM IST.`,
          refreshes_used_today: used,
          refreshes_remaining: 0,
        },
        { status: 429 }
      );
    }

    // Keep any lead currently locked by this user, drop only uncalled batch rows
    const { data: lockedRows } = await supabase
      .from("crm_leads")
      .select("id")
      .eq("locked_by", userId);
    const lockedIds = new Set((lockedRows ?? []).map((r) => r.id));

    const { data: currentBatch } = await supabase
      .from("crm_user_batches")
      .select("lead_id")
      .eq("user_id", userId);

    const removableIds = (currentBatch ?? [])
      .map((b) => b.lead_id)
      .filter((id) => !lockedIds.has(id));

    if (removableIds.length > 0) {
      await supabase
        .from("crm_user_batches")
        .delete()
        .eq("user_id", userId)
        .in("lead_id", removableIds);
    }

    const loadedCount = await fillUserBatch(userId, {
      city: parsed.data.city ?? null,
      vertical_id: parsed.data.vertical_id ?? null,
      without_website: parsed.data.without_website ?? false,
    });

    await supabase.from("crm_refresh_logs").insert({
      user_id: userId,
      ist_date: istDate,
      filters: parsed.data,
      loaded_count: loadedCount,
    });

    return NextResponse.json({
      ok: true,
      loaded_count: loadedCount,
      refreshes_used_today: used + 1,
      refreshes_remaining: Math.max(0, MAX_DAILY_REFRESHES - (used + 1)),
    });
  } catch (err) {
    console.error("Refresh batch error:", err);
    return NextResponse.json(
      { error: "Failed to refresh lead batch" },
      { status: 500 }
    );
  }
}
