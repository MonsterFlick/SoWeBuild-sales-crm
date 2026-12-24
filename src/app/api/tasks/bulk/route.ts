import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiFounder } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { computeReminderAt } from "@/lib/domain/tasks";

const bulkTaskItemSchema = z.object({
  title: z.string().trim().min(1).max(200),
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
  subtasks: z.array(z.string().trim().min(1).max(200)).default([]),
});

const bulkCreateSchema = z.object({
  tasks: z.array(bulkTaskItemSchema).min(1).max(100),
});

const bulkDeleteSchema = z.object({
  task_ids: z.array(z.string().uuid()).min(1).max(200).optional(),
  delete_completed: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireApiFounder();
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = bulkCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid JSON tasks payload" },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdmin();
  let created = 0;

  for (const item of parsed.data.tasks) {
    let dueIso: string | null = null;
    if (item.due_at) {
      const dt = new Date(item.due_at);
      if (!Number.isNaN(dt.getTime())) {
        dueIso = dt.toISOString();
      }
    }

    const effectivePreset =
      dueIso || item.reminder_preset === "custom"
        ? item.reminder_preset
        : "none";

    const reminderAt = dueIso
      ? computeReminderAt(dueIso, effectivePreset, item.custom_reminder_at)
      : effectivePreset === "custom" && item.custom_reminder_at
      ? new Date(item.custom_reminder_at).toISOString()
      : null;

    const cleanTags = Array.from(
      new Set(item.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))
    );

    const { data: task, error } = await supabase
      .from("crm_tasks")
      .insert({
        owner_id: auth.user.id,
        title: item.title,
        description: item.description || null,
        due_at: dueIso,
        priority: item.priority,
        status: item.status,
        tags: cleanTags,
        reminder_preset: effectivePreset,
        reminder_at: reminderAt,
        recurrence_type: dueIso ? item.recurrence_type : "none",
        recurrence_days:
          dueIso && item.recurrence_type === "weekly" ? item.recurrence_days : [],
        completed_at:
          item.status === "done" ? new Date().toISOString() : null,
      })
      .select("id")
      .single();

    if (!error && task?.id) {
      created += 1;
      if (item.subtasks.length > 0) {
        await supabase.from("crm_task_subtasks").insert(
          item.subtasks.map((title, idx) => ({
            task_id: task.id,
            title,
            is_done: false,
            position: idx,
          }))
        );
      }
    }
  }

  return NextResponse.json({ ok: true, created }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireApiFounder();
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = bulkDeleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid delete payload" }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();

  if (parsed.data.delete_completed) {
    const { error } = await supabase
      .from("crm_tasks")
      .delete()
      .eq("owner_id", auth.user.id)
      .eq("status", "done");
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (parsed.data.task_ids && parsed.data.task_ids.length > 0) {
    const { error } = await supabase
      .from("crm_tasks")
      .delete()
      .eq("owner_id", auth.user.id)
      .in("id", parsed.data.task_ids);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, deleted: parsed.data.task_ids.length });
  }

  return NextResponse.json({ error: "Nothing to delete" }, { status: 400 });
}
