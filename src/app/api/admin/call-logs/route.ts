import { NextRequest, NextResponse } from "next/server";
import { requireApiAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export async function GET(req: NextRequest) {
  const auth = await requireApiAdmin();
  if (auth.error) return auth.error;

  const supabase = getSupabaseAdmin();
  const status = req.nextUrl.searchParams.get("status");
  const userId = req.nextUrl.searchParams.get("user_id");
  const limit = Math.min(200, Math.max(10, Number(req.nextUrl.searchParams.get("limit") || 100)));

  let query = supabase
    .from("crm_call_logs")
    .select(
      `
      id,
      action,
      status_after,
      remark,
      callback_at,
      created_at,
      user:crm_users (id, full_name),
      lead:crm_leads (id, name, city, phone_normalized, has_website)
      `
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (status && status !== "all") {
    query = query.eq("status_after", status);
  }
  if (userId && userId !== "all") {
    query = query.eq("user_id", userId);
  }

  const { data: logs, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ logs: logs ?? [] });
}
