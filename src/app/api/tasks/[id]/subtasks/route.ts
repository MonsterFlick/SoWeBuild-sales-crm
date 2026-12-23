import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiFounder } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";

const addSchema = z.object({
  title: z.string().trim().min(1).max(200),
});

const patchSchema = z.object({
  subtask_id: z.string().uuid(),
  is_done: z.boolean().optional(),
  title: z.string().trim().min(1).max(200).optional(),
});

const deleteSchema = z.object({
  subtask_id: z.string().uuid(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiFounder();
  if (auth.error) return auth.error;
  const { id } = await context.params;

  const body = await req.json().catch(() => null);
  const parsed = addSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a subtask title" }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { data: task } = await supabase
    .from("crm_tasks")
    .select("id")
    .eq("id", id)
    .eq("owner_id", auth.user.id)
    .maybeSingle();
  if (!task) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }

  const { count } = await supabase
    .from("crm_task_subtasks")
    .select("id", { count: "exact", head: true })
    .eq("task_id", id);

  const { data: subtask, error } = await supabase
    .from("crm_task_subtasks")
    .insert({
      task_id: id,
      title: parsed.data.title,
      is_done: false,
      position: count ?? 0,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, subtask }, { status: 201 });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiFounder();
  if (auth.error) return auth.error;
  const { id } = await context.params;

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid subtask update" }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { data: task } = await supabase
    .from("crm_tasks")
    .select("id")
    .eq("id", id)
    .eq("owner_id", auth.user.id)
    .maybeSingle();
  if (!task) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.is_done !== undefined) updates.is_done = parsed.data.is_done;
  if (parsed.data.title !== undefined) updates.title = parsed.data.title;

  const { error } = await supabase
    .from("crm_task_subtasks")
    .update(updates)
    .eq("id", parsed.data.subtask_id)
    .eq("task_id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiFounder();
  if (auth.error) return auth.error;
  const { id } = await context.params;

  const body = await req.json().catch(() => null);
  const parsed = deleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid subtask ID" }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { data: task } = await supabase
    .from("crm_tasks")
    .select("id")
    .eq("id", id)
    .eq("owner_id", auth.user.id)
    .maybeSingle();
  if (!task) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }

  await supabase
    .from("crm_task_subtasks")
    .delete()
    .eq("id", parsed.data.subtask_id)
    .eq("task_id", id);

  return NextResponse.json({ ok: true });
}
