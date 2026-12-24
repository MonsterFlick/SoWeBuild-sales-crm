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
      task.priority === "high"
        ? 0xdc2626
        : task.priority === "medium"
        ? 0x7c3aed
        : 0x059669;
    const dot =
      task.priority === "high" ? "🔴" : task.priority === "medium" ? "🟣" : "🟢";

    const ok = await sendDiscordEmbed(webhookUrl, {
      username: "SoWeBuild Tasks",
      embeds: [
        {
          title: `${dot} Reminder: ${task.title}`,
          url: "https://sales.sowebuild.in/tasks",
          description: task.description
            ? `> ${task.description.replace(/\n/g, "\n> ")}`
            : "Tap the title above to open your task list.",
          color: priorityColor,
          fields: [
            {
              name: "Due (IST)",
              value: `\`${formatDateTimeIST(task.due_at)}\``,
              inline: true,
            },
            {
              name: "Priority",
              value: `**${String(task.priority).toUpperCase()}**`,
              inline: true,
            },
            ...(totalSubs > 0
              ? [
                  {
                    name: "Checklist",
                    value: `**${doneSubs}/${totalSubs}** done`,
                    inline: true,
                  },
                ]
              : []),
          ],
          footer: { text: "SoWeBuild Sales CRM  ·  Task Reminder" },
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
