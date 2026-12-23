import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin, KYC_BUCKET } from "@/lib/supabase/server";
import { hashPassword } from "@/lib/auth/password";

const createUserSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  username: z.string().trim().min(2).max(40).regex(/^[a-zA-Z0-9._-]+$/, "Use letters, numbers, dot, underscore or hyphen"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  role: z.enum(["admin", "employee"]).default("employee"),
  phone: z.string().trim().optional(),
});

export async function GET() {
  const auth = await requireApiAdmin();
  if (auth.error) return auth.error;

  const supabase = getSupabaseAdmin();
  const { data: users, error } = await supabase
    .from("crm_users")
    .select(
      "id, email, username, role, is_active, full_name, phone, aadhaar_front_path, aadhaar_back_path, profile_locked, profile_locked_at, created_at"
    )
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const enriched = await Promise.all(
    (users ?? []).map(async (u) => {
      let aadhaar_front_url: string | null = null;
      let aadhaar_back_url: string | null = null;
      if (u.aadhaar_front_path) {
        const { data } = await supabase.storage
          .from(KYC_BUCKET)
          .createSignedUrl(u.aadhaar_front_path, 300);
        aadhaar_front_url = data?.signedUrl ?? null;
      }
      if (u.aadhaar_back_path) {
        const { data } = await supabase.storage
          .from(KYC_BUCKET)
          .createSignedUrl(u.aadhaar_back_path, 300);
        aadhaar_back_url = data?.signedUrl ?? null;
      }
      return { ...u, aadhaar_front_url, aadhaar_back_url };
    })
  );

  return NextResponse.json({ users: enriched });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiAdmin();
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid employee data" },
      { status: 400 }
    );
  }

  if (parsed.data.role === "admin" && auth.user.role !== "founder") {
    return NextResponse.json(
      { error: "Only the Founder can create Admin accounts." },
      { status: 403 }
    );
  }

  const supabase = getSupabaseAdmin();
  const passwordHash = await hashPassword(parsed.data.password);

  const { data: user, error } = await supabase
    .from("crm_users")
    .insert({
      full_name: parsed.data.full_name,
      email: parsed.data.email.toLowerCase(),
      username: parsed.data.username.toLowerCase(),
      password_hash: passwordHash,
      role: parsed.data.role,
      phone: parsed.data.phone || null,
      is_active: true,
    })
    .select("id, email, username, role, is_active, full_name, phone, profile_locked, created_at")
    .single();

  if (error) {
    return NextResponse.json(
      {
        error: error.message.includes("unique")
          ? "An employee with this email or username already exists."
          : error.message,
      },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, user }, { status: 201 });
}
