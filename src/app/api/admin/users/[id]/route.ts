import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAdmin, revokeAllUserSessions } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { hashPassword } from "@/lib/auth/password";

const patchUserSchema = z.object({
  is_active: z.boolean().optional(),
  profile_locked: z.boolean().optional(),
  full_name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().optional(),
  username: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, "Use letters, numbers, dot, underscore or hyphen")
    .optional(),
  phone: z.string().trim().nullable().optional(),
  new_password: z.string().min(6, "Password must be at least 6 characters").optional(),
  role: z.enum(["admin", "employee"]).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAdmin();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json().catch(() => null);
  const parsed = patchUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid update" },
      { status: 400 }
    );
  }

  if (id === auth.user.id && parsed.data.is_active === false) {
    return NextResponse.json(
      { error: "You cannot deactivate your own admin account." },
      { status: 400 }
    );
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (parsed.data.is_active !== undefined) updates.is_active = parsed.data.is_active;
  if (parsed.data.profile_locked !== undefined) {
    updates.profile_locked = parsed.data.profile_locked;
  }
  if (parsed.data.full_name !== undefined) updates.full_name = parsed.data.full_name;
  if (parsed.data.email !== undefined) updates.email = parsed.data.email.toLowerCase();
  if (parsed.data.username !== undefined) updates.username = parsed.data.username.toLowerCase();
  if (parsed.data.phone !== undefined) updates.phone = parsed.data.phone || null;
  if (parsed.data.role !== undefined) updates.role = parsed.data.role;
  if (parsed.data.new_password) {
    updates.password_hash = await hashPassword(parsed.data.new_password);
  }

  const supabase = getSupabaseAdmin();
  const { data: targetUser } = await supabase
    .from("crm_users")
    .select("id, role")
    .eq("id", id)
    .maybeSingle();

  if (!targetUser) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  if (targetUser.role === "founder" && auth.user.role !== "founder") {
    return NextResponse.json(
      { error: "Only the Founder can modify the Founder account." },
      { status: 403 }
    );
  }

  if (
    (targetUser.role === "admin" || parsed.data.role === "admin") &&
    auth.user.role !== "founder"
  ) {
    return NextResponse.json(
      { error: "Only the Founder can manage Admin accounts." },
      { status: 403 }
    );
  }

  const { data: user, error } = await supabase
    .from("crm_users")
    .update(updates)
    .eq("id", id)
    .select("id, email, username, role, is_active, full_name, phone, profile_locked")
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

  // Immediately kill active sessions if deactivated
  if (parsed.data.is_active === false) {
    await revokeAllUserSessions(id);
  }

  return NextResponse.json({ ok: true, user });
}
