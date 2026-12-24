import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";

function formatTimeOnly(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })
    .format(new Date(iso))
    .toUpperCase()
    .padEnd(8, " ");
}

function priLabel(priority: string): string {
  if (priority === "high") return "HIGH";
  if (priority === "medium") return "MED ";
  return "LOW ";
}

function truncate(str: string, max: number): string {
  const clean = str.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

function buildCodeTable(
  tasks: Array<{
    title: string;
    due_at: string | null;
    priority: string;
    subtasks?: Array<{ is_done: boolean }>;
  }>,
  maxRows = 10
): string {
  const lines = [
    "TIME      PRI   TASK",
    "--------  ----  ----------------------------",
  ];
  for (const t of tasks.slice(0, maxRows)) {
    const stamp = t.due_at ? formatTimeOnly(t.due_at) : "ANYTIME ";
    const totalSubs = t.subtasks?.length ?? 0;
    const doneSubs = t.subtasks?.filter((s) => s.is_done).length ?? 0;
    const suffix = totalSubs > 0 ? ` [${doneSubs}/${totalSubs}]` : "";
    lines.push(`${stamp}  ${priLabel(t.priority)}  ${truncate(t.title + suffix, 28)}`);
  }
  if (tasks.length > maxRows) {
    lines.push(`... +${tasks.length - maxRows} more in CRM`);
  }
  return `\`\`\`txt\n${lines.join("\n")}\n\`\`\``;
}

async function sendDiscordEmbed(webhookUrl: string, payload: Record<string, unknown>) {
  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return res.ok;
}

export async function POST(req: NextRequest) {
  const webhookUrl = process.env.DISCORD_TASKS_WEBHOOK_URL;
  if (!webhookUrl) {
    return NextResponse.json(
      { error: "DISCORD_TASKS_WEBHOOK_URL is not configured." },
      { status: 500 }
    );
  }

  // Authorize via CRON_SECRET bearer header OR Founder session
  const authHeader = req.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  const isCronAuthorized =
    Boolean(cronSecret) && authHeader === `Bearer ${cronSecret}`;

  let isFounder = false;
  if (!isCronAuthorized) {
    const user = await getSessionUser();
    if (!user || user.role !== "founder") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    isFounder = true;
  }

  const body = await req.json().catch(() => ({}));
  const isTest = Boolean(body?.test) && isFounder;

  if (isTest) {
    const ok = await sendDiscordEmbed(webhookUrl, {
      username: "SoWeBuild Tasks",
      embeds: [
        {
          title: "Discord Hourly Check-In Connected",
          url: "https://sales.sowebuild.in/tasks",
          description:
            "Every hour, you'll get a clean summary of:\n• Due reminders\n• Tasks due in the **next 1 hour**\n• Tasks missed from the **last 1 hour**",
          color: 0x140e24,
          footer: { text: "SoWeBuild Tasks · Hourly Reminder" },
          timestamp: new Date().toISOString(),
        },
      ],
    });
    if (!ok) {
      return NextResponse.json(
        { error: "Discord webhook rejected the test message." },
        { status: 502 }
      );
    }
    return NextResponse.json({ ok: true, sent: 1, test: true });
  }

  const supabase = getSupabaseAdmin();
  const now = new Date();
  const nowMs = now.getTime();
  const oneHourAgoIso = new Date(nowMs - 60 * 60 * 1000).toISOString();
  const oneHourAheadIso = new Date(nowMs + 60 * 60 * 1000).toISOString();
  const nowIso = now.toISOString();

  const [
    { data: dueReminders, error: remErr },
    { data: missedLastHour, error: missErr },
    { data: nextHourTasks, error: nextErr },
  ] = await Promise.all([
    supabase
      .from("crm_tasks")
      .select(
        "id, title, due_at, priority, reminder_sent_at, subtasks:crm_task_subtasks (is_done)"
      )
      .not("reminder_at", "is", null)
      .is("reminder_sent_at", null)
      .lte("reminder_at", nowIso)
      .not("status", "in", "(done,cancelled)")
      .order("due_at", { ascending: true, nullsFirst: false })
      .limit(15),
    supabase
      .from("crm_tasks")
      .select("id, title, due_at, priority, subtasks:crm_task_subtasks (is_done)")
      .gte("due_at", oneHourAgoIso)
      .lt("due_at", nowIso)
      .not("status", "in", "(done,cancelled)")
      .order("due_at", { ascending: true })
      .limit(15),
    supabase
      .from("crm_tasks")
      .select("id, title, due_at, priority, subtasks:crm_task_subtasks (is_done)")
      .gte("due_at", nowIso)
      .lte("due_at", oneHourAheadIso)
      .not("status", "in", "(done,cancelled)")
      .order("due_at", { ascending: true })
      .limit(15),
  ]);

  if (remErr || missErr || nextErr) {
    return NextResponse.json(
      { error: (remErr || missErr || nextErr)?.message || "Query error" },
      { status: 500 }
    );
  }

  const reminders = dueReminders ?? [];
  const missed = missedLastHour ?? [];
  const upcoming = nextHourTasks ?? [];

  // Stay silent when there is nothing to report this hour
  if (reminders.length === 0 && missed.length === 0 && upcoming.length === 0) {
    return NextResponse.json({
      ok: true,
      sent: 0,
      reminders: 0,
      missed_last_hour: 0,
      next_hour: 0,
    });
  }

  const sections: string[] = [];

  if (upcoming.length > 0) {
    sections.push(`**Next 1 Hour (${upcoming.length})**\n${buildCodeTable(upcoming)}`);
  }

  if (missed.length > 0) {
    sections.push(`**Missed · Last 1 Hour (${missed.length})**\n${buildCodeTable(missed)}`);
  }

  // Show any extra custom/explicit due reminders not already listed above
  const shownIds = new Set([...upcoming.map((t) => t.id), ...missed.map((t) => t.id)]);
  const extraReminders = reminders.filter((r) => !shownIds.has(r.id));
  if (extraReminders.length > 0) {
    sections.push(
      `**Due Reminders (${extraReminders.length})**\n${buildCodeTable(extraReminders)}`
    );
  }

  sections.push(
    `\`${upcoming.length} Next Hr\`  \`${missed.length} Missed\`  \`${reminders.length} Reminders\`  ·  [Open CRM](https://sales.sowebuild.in/tasks)`
  );

  const hourLabel = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(now)
    .toUpperCase();

  const ok = await sendDiscordEmbed(webhookUrl, {
    username: "SoWeBuild Tasks",
    embeds: [
      {
        title: `Hourly Check-In · ${hourLabel} IST`,
        url: "https://sales.sowebuild.in/tasks",
        color: missed.length > 0 ? 0xdc2626 : 0x140e24,
        description: sections.join("\n").slice(0, 4000),
        footer: { text: "SoWeBuild Tasks · Hourly Check-In" },
        timestamp: nowIso,
      },
    ],
  });

  if (ok && reminders.length > 0) {
    await supabase
      .from("crm_tasks")
      .update({ reminder_sent_at: nowIso })
      .in(
        "id",
        reminders.map((r) => r.id)
      );
  }

  return NextResponse.json({
    ok,
    sent: ok ? 1 : 0,
    reminders: reminders.length,
    missed_last_hour: missed.length,
    next_hour: upcoming.length,
  });
}
