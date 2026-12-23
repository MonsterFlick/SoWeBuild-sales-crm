import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getIstDateString, MAX_DAILY_REFRESHES } from "@/lib/domain/constants";
import { DEFAULT_WHATSAPP_TEMPLATES } from "@/lib/domain/whatsapp";

export async function GET() {
  const auth = await requireApiUser();
  if (auth.error) return auth.error;

  const supabase = getSupabaseAdmin();
  const istDate = getIstDateString();

  const [{ count: refreshesUsed }, { data: settings }] = await Promise.all([
    supabase
      .from("crm_refresh_logs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", auth.user.id)
      .eq("ist_date", istDate),
    supabase.from("crm_settings").select("key, value"),
  ]);

  const settingsMap = new Map((settings ?? []).map((s) => [s.key, s.value]));
  const requireKyc = Boolean(settingsMap.get("require_kyc_before_calling"));
  const whatsappTemplates =
    settingsMap.get("whatsapp_templates") ?? DEFAULT_WHATSAPP_TEMPLATES;

  const used = refreshesUsed ?? 0;

  return NextResponse.json({
    user: auth.user,
    refreshes_used_today: used,
    refreshes_remaining: Math.max(0, MAX_DAILY_REFRESHES - used),
    require_kyc_before_calling: requireKyc,
    whatsapp_templates: whatsappTemplates,
  });
}
