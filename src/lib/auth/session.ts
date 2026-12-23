import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { generateSessionToken, sha256Hex } from "@/lib/auth/password";

export const SESSION_COOKIE_NAME = "swb_crm_session";
const SESSION_TTL_DAYS = 14;

export type UserRole = "founder" | "admin" | "employee";

export interface SessionUser {
  id: string;
  email: string;
  username: string;
  role: UserRole;
  is_active: boolean;
  full_name: string;
  phone: string | null;
  aadhaar_front_path: string | null;
  aadhaar_back_path: string | null;
  profile_locked: boolean;
  profile_locked_at: string | null;
}

export function isAdminOrFounder(role: UserRole): boolean {
  return role === "founder" || role === "admin";
}

export async function createSession(userId: string): Promise<{
  token: string;
  expiresAt: Date;
}> {
  const supabase = getSupabaseAdmin();
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(
    Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000
  );

  const { error } = await supabase.from("crm_sessions").insert({
    user_id: userId,
    token_hash: tokenHash,
    expires_at: expiresAt.toISOString(),
  });

  if (error) {
    throw new Error(`Failed to create session: ${error.message}`);
  }

  return { token, expiresAt };
}

export function attachSessionCookie(
  response: NextResponse,
  token: string,
  expiresAt: Date
): void {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function revokeCurrentSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return;
  const supabase = getSupabaseAdmin();
  const tokenHash = await sha256Hex(token);
  await supabase.from("crm_sessions").delete().eq("token_hash", tokenHash);
}

export async function revokeAllUserSessions(userId: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  await supabase.from("crm_sessions").delete().eq("user_id", userId);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;

    const supabase = getSupabaseAdmin();
    const tokenHash = await sha256Hex(token);

    const { data: session, error: sessErr } = await supabase
      .from("crm_sessions")
      .select("id, user_id, expires_at")
      .eq("token_hash", tokenHash)
      .maybeSingle();

    if (sessErr || !session) return null;

    if (new Date(session.expires_at).getTime() <= Date.now()) {
      await supabase.from("crm_sessions").delete().eq("id", session.id);
      return null;
    }

    const { data: user, error: userErr } = await supabase
      .from("crm_users")
      .select(
        "id, email, username, role, is_active, full_name, phone, aadhaar_front_path, aadhaar_back_path, profile_locked, profile_locked_at"
      )
      .eq("id", session.user_id)
      .maybeSingle();

    if (userErr || !user || !user.is_active) {
      return null;
    }

    return user as SessionUser;
  } catch {
    return null;
  }
}

export async function requireApiUser(): Promise<
  { user: SessionUser; error?: never } | { user?: never; error: NextResponse }
> {
  const user = await getSessionUser();
  if (!user) {
    return {
      error: NextResponse.json(
        { error: "Authentication required. Please sign in again." },
        { status: 401 }
      ),
    };
  }
  return { user };
}

export async function requireApiAdmin(): Promise<
  { user: SessionUser; error?: never } | { user?: never; error: NextResponse }
> {
  const result = await requireApiUser();
  if (result.error) return result;
  if (!isAdminOrFounder(result.user.role)) {
    return {
      error: NextResponse.json(
        { error: "Admin or Founder access required." },
        { status: 403 }
      ),
    };
  }
  return result;
}

export async function requireApiFounder(): Promise<
  { user: SessionUser; error?: never } | { user?: never; error: NextResponse }
> {
  const result = await requireApiUser();
  if (result.error) return result;
  if (result.user.role !== "founder") {
    return {
      error: NextResponse.json(
        { error: "Founder access required." },
        { status: 403 }
      ),
    };
  }
  return result;
}
