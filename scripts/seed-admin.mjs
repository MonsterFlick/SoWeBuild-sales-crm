// Run with: ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/seed-admin.mjs
import { createClient } from "@supabase/supabase-js";
import { webcrypto } from "node:crypto";

const subtle = webcrypto.subtle;

async function hashPassword(password) {
  const iterations = 100_000;
  const salt = new Uint8Array(16);
  webcrypto.getRandomValues(salt);
  const enc = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    keyMaterial,
    32 * 8
  );
  const toHex = (arr) =>
    Array.from(arr)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  return `pbkdf2_sha256$${iterations}$${toHex(salt)}$${toHex(new Uint8Array(bits))}`;
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY");
    process.exit(1);
  }

  const email = (process.env.ADMIN_EMAIL || "admin@sowebuild.in").trim().toLowerCase();
  const username = (process.env.ADMIN_USERNAME || "admin").trim().toLowerCase();
  const fullName = (process.env.ADMIN_NAME || "Om Thakur").trim();
  const password = process.env.ADMIN_PASSWORD;

  if (!password || password.length < 8) {
    console.error("Please provide ADMIN_PASSWORD (min 8 chars)");
    process.exit(1);
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const passwordHash = await hashPassword(password);
  const { data, error } = await supabase
    .from("crm_users")
    .upsert(
      {
        email,
        username,
        full_name: fullName,
        password_hash: passwordHash,
        role: process.env.ADMIN_ROLE || "founder",
        is_active: true,
        profile_locked: true,
      },
      { onConflict: "email" }
    )
    .select("id, email, username, role")
    .single();

  if (error) {
    console.error("Failed to seed admin:", error.message);
    process.exit(1);
  }

  console.log("Seeded admin user:", data);
}

main();
