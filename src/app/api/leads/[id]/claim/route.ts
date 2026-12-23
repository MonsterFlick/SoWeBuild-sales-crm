import { NextRequest, NextResponse } from "next/server";
import { isAdminOrFounder, requireApiUser } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (!id || id.length < 10) {
    return NextResponse.json({ error: "Invalid lead ID" }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();

  // Check KYC gate if enabled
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
      { error: "Please complete and lock your profile KYC before calling." },
      { status: 403 }
    );
  }

  // Call atomic claim_lead RPC
  const { data, error } = await supabase.rpc("claim_lead", {
    p_lead_id: id,
    p_user_id: auth.user.id,
  });

  if (error) {
    console.error("claim_lead RPC error:", error);
    return NextResponse.json(
      { error: "Unable to claim this lead right now" },
      { status: 500 }
    );
  }

  const result = data as {
    ok: boolean;
    error?: string;
    status?: number;
    lead?: Record<string, unknown>;
  };

  if (!result?.ok) {
    return NextResponse.json(
      { error: result?.error || "Could not claim lead" },
      { status: result?.status || 409 }
    );
  }

  return NextResponse.json({
    ok: true,
    lead: result.lead,
  });
}
