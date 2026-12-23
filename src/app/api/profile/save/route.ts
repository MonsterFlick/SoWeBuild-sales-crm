import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminOrFounder, requireApiUser } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { normalizeIndianPhone } from "@/lib/domain/phone";

const saveProfileSchema = z.object({
  full_name: z.string().trim().min(2, "Enter your full name").max(120),
  email: z.string().trim().email("Enter a valid email address"),
  phone: z.string().trim().min(10, "Enter a valid 10-digit phone number"),
});

export async function POST(req: NextRequest) {
  const auth = await requireApiUser();
  if (auth.error) return auth.error;

  if (auth.user.profile_locked && !isAdminOrFounder(auth.user.role)) {
    return NextResponse.json(
      { error: "Your profile is already locked. Only Admin can edit it." },
      { status: 403 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = saveProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid profile details" },
      { status: 400 }
    );
  }

  const normalizedPhone = normalizeIndianPhone(parsed.data.phone);
  if (!normalizedPhone) {
    return NextResponse.json(
      { error: "Enter a valid Indian phone number." },
      { status: 400 }
    );
  }

  if (!auth.user.aadhaar_front_path) {
    return NextResponse.json(
      { error: "Please upload your Aadhaar card (front) before saving." },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from("crm_users")
    .update({
      full_name: parsed.data.full_name,
      email: parsed.data.email.toLowerCase(),
      phone: normalizedPhone,
      profile_locked: true,
      profile_locked_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", auth.user.id);

  if (error) {
    return NextResponse.json(
      { error: error.message.includes("unique") ? "Email is already in use." : error.message },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, profile_locked: true });
}
