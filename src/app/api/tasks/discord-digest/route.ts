import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getIstDateString } from "@/lib/domain/constants";

function formatNiceDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 6, 0, 0));
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(dt);
}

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

function formatShortDateTime(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
  })
    .format(new Date(iso))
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
  tasks: Array<{ title: string; due_at: string | null; priority: string; subtasks?: Array<{ is_done: boolean }> }>,
  mode: "time" | "date" = "time",
  maxRows = 12
): string {
  if (tasks.length === 0) return "";
  const colHeader = mode === "date" ? "DATE    " : "TIME    ";
  const lines = [
    `${colHeader}  PRI   TASK`,
    "--------  ----  ----------------------------",
  ];
  for (const t of tasks.slice(0, maxRows)) {
    const stamp = !t.due_at
      ? "UNSCHED "
      : mode === "date"
      ? formatShortDateTime(t.due_at)
      : formatTimeOnly(t.due_at);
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

  if (!isCronAuthorized) {
    const user = await getSessionUser();
    if (!user || user.role !== "founder") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const body = await req.json().catch(() => ({}));
  const digestType = body?.type === "evening" ? "evening" : "morning";

  const supabase = getSupabaseAdmin();
  const todayKey = getIstDateString();
  const niceToday = formatNiceDate(todayKey);
  const todayStart = new Date(`${todayKey}T00:00:00+05:30`);
  const tomorrowStart = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
  const tomorrowKey = getIstDateString(tomorrowStart);
  const niceTomorrow = formatNiceDate(tomorrowKey);

  const [{ data: founderRows }, { data: allTasks, error }] = await Promise.all([
    supabase
      .from("crm_users")
      .select("id, full_name")
      .eq("role", "founder")
      .limit(1),
    supabase
      .from("crm_tasks")
      .select(
        "id, owner_id, title, due_at, priority, status, completed_at, subtasks:crm_task_subtasks (is_done)"
      )
      .order("due_at", { ascending: true }),
  ]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const founderId = founderRows?.[0]?.id;
  const tasks = (allTasks ?? []).filter((t) =>
    founderId ? t.owner_id === founderId : true
  );

  const dueTodayPending = tasks.filter(
    (t) =>
      t.due_at &&
      getIstDateString(new Date(t.due_at)) === todayKey &&
      ["pending", "in_progress"].includes(t.status)
  );
  const overdueTasks = tasks.filter(
    (t) =>
      t.due_at &&
      new Date(t.due_at).getTime() < todayStart.getTime() &&
      ["pending", "in_progress"].includes(t.status)
  );
  const doneToday = tasks.filter(
    (t) =>
      t.status === "done" &&
      ((t.due_at && getIstDateString(new Date(t.due_at)) === todayKey) ||
        (t.completed_at && getIstDateString(new Date(t.completed_at)) === todayKey))
  );
  const tomorrowTasks = tasks.filter(
    (t) =>
      t.due_at &&
      getIstDateString(new Date(t.due_at)) === tomorrowKey &&
      ["pending", "in_progress"].includes(t.status)
  );
  const unscheduledTasks = tasks.filter(
    (t) => !t.due_at && ["pending", "in_progress"].includes(t.status)
  );

  let embed: Record<string, unknown>;

  if (digestType === "morning") {
    const sections: string[] = [];
    if (dueTodayPending.length > 0) {
      sections.push(buildCodeTable(dueTodayPending, "time"));
    } else if (overdueTasks.length === 0 && unscheduledTasks.length === 0) {
      sections.push(`All clear for **${niceToday}** — no pending tasks.`);
    }

    if (overdueTasks.length > 0) {
      sections.push(`**Overdue (${overdueTasks.length})**\n${buildCodeTable(overdueTasks, "date", 8)}`);
    }

    if (unscheduledTasks.length > 0) {
      sections.push(`**Unscheduled (${unscheduledTasks.length})**\n${buildCodeTable(unscheduledTasks, "time", 8)}`);
    }

    sections.push(
      `\`${dueTodayPending.length} Pending\`  \`${overdueTasks.length} Overdue\`  \`${unscheduledTasks.length} Unsched\`  \`${tomorrowTasks.length} Tmrw\`  ·  [Open CRM](https://sales.sowebuild.in/tasks)`
    );

    embed = {
      title: `Morning Brief · ${niceToday}`,
      url: "https://sales.sowebuild.in/tasks",
      color: overdueTasks.length > 0 ? 0xdc2626 : 0x140e24,
      description: sections.join("\n").slice(0, 4000),
      footer: { text: "SoWeBuild Tasks · 8:00 AM Digest" },
      timestamp: new Date().toISOString(),
    };
  } else {
    const sections: string[] = [];

    if (doneToday.length > 0) {
      sections.push(
        `**Completed Today (${doneToday.length})**\n\`\`\`txt\n${doneToday
          .slice(0, 8)
          .map((t) => `[OK]  ${truncate(t.title, 36)}`)
          .join("\n")}\n\`\`\``
      );
    }

    if (dueTodayPending.length > 0) {
      sections.push(
        `**Still Pending (${dueTodayPending.length})**\n${buildCodeTable(dueTodayPending, "time", 8)}`
      );
    }

    if (tomorrowTasks.length > 0) {
      sections.push(
        `**Tomorrow · ${niceTomorrow} (${tomorrowTasks.length})**\n${buildCodeTable(tomorrowTasks, "time", 8)}`
      );
    } else {
      sections.push(`*No tasks scheduled for ${niceTomorrow} yet.*`);
    }

    if (unscheduledTasks.length > 0) {
      sections.push(
        `**Unscheduled (${unscheduledTasks.length})**\n${buildCodeTable(unscheduledTasks, "time", 8)}`
      );
    }

    sections.push(
      `\`${doneToday.length} Done\`  \`${dueTodayPending.length} Pending\`  \`${unscheduledTasks.length} Unsched\`  \`${tomorrowTasks.length} Tmrw\`  ·  [Open CRM](https://sales.sowebuild.in/tasks)`
    );

    embed = {
      title: `Night Summary · ${niceToday}`,
      url: "https://sales.sowebuild.in/tasks",
      color: dueTodayPending.length === 0 ? 0x059669 : 0x140e24,
      description: sections.join("\n").slice(0, 4000),
      footer: { text: "SoWeBuild Tasks · 9:00 PM Digest" },
      timestamp: new Date().toISOString(),
    };
  }

  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "SoWeBuild Tasks",
      embeds: [embed],
    }),
  });

  if (!res.ok) {
    return NextResponse.json(
      { error: "Discord webhook rejected the digest." },
      { status: 502 }
    );
  }

  return NextResponse.json({
    ok: true,
    type: digestType,
    stats: {
      done_today: doneToday.length,
      pending_today: dueTodayPending.length,
      overdue: overdueTasks.length,
      tomorrow: tomorrowTasks.length,
    },
  });
}
