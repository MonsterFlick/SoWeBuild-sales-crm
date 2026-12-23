import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/session";
import { getSupabaseAdmin, KYC_BUCKET } from "@/lib/supabase/server";

export async function GET() {
  const auth = await requireApiUser();
  if (auth.error) return auth.error;

  const supabase = getSupabaseAdmin();
  const user = auth.user;

  let frontUrl: string | null = null;
  let backUrl: string | null = null;

  if (user.aadhaar_front_path) {
    const { data } = await supabase.storage
      .from(KYC_BUCKET)
      .createSignedUrl(user.aadhaar_front_path, 300);
    frontUrl = data?.signedUrl ?? null;
  }

  if (user.aadhaar_back_path) {
    const { data } = await supabase.storage
      .from(KYC_BUCKET)
      .createSignedUrl(user.aadhaar_back_path, 300);
    backUrl = data?.signedUrl ?? null;
  }

  return NextResponse.json({
    profile: {
      id: user.id,
      email: user.email,
      username: user.username,
      role: user.role,
      full_name: user.full_name,
      phone: user.phone,
      profile_locked: user.profile_locked,
      profile_locked_at: user.profile_locked_at,
      has_aadhaar_front: Boolean(user.aadhaar_front_path),
      has_aadhaar_back: Boolean(user.aadhaar_back_path),
      aadhaar_front_url: frontUrl,
      aadhaar_back_url: backUrl,
    },
  });
}
