import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiFounder } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import {
  computeNextRecurrenceDue,
  computeReminderAt,
  type RecurrenceType,
  type ReminderPreset,
} from "@/lib/domain/tasks";

const patchTaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  due_at: z.string().nullable().optional(),
  priority: z.enum(["low", "medium", "high"]).optional(),
  status: z.enum(["pending", "in_progress", "done", "cancelled"]).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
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
    .optional(),
  custom_reminder_at: z.string().nullable().optional(),
  recurrence_type: z.enum(["none", "daily", "weekly"]).optional(),
  recurrence_days: z.array(z.number().int().min(0).max(6)).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiFounder();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json().catch(() => null);
  const parsed = patchTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid update" },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdmin();
  const { data: existing } = await supabase
    .from("crm_tasks")
    .select("*")
    .eq("id", id)
    .eq("owner_id", auth.user.id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (parsed.data.title !== undefined) updates.title = parsed.data.title;
  if (parsed.data.description !== undefined) {
    updates.description = parsed.data.description;
  }
  if (parsed.data.priority !== undefined) {
    updates.priority = parsed.data.priority;
  }
  if (parsed.data.tags !== undefined) {
    updates.tags = Array.from(
      new Set(parsed.data.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))
    );
  }
  if (parsed.data.status !== undefined) {
    updates.status = parsed.data.status;
    updates.completed_at =
      parsed.data.status === "done" ? new Date().toISOString() : null;
  }

  let nextDue: string | null = existing.due_at;
  if (parsed.data.due_at !== undefined) {
    nextDue = parsed.data.due_at
      ? new Date(parsed.data.due_at).toISOString()
      : null;
    updates.due_at = nextDue;
  }

  const nextPreset = (parsed.data.reminder_preset ??
    existing.reminder_preset) as ReminderPreset;

  if (parsed.data.reminder_preset !== undefined) {
    updates.reminder_preset = nextPreset;
  }
  if (parsed.data.recurrence_type !== undefined) {
    updates.recurrence_type = nextDue ? parsed.data.recurrence_type : "none";
    if (updates.recurrence_type !== "weekly") {
      updates.recurrence_days = [];
    }
  }
  if (parsed.data.recurrence_days !== undefined) {
    updates.recurrence_days = parsed.data.recurrence_days;
  }

  if (
    parsed.data.due_at !== undefined ||
    parsed.data.reminder_preset !== undefined ||
    parsed.data.custom_reminder_at !== undefined
  ) {
    updates.reminder_at = nextDue
      ? computeReminderAt(
          nextDue,
          nextPreset,
          parsed.data.custom_reminder_at ?? existing.reminder_at
        )
      : nextPreset === "custom" && parsed.data.custom_reminder_at
      ? new Date(parsed.data.custom_reminder_at).toISOString()
      : null;
    updates.reminder_sent_at = null;
  }

  const { data: updated, error } = await supabase
    .from("crm_tasks")
    .update(updates)
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Auto-spawn next occurrence when a recurring task with a due date is completed
  let spawnedTaskId: string | null = null;
  const effectiveRecurrence = (updated.recurrence_type ?? "none") as RecurrenceType;
  if (
    parsed.data.status === "done" &&
    existing.status !== "done" &&
    effectiveRecurrence !== "none" &&
    updated.due_at
  ) {
    const nextDueIso = computeNextRecurrenceDue(
      updated.due_at,
      effectiveRecurrence,
      updated.recurrence_days ?? []
    );
    if (nextDueIso) {
      const nextPresetSpawn =
        updated.reminder_preset === "custom"
          ? "at_time"
          : (updated.reminder_preset as ReminderPreset);
      const nextReminderAt = computeReminderAt(nextDueIso, nextPresetSpawn);

      const { data: spawned } = await supabase
        .from("crm_tasks")
        .insert({
          owner_id: auth.user.id,
          title: updated.title,
          description: updated.description,
          due_at: nextDueIso,
          priority: updated.priority,
          status: "pending",
          tags: updated.tags ?? [],
          reminder_preset: nextPresetSpawn,
          reminder_at: nextReminderAt,
          recurrence_type: effectiveRecurrence,
          recurrence_days: updated.recurrence_days ?? [],
          recurrence_parent_id: updated.recurrence_parent_id ?? updated.id,
        })
        .select("id")
        .single();

      if (spawned?.id) {
        spawnedTaskId = spawned.id;
        const { data: oldSubs } = await supabase
          .from("crm_task_subtasks")
          .select("title, position")
          .eq("task_id", id)
          .order("position", { ascending: true });
        if (oldSubs && oldSubs.length > 0) {
          await supabase.from("crm_task_subtasks").insert(
            oldSubs.map((s) => ({
              task_id: spawned.id,
              title: s.title,
              is_done: false,
              position: s.position,
            }))
          );
        }
      }
    }
  }

  return NextResponse.json({
    ok: true,
    task: updated,
    next_task_id: spawnedTaskId,
  });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiFounder();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from("crm_tasks")
    .delete()
    .eq("id", id)
    .eq("owner_id", auth.user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
