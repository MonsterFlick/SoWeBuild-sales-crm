import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { formatDateTimeIST } from "@/lib/domain/constants";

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
      username: "SoWeBuild CRM",
      embeds: [
        {
          title: "Discord Task Reminders Connected",
          description:
            "Your Founder task reminders are working! Due tasks will appear here with zero phone battery drain.",
          color: 0x7c3aed,
          footer: { text: "sales.sowebuild.in · Founder Tasks" },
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
  const nowIso = new Date().toISOString();

  const { data: dueTasks, error } = await supabase
    .from("crm_tasks")
    .select(
      "id, title, description, due_at, priority, subtasks:crm_task_subtasks (is_done)"
    )
    .not("reminder_at", "is", null)
    .is("reminder_sent_at", null)
    .lte("reminder_at", nowIso)
    .not("status", "in", "(done,cancelled)")
    .limit(20);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let sentCount = 0;
  for (const task of dueTasks ?? []) {
    const totalSubs = (task.subtasks ?? []).length;
    const doneSubs = (task.subtasks ?? []).filter(
      (s: { is_done: boolean }) => s.is_done
    ).length;

    const priorityColor =
      task.priority === "high" ? 0xdc2626 : 0x140e24;
    const priText =
      task.priority === "high"
        ? "HIGH"
        : task.priority === "medium"
        ? "MED "
        : "LOW ";
    const timeStr = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
      .format(new Date(task.due_at))
      .toUpperCase()
      .padEnd(8, " ");
    const subTag = totalSubs > 0 ? ` [${doneSubs}/${totalSubs}]` : "";
    const shortTitle =
      (task.title + subTag).length > 28
        ? `${(task.title + subTag).slice(0, 27)}…`
        : task.title + subTag;

    const table = [
      "TIME      PRI   TASK",
      "--------  ----  ----------------------------",
      `${timeStr}  ${priText}  ${shortTitle}`,
    ].join("\n");

    const descParts = [`\`\`\`txt\n${table}\n\`\`\``];
    if (task.description) {
      descParts.push(`> ${task.description.replace(/\n/g, "\n> ")}`);
    }
    descParts.push(
      `\`${formatDateTimeIST(task.due_at)}\`  ·  [Open CRM](https://sales.sowebuild.in/tasks)`
    );

    const ok = await sendDiscordEmbed(webhookUrl, {
      username: "SoWeBuild Tasks",
      embeds: [
        {
          title: `Task Reminder`,
          url: "https://sales.sowebuild.in/tasks",
          color: priorityColor,
          description: descParts.join("\n"),
          footer: { text: "SoWeBuild Tasks · Reminder" },
          timestamp: new Date().toISOString(),
        },
      ],
    });

    if (ok) {
      await supabase
        .from("crm_tasks")
        .update({ reminder_sent_at: new Date().toISOString() })
        .eq("id", task.id);
      sentCount += 1;
    }
  }

  return NextResponse.json({
    ok: true,
    checked: (dueTasks ?? []).length,
    sent: sentCount,
  });
}
