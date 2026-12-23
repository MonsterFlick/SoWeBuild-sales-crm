import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";

const settingsSchema = z.object({
  require_kyc_before_calling: z.boolean().optional(),
  daily_call_target: z.number().int().min(5).max(500).optional(),
  whatsapp_templates: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1).max(60),
        body: z.string().min(5).max(1000),
      })
    )
    .optional(),
});

export async function GET() {
  const auth = await requireApiAdmin();
  if (auth.error) return auth.error;

  const supabase = getSupabaseAdmin();
  const [{ data: rows }, { data: verticals }] = await Promise.all([
    supabase.from("crm_settings").select("key, value"),
    supabase
      .from("crm_verticals")
      .select("id, slug, name, rate")
      .order("rate", { ascending: false }),
  ]);

  const map = new Map((rows ?? []).map((r) => [r.key, r.value]));
  return NextResponse.json({
    require_kyc_before_calling: Boolean(map.get("require_kyc_before_calling")),
    daily_call_target: Number(map.get("daily_call_target") ?? 50),
    whatsapp_templates: map.get("whatsapp_templates") ?? [],
    verticals: verticals ?? [],
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireApiAdmin();
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid settings" }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const nowIso = new Date().toISOString();

  if (parsed.data.require_kyc_before_calling !== undefined) {
    await supabase.from("crm_settings").upsert({
      key: "require_kyc_before_calling",
      value: parsed.data.require_kyc_before_calling,
      updated_at: nowIso,
    });
  }

  if (parsed.data.daily_call_target !== undefined) {
    await supabase.from("crm_settings").upsert({
      key: "daily_call_target",
      value: parsed.data.daily_call_target,
      updated_at: nowIso,
    });
  }

  if (parsed.data.whatsapp_templates !== undefined) {
    await supabase.from("crm_settings").upsert({
      key: "whatsapp_templates",
      value: parsed.data.whatsapp_templates,
      updated_at: nowIso,
    });
  }

  return NextResponse.json({ ok: true });
}
