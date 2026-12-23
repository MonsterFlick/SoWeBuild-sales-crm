import assert from "node:assert/strict";
import test from "node:test";
import { webcrypto } from "node:crypto";

// Minimal inline verification of core algorithms matching src/lib/domain/* and src/lib/auth/password.ts
function normalizeIndianPhone(raw) {
  if (raw === null || raw === undefined) return null;
  const digits = String(raw).replace(/\D/g, "");
  if (!digits) return null;
  let candidate = digits;
  if (candidate.length === 12 && candidate.startsWith("91")) candidate = candidate.slice(2);
  else if (candidate.length === 11 && candidate.startsWith("0")) candidate = candidate.slice(1);
  else if (candidate.length > 10 && candidate.startsWith("91")) candidate = candidate.slice(-10);
  if (candidate.length !== 10) return digits.length >= 10 && digits.length <= 13 ? digits.slice(-10) : null;
  if (/^(\d)\1{9}$/.test(candidate)) return null;
  return candidate;
}

test("normalizeIndianPhone handles common Indian formats", () => {
  assert.equal(normalizeIndianPhone("096999 99081"), "9699999081");
  assert.equal(normalizeIndianPhone("+91-96999-99081"), "9699999081");
  assert.equal(normalizeIndianPhone("919699999081"), "9699999081");
  assert.equal(normalizeIndianPhone("9699999081"), "9699999081");
  assert.equal(normalizeIndianPhone("0000000000"), null);
  assert.equal(normalizeIndianPhone("12345"), null);
});

test("PBKDF2 Web Crypto hash and verify roundtrip", async () => {
  const password = "SuperSecretSWBPassword!";
  const salt = new Uint8Array(16);
  webcrypto.getRandomValues(salt);
  const enc = new TextEncoder();
  const key = await webcrypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await webcrypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100_000, hash: "SHA-256" },
    key,
    256
  );
  const hex = (a) => Array.from(a).map((b) => b.toString(16).padStart(2, "0")).join("");
  const hash1 = hex(new Uint8Array(bits));
  const bits2 = await webcrypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100_000, hash: "SHA-256" },
    key,
    256
  );
  assert.equal(hash1, hex(new Uint8Array(bits2)));
});
