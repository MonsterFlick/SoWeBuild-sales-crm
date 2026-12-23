import { NextResponse } from "next/server";
import { clearSessionCookie, revokeCurrentSession } from "@/lib/auth/session";

export async function POST() {
  try {
    await revokeCurrentSession();
  } catch {
    // ignore cleanup failures
  }
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res);
  return res;
}
