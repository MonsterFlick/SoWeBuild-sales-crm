import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiFounder } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { computeReminderAt } from "@/lib/domain/tasks";
import { getIstDateString } from "@/lib/domain/constants";

const createTaskSchema = z.object({
  title: z.string().trim().min(1, "Enter a task title").max(200),
  description: z.string().trim().max(2000).nullable().optional(),
  due_at: z.string().nullable().optional(),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  status: z
    .enum(["pending", "in_progress", "done", "cancelled"])
    .default("pending"),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  reminder_preset: z
    .enum([
      "none",
      "at_time",
      "10m_before",
      "30m_before",
      "1h_before",
      "1d_before",
      "custom",
    ])
    .default("none"),
  custom_reminder_at: z.string().nullable().optional(),
  recurrence_type: z.enum(["none", "daily", "weekly"]).default("none"),
  recurrence_days: z.array(z.number().int().min(0).max(6)).default([]),
  subtasks: z.array(z.string().trim().min(1).max(200)).optional(),
});

function normalizeTags(tags: string[]): string[] {
  return Array.from(
    new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean))
  );
}

export async function GET(req: NextRequest) {
  const auth = await requireApiFounder();
  if (auth.error) return auth.error;

  const supabase = getSupabaseAdmin();
  const status = req.nextUrl.searchParams.get("status");
  const priority = req.nextUrl.searchParams.get("priority");
  const due = req.nextUrl.searchParams.get("due");
  const tag = req.nextUrl.searchParams.get("tag")?.trim().toLowerCase() ?? "";
  const q = req.nextUrl.searchParams.get("q")?.trim().toLowerCase() ?? "";

  let query = supabase
    .from("crm_tasks")
    .select(
      `
      id, title, description, due_at, priority, status, tags,
      reminder_preset, reminder_at, reminder_sent_at, completed_at,
      recurrence_type, recurrence_days, recurrence_parent_id,
      created_at, updated_at,
      subtasks:crm_task_subtasks (id, title, is_done, position)
      `
    )
    .eq("owner_id", auth.user.id)
    .order("due_at", { ascending: true, nullsFirst: false });

  if (status && status !== "all") {
    query = query.eq("status", status);
  }
  if (priority && priority !== "all") {
    query = query.eq("priority", priority);
  }

  const { data: rows, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const todayKey = getIstDateString();
  const nowMs = Date.now();

  let tasks = (rows ?? []).map((t) => ({
    ...t,
    tags: Array.isArray(t.tags) ? t.tags : [],
    subtasks: (t.subtasks ?? []).sort(
      (a: { position: number }, b: { position: number }) =>
        a.position - b.position
    ),
  }));

  if (due === "today") {
    tasks = tasks.filter(
      (t) => t.due_at && getIstDateString(new Date(t.due_at)) === todayKey
    );
  } else if (due === "overdue") {
    tasks = tasks.filter(
      (t) =>
        t.due_at &&
        new Date(t.due_at).getTime() < nowMs &&
        !["done", "cancelled"].includes(t.status)
    );
  } else if (due === "none") {
    tasks = tasks.filter((t) => !t.due_at);
  } else if (due === "upcoming") {
    tasks = tasks.filter(
      (t) =>
        t.due_at &&
        new Date(t.due_at).getTime() >= nowMs &&
        !["done", "cancelled"].includes(t.status)
    );
  }

  if (tag && tag !== "all") {
    tasks = tasks.filter((t) => t.tags.includes(tag));
  }

  if (q) {
    tasks = tasks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.description ?? "").toLowerCase().includes(q) ||
        t.tags.some((tg: string) => tg.toLowerCase().includes(q))
    );
  }

  return NextResponse.json({ tasks, today_ist: todayKey });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiFounder();
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = createTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid task data" },
      { status: 400 }
    );
  }

  let dueIso: string | null = null;
  if (parsed.data.due_at) {
    const dueDate = new Date(parsed.data.due_at);
    if (Number.isNaN(dueDate.getTime())) {
      return NextResponse.json({ error: "Invalid due date/time" }, { status: 400 });
    }
    dueIso = dueDate.toISOString();
  }

  const effectivePreset =
    dueIso || parsed.data.reminder_preset === "custom"
      ? parsed.data.reminder_preset
      : "none";

  const reminderAt = dueIso
    ? computeReminderAt(dueIso, effectivePreset, parsed.data.custom_reminder_at)
    : effectivePreset === "custom" && parsed.data.custom_reminder_at
    ? new Date(parsed.data.custom_reminder_at).toISOString()
    : null;

  const supabase = getSupabaseAdmin();
  const { data: task, error } = await supabase
    .from("crm_tasks")
    .insert({
      owner_id: auth.user.id,
      title: parsed.data.title,
      description: parsed.data.description || null,
      due_at: dueIso,
      priority: parsed.data.priority,
      status: parsed.data.status,
      tags: normalizeTags(parsed.data.tags),
      reminder_preset: effectivePreset,
      reminder_at: reminderAt,
      recurrence_type: dueIso ? parsed.data.recurrence_type : "none",
      recurrence_days:
        dueIso && parsed.data.recurrence_type === "weekly"
          ? parsed.data.recurrence_days
          : [],
      completed_at:
        parsed.data.status === "done" ? new Date().toISOString() : null,
    })
    .select()
    .single();

  if (error || !task) {
    return NextResponse.json(
      { error: error?.message || "Failed to create task" },
      { status: 500 }
    );
  }

  if (parsed.data.subtasks && parsed.data.subtasks.length > 0) {
    const subRows = parsed.data.subtasks.map((title, idx) => ({
      task_id: task.id,
      title,
      is_done: false,
      position: idx,
    }));
    await supabase.from("crm_task_subtasks").insert(subRows);
  }

  return NextResponse.json({ ok: true, task }, { status: 201 });
}
