import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { formatDateTimeIST, getIstDateString } from "@/lib/domain/constants";

function formatTaskLine(t: { title: string; due_at: string; priority: string }) {
  const time = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(t.due_at));
  const tag = t.priority === "high" ? "[HIGH]" : t.priority === "medium" ? "[MED]" : "[LOW]";
  return `• ${tag} **${t.title}** — ${time} IST`;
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
  const todayStart = new Date(`${todayKey}T00:00:00+05:30`);
  const todayEnd = new Date(`${todayKey}T23:59:59+05:30`);
  const tomorrowStart = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
  const tomorrowEnd = new Date(todayEnd.getTime() + 24 * 60 * 60 * 1000);

  const [{ data: founderRows }, { data: allTasks, error }] = await Promise.all([
    supabase.from("crm_users").select("id, full_name").eq("role", "founder").limit(1),
    supabase
      .from("crm_tasks")
      .select("id, owner_id, title, due_at, priority, status, completed_at")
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
  const tomorrowKey = getIstDateString(tomorrowStart);
  const tomorrowTasks = tasks.filter(
    (t) =>
      getIstDateString(new Date(t.due_at)) === tomorrowKey &&
      ["pending", "in_progress"].includes(t.status)
  );

  let embed: Record<string, unknown>;

  if (digestType === "morning") {
    const todayList =
      dueTodayPending.length > 0
        ? dueTodayPending.slice(0, 15).map(formatTaskLine).join("\n")
        : "No pending tasks scheduled for today.";
    const fields: Array<Record<string, unknown>> = [
      {
        name: `Today's Pending Tasks (${dueTodayPending.length})`,
        value: todayList.slice(0, 1020),
      },
    ];
    if (overdueTasks.length > 0) {
      fields.push({
        name: `Overdue (${overdueTasks.length})`,
        value: overdueTasks
          .slice(0, 8)
          .map((t) => `• **${t.title}** — was ${formatDateTimeIST(t.due_at)}`)
          .join("\n")
          .slice(0, 1020),
      });
    }
    embed = {
      title: `Good Morning Om — ${todayKey}`,
      description: `Here are your pending tasks for today.`,
      color: 0x7c3aed,
      fields,
      footer: { text: "sales.sowebuild.in/tasks · 8:00 AM Daily Digest" },
      timestamp: new Date().toISOString(),
    };
  } else {
    const pendingList =
      dueTodayPending.length > 0
        ? dueTodayPending.slice(0, 10).map(formatTaskLine).join("\n")
        : "All of today's tasks are done!";
    const nextDayList =
      tomorrowTasks.length > 0
        ? tomorrowTasks.slice(0, 12).map(formatTaskLine).join("\n")
        : "Nothing scheduled for tomorrow yet.";

    void tomorrowEnd;
    embed = {
      title: `End-of-Day Summary — ${todayKey}`,
      description: `Completed today: **${doneToday.length}** | Still pending: **${dueTodayPending.length}** | Tomorrow: **${tomorrowTasks.length}**`,
      color: dueTodayPending.length === 0 ? 0x059669 : 0xd97706,
      fields: [
        {
          name: `Completed Today (${doneToday.length})`,
          value:
            doneToday.length > 0
              ? doneToday
                  .slice(0, 10)
                  .map((t) => `• ~~${t.title}~~`)
                  .join("\n")
                  .slice(0, 1020)
              : "No tasks completed yet today.",
        },
        {
          name: `Still Pending (${dueTodayPending.length})`,
          value: pendingList.slice(0, 1020),
        },
        {
          name: `Tomorrow's Tasks (${tomorrowTasks.length})`,
          value: nextDayList.slice(0, 1020),
        },
      ],
      footer: { text: "sales.sowebuild.in/tasks · 9:00 PM Daily Digest" },
      timestamp: new Date().toISOString(),
    };
  }

  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "SoWeBuild CRM",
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
