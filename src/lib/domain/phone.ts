/**
 * Normalize Indian phone numbers to a 10-digit canonical string.
 * Examples:
 *  "096999 99081"      -> "9699999081"
 *  "+91-96999-99081"   -> "9699999081"
 *  "919699999081"      -> "9699999081"
 *  "96999 99081"       -> "9699999081"
 * Returns null if fewer than 10 digits or obviously invalid.
 */
export function normalizeIndianPhone(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const digits = String(raw).replace(/\D/g, "");
  if (!digits) return null;

  let candidate = digits;
  if (candidate.length === 12 && candidate.startsWith("91")) {
    candidate = candidate.slice(2);
  } else if (candidate.length === 11 && candidate.startsWith("0")) {
    candidate = candidate.slice(1);
  } else if (candidate.length > 10 && candidate.startsWith("91")) {
    candidate = candidate.slice(-10);
  }

  // Indian mobile numbers are 10 digits (landlines with STD can also be 10 digits after stripping 0)
  if (candidate.length !== 10) {
    // Allow 8-12 digit landline fallback only if stripped string is clearly a phone number
    if (digits.length >= 10 && digits.length <= 13) {
      return digits.slice(-10);
    }
    return null;
  }

  // Reject repeated dummy digits like 0000000000
  if (/^(\d)\1{9}$/.test(candidate)) return null;

  return candidate;
}

export function formatIndianPhone(phoneNormalized: string): string {
  const clean = phoneNormalized.replace(/\D/g, "").slice(-10);
  if (clean.length !== 10) return phoneNormalized;
  return `+91 ${clean.slice(0, 5)} ${clean.slice(5)}`;
}

export function buildTelHref(phoneNormalized: string): string {
  const clean = phoneNormalized.replace(/\D/g, "").slice(-10);
  return `tel:+91${clean}`;
}
