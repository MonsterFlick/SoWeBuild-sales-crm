export type TaskPriority = "low" | "medium" | "high";
export type TaskStatus = "pending" | "in_progress" | "done" | "cancelled";
export type RecurrenceType = "none" | "daily" | "weekly";
export type ReminderPreset =
  | "none"
  | "at_time"
  | "10m_before"
  | "30m_before"
  | "1h_before"
  | "1d_before"
  | "custom";

export const RECURRENCE_OPTIONS: Array<{ value: RecurrenceType; label: string }> = [
  { value: "none", label: "Does not repeat" },
  { value: "daily", label: "Every day (same time)" },
  { value: "weekly", label: "Specific days of week" },
];

export const WEEKDAYS = [
  { value: 0, short: "Sun" },
  { value: 1, short: "Mon" },
  { value: 2, short: "Tue" },
  { value: 3, short: "Wed" },
  { value: 4, short: "Thu" },
  { value: 5, short: "Fri" },
  { value: 6, short: "Sat" },
] as const;

export function formatRecurrenceLabel(
  type: RecurrenceType | string | undefined,
  days: number[] | undefined
): string | null {
  if (!type || type === "none") return null;
  if (type === "daily") return "Daily";
  if (type === "weekly") {
    const clean = (days ?? []).filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
    if (clean.length === 0) return "Weekly";
    if (clean.length === 7) return "Daily";
    return clean.map((d) => WEEKDAYS[d]?.short ?? "").join(", ");
  }
  return null;
}

/**
 * Given a task's current due_at ISO timestamp, returns the next occurrence
 * at the exact same IST wall-clock time.
 */
export function computeNextRecurrenceDue(
  dueAtIso: string,
  recurrenceType: RecurrenceType,
  recurrenceDays: number[] = []
): string | null {
  if (recurrenceType === "none") return null;
  const baseMs = new Date(dueAtIso).getTime();
  if (Number.isNaN(baseMs)) return null;

  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  if (recurrenceType === "daily") {
    return new Date(baseMs + 24 * 60 * 60 * 1000).toISOString();
  }

  const validDays = Array.from(
    new Set(recurrenceDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
  );
  if (validDays.length === 0) {
    return new Date(baseMs + 7 * 24 * 60 * 60 * 1000).toISOString();
  }

  // Step 1..7 days forward in IST until weekday matches
  for (let add = 1; add <= 7; add++) {
    const candidateMs = baseMs + add * 24 * 60 * 60 * 1000;
    const istWeekday = new Date(candidateMs + IST_OFFSET_MS).getUTCDay();
    if (validDays.includes(istWeekday)) {
      return new Date(candidateMs).toISOString();
    }
  }
  return new Date(baseMs + 7 * 24 * 60 * 60 * 1000).toISOString();
}

export const REMINDER_PRESETS: Array<{ value: ReminderPreset; label: string }> = [
  { value: "none", label: "No reminder" },
  { value: "at_time", label: "At time of task" },
  { value: "10m_before", label: "10 min before" },
  { value: "30m_before", label: "30 min before" },
  { value: "1h_before", label: "1 hour before" },
  { value: "1d_before", label: "1 day before" },
  { value: "custom", label: "Custom date & time" },
];

export const TASK_PRIORITIES: Array<{ value: TaskPriority; label: string }> = [
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

export const TASK_STATUSES: Array<{ value: TaskStatus; label: string }> = [
  { value: "pending", label: "Pending" },
  { value: "in_progress", label: "In Progress" },
  { value: "done", label: "Done" },
  { value: "cancelled", label: "Cancelled" },
];

export function computeReminderAt(
  dueAtIso: string,
  preset: ReminderPreset,
  customIso?: string | null
): string | null {
  if (preset === "none") return null;
  if (preset === "custom") {
    if (!customIso) return null;
    const d = new Date(customIso);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const due = new Date(dueAtIso).getTime();
  if (Number.isNaN(due)) return null;

  const offsets: Record<Exclude<ReminderPreset, "none" | "custom">, number> = {
    at_time: 0,
    "10m_before": 10 * 60 * 1000,
    "30m_before": 30 * 60 * 1000,
    "1h_before": 60 * 60 * 1000,
    "1d_before": 24 * 60 * 60 * 1000,
  };
  return new Date(due - offsets[preset]).toISOString();
}

export function formatReminderLabel(preset: string, reminderAt?: string | null): string {
  const match = REMINDER_PRESETS.find((r) => r.value === preset);
  if (preset === "none") return "No reminder";
  if (preset === "custom" && reminderAt) {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(reminderAt));
  }
  return match?.label ?? preset;
}

export function formatIstDateHeading(dateKey: string, todayKey: string): string {
  if (dateKey === todayKey) return "Today";
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 6, 0, 0));
  const label = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(dt);

  const tomorrowDate = new Date(`${todayKey}T06:00:00Z`);
  tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1);
  const tomorrowKey = tomorrowDate.toISOString().slice(0, 10);
  if (dateKey === tomorrowKey) return `Tomorrow · ${label}`;

  return label;
}
