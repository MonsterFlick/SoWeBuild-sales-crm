import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { formatDateTimeIST, getIstDateString } from "@/lib/domain/constants";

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
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(new Date(iso))
    .toUpperCase();
}

function priorityDot(priority: string): string {
  if (priority === "high") return "🔴";
  if (priority === "medium") return "🟣";
  return "🟢";
}

function formatTaskLine(t: {
  title: string;
  due_at: string;
  priority: string;
  subtasks?: Array<{ is_done: boolean }>;
}) {
  const dot = priorityDot(t.priority);
  const time = formatTimeOnly(t.due_at);
  const totalSubs = t.subtasks?.length ?? 0;
  const doneSubs = t.subtasks?.filter((s) => s.is_done).length ?? 0;
  const subText = totalSubs > 0 ? `  ·  Checklist: ${doneSubs}/${totalSubs}` : "";
  return `${dot} **${t.title}**\n    ↳ \`${time} IST\`${subText}`;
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
      getIstDateString(new Date(t.due_at)) === todayKey &&
      ["pending", "in_progress"].includes(t.status)
  );
  const overdueTasks = tasks.filter(
    (t) =>
      new Date(t.due_at).getTime() < todayStart.getTime() &&
      ["pending", "in_progress"].includes(t.status)
  );
  const doneToday = tasks.filter(
    (t) =>
      t.status === "done" &&
      (getIstDateString(new Date(t.due_at)) === todayKey ||
        (t.completed_at && getIstDateString(new Date(t.completed_at)) === todayKey))
  );
  const tomorrowTasks = tasks.filter(
    (t) =>
      getIstDateString(new Date(t.due_at)) === tomorrowKey &&
      ["pending", "in_progress"].includes(t.status)
  );

  let embed: Record<string, unknown>;

  if (digestType === "morning") {
    const todayList =
      dueTodayPending.length > 0
        ? dueTodayPending.slice(0, 12).map(formatTaskLine).join("\n\n")
        : "No pending tasks scheduled for today.";

    const fields: Array<Record<string, unknown>> = [
      {
        name: "Today's Pending",
        value: `**${dueTodayPending.length}**`,
        inline: true,
      },
      {
        name: "Overdue",
        value: `**${overdueTasks.length}**`,
        inline: true,
      },
      {
        name: "Tomorrow",
        value: `**${tomorrowTasks.length}**`,
        inline: true,
      },
      {
        name: "─────────────────────────",
        value: todayList.slice(0, 1020),
        inline: false,
      },
    ];

    if (overdueTasks.length > 0) {
      fields.push({
        name: `Overdue Tasks (${overdueTasks.length})`,
        value: overdueTasks
          .slice(0, 8)
          .map(
            (t) =>
              `${priorityDot(t.priority)} **${t.title}**\n    ↳ \`Was ${formatDateTimeIST(t.due_at)}\``
          )
          .join("\n\n")
          .slice(0, 1020),
        inline: false,
      });
    }

    embed = {
      title: `Good Morning, Om  ·  ${niceToday}`,
      url: "https://sales.sowebuild.in/tasks",
      description:
        dueTodayPending.length > 0
          ? `Here is your game plan for today. Tap the title above to open your task list.`
          : `Your schedule is clear today. Enjoy the focus time!`,
      color: 0x7c3aed,
      fields,
      footer: { text: "SoWeBuild Sales CRM  ·  8:00 AM Morning Briefing" },
      timestamp: new Date().toISOString(),
    };
  } else {
    const pendingList =
      dueTodayPending.length > 0
        ? dueTodayPending.slice(0, 10).map(formatTaskLine).join("\n\n")
        : "All of today's tasks are completed!";

    const nextDayList =
      tomorrowTasks.length > 0
        ? tomorrowTasks.slice(0, 10).map(formatTaskLine).join("\n\n")
        : "Nothing scheduled for tomorrow yet.";

    embed = {
      title: `End-of-Day Summary  ·  ${niceToday}`,
      url: "https://sales.sowebuild.in/tasks",
      description:
        dueTodayPending.length === 0
          ? `Great work today! Everything on your list is wrapped up.`
          : `Here is how today went and what is lined up for **${niceTomorrow}**.`,
      color: dueTodayPending.length === 0 ? 0x059669 : 0xd97706,
      fields: [
        {
          name: "Completed",
          value: `**${doneToday.length}**`,
          inline: true,
        },
        {
          name: "Still Pending",
          value: `**${dueTodayPending.length}**`,
          inline: true,
        },
        {
          name: "Tomorrow",
          value: `**${tomorrowTasks.length}**`,
          inline: true,
        },
        ...(doneToday.length > 0
          ? [
              {
                name: `Completed Today (${doneToday.length})`,
                value: doneToday
                  .slice(0, 10)
                  .map((t) => `✅ ~~${t.title}~~`)
                  .join("\n")
                  .slice(0, 1020),
                inline: false,
              },
            ]
          : []),
        {
          name: `Still Pending (${dueTodayPending.length})`,
          value: pendingList.slice(0, 1020),
          inline: false,
        },
        {
          name: `Up Next  ·  ${niceTomorrow} (${tomorrowTasks.length})`,
          value: nextDayList.slice(0, 1020),
          inline: false,
        },
      ],
      footer: { text: "SoWeBuild Sales CRM  ·  9:00 PM Night Summary" },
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
