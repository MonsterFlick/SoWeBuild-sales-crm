import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { verifyPassword } from "@/lib/auth/password";
import { attachSessionCookie, createSession } from "@/lib/auth/session";

const loginSchema = z.object({
  identifier: z.string().trim().min(2, "Enter your email or username"),
  password: z.string().min(1, "Enter your password"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid credentials" },
        { status: 400 }
      );
    }

    const identifier = parsed.data.identifier.toLowerCase();
    const password = parsed.data.password;

    const supabase = getSupabaseAdmin();
    const { data: user, error } = await supabase
      .from("crm_users")
      .select(
        "id, email, username, password_hash, role, is_active, full_name, profile_locked"
      )
      .or(`email.eq.${identifier},username.eq.${identifier}`)
      .maybeSingle();

    if (error || !user) {
      return NextResponse.json(
        { error: "Invalid email/username or password" },
        { status: 401 }
      );
    }

    if (!user.is_active) {
      return NextResponse.json(
        { error: "Your account has been deactivated. Contact Admin." },
        { status: 403 }
      );
    }

    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) {
      return NextResponse.json(
        { error: "Invalid email/username or password" },
        { status: 401 }
      );
    }

    const { token, expiresAt } = await createSession(user.id);
    const res = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        role: user.role,
        full_name: user.full_name,
        profile_locked: user.profile_locked,
      },
    });
    attachSessionCookie(res, token, expiresAt);
    return res;
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Unable to sign in right now" },
      { status: 500 }
    );
  }
}
