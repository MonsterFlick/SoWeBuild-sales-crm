export const MAX_DAILY_REFRESHES = 5;
export const BATCH_SIZE = 100;
export const MAX_RETRY_ATTEMPTS = 3;

export const CALL_DISPOSITIONS = [
  {
    value: "positive",
    label: "Positive",
    short: "Interested",
    description: "Moves to Deals pipeline",
    tone: "mint",
  },
  {
    value: "callback",
    label: "Callback",
    short: "Call Later",
    description: "Stays with you + reminder",
    tone: "violet",
  },
  {
    value: "no_response",
    label: "No Response",
    short: "No Answer",
    description: "Returns to pool in 48h",
    tone: "amber",
  },
  {
    value: "busy",
    label: "Busy / Cut Call",
    short: "Busy",
    description: "Returns to pool in 24h",
    tone: "amber",
  },
  {
    value: "negative",
    label: "Negative",
    short: "Not Interested",
    description: "Closes this lead",
    tone: "danger",
  },
  {
    value: "wrong_number",
    label: "Wrong Number",
    short: "Invalid",
    description: "Archives this number",
    tone: "muted",
  },
  {
    value: "do_not_call",
    label: "Do Not Call",
    short: "DNC",
    description: "Permanently suppressed",
    tone: "danger",
  },
] as const;

export type CallDispositionValue = (typeof CALL_DISPOSITIONS)[number]["value"];

export const DEAL_STAGES = [
  { value: "new_positive", label: "New Positive" },
  { value: "follow_up", label: "Follow Up" },
  { value: "proposal_sent", label: "Proposal Sent" },
  { value: "negotiation", label: "Negotiation" },
  { value: "pending_approval", label: "Pending Approval" },
  { value: "won", label: "Won (Approved)" },
  { value: "lost", label: "Did Not Convert" },
] as const;

export type DealStageValue = (typeof DEAL_STAGES)[number]["value"];

export function getIstDateString(date: Date = new Date()): string {
  // Returns YYYY-MM-DD in Asia/Kolkata
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function formatCurrencyINR(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "-";
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value));
}

export function formatDateTimeIST(iso: string | null | undefined): string {
  if (!iso) return "-";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}
