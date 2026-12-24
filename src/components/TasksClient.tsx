"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Search,
  List,
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Bell,
  Clock,
  CheckCircle2,
  Circle,
  Trash2,
  Edit3,
  X,
  Send,
  Repeat,
  Sunrise,
  Moon,
  Tag,
  Code2,
  Copy,
  Check,
} from "lucide-react";
import { AppShell, type ShellUser } from "@/components/AppShell";
import { ThemedSelect } from "@/components/ThemedSelect";
import { FormattedText } from "@/components/FormattedText";
import { formatDateTimeIST, getIstDateString } from "@/lib/domain/constants";
import {
  formatIstDateHeading,
  formatRecurrenceLabel,
  formatReminderLabel,
  RECURRENCE_OPTIONS,
  REMINDER_PRESETS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  WEEKDAYS,
  type RecurrenceType,
  type ReminderPreset,
  type TaskPriority,
  type TaskStatus,
} from "@/lib/domain/tasks";

interface Subtask {
  id: string;
  title: string;
  is_done: boolean;
  position: number;
}

interface TaskItem {
  id: string;
  title: string;
  description: string | null;
  due_at: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  tags: string[];
  reminder_preset: ReminderPreset;
  reminder_at: string | null;
  reminder_sent_at: string | null;
  recurrence_type?: RecurrenceType;
  recurrence_days?: number[];
  subtasks: Subtask[];
}

type FilterPill =
  | "all"
  | "today"
  | "overdue"
  | "no_date"
  | "pending"
  | "in_progress"
  | "done"
  | "high";

const NO_DATE_KEY = "__no_date__";

const AI_JSON_PROMPT = `Convert my tasks into a valid JSON array for SoWeBuild CRM.
Return ONLY raw JSON (no markdown, no explanation) matching this schema:

[
  {
    "title": "Short clear task title (required)",
    "description": "Optional details or null",
    "due_at": "ISO 8601 datetime with IST offset like 2026-12-25T10:00:00+05:30 OR null if no date/time",
    "priority": "high | medium | low",
    "status": "pending",
    "tags": ["fertisure", "marketing"],
    "reminder_preset": "none | at_time | 10m_before | 30m_before | 1h_before | 1d_before",
    "recurrence_type": "none | daily | weekly",
    "recurrence_days": [],
    "subtasks": ["Optional step 1", "Optional step 2"]
  }
]

Rules:
- Use lowercase tags (e.g. "fertisure", "sowebuild", "client"). A task can have 1 or multiple tags.
- If a task has no specific date or time, set "due_at": null and "reminder_preset": "none".
- For "weekly" recurrence, use weekday numbers in "recurrence_days" (0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat).
- Today's date in IST is ${getIstDateString()}.

Here are my tasks:
`;

const SAMPLE_JSON = `[
  {
    "title": "Review Fertisure ad creatives",
    "description": "Approve final carousel & reel edits before launch",
    "due_at": "${getIstDateString()}T18:00:00+05:30",
    "priority": "high",
    "tags": ["fertisure", "marketing"],
    "reminder_preset": "30m_before",
    "subtasks": ["Check copy", "Verify landing link"]
  },
  {
    "title": "Plan Q1 website packages",
    "description": "Update pricing sheet when free",
    "due_at": null,
    "priority": "medium",
    "tags": ["sowebuild"],
    "reminder_preset": "none"
  }
]`;

function addDaysToKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

function getNextMondayKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const day = dt.getUTCDay();
  const delta = ((8 - day) % 7) || 7;
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

export function TasksClient({ user }: { user: ShellUser }) {
  const [allTasks, setAllTasks] = useState<TaskItem[]>([]);
  const [todayKey, setTodayKey] = useState(() => getIstDateString());
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");
  const [filter, setFilter] = useState<FilterPill>("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [expandedDates, setExpandedDates] = useState<Record<string, boolean>>({});
  const [expandedTasks, setExpandedTasks] = useState<Record<string, boolean>>({});
  const [selectMode, setSelectMode] = useState(false);
  const [newSubtaskText, setNewSubtaskText] = useState<Record<string, string>>({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Calendar state
  const [calMonth, setCalMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedCalDate, setSelectedCalDate] = useState(() => getIstDateString());

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [hasDueDate, setHasDueDate] = useState(true);
  const [dueDatePart, setDueDatePart] = useState(() => getIstDateString());
  const [dueTimePart, setDueTimePart] = useState("10:00");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [status, setStatus] = useState<TaskStatus>("pending");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [reminderPreset, setReminderPreset] = useState<ReminderPreset>("30m_before");
  const [customReminderAt, setCustomReminderAt] = useState("");
  const [recurrenceType, setRecurrenceType] = useState<RecurrenceType>("none");
  const [recurrenceDays, setRecurrenceDays] = useState<number[]>([]);
  const [draftSubtasks, setDraftSubtasks] = useState<string[]>([]);
  const [draftSubInput, setDraftSubInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [sendingDiscord, setSendingDiscord] = useState(false);

  // JSON Import Modal state
  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [jsonText, setJsonText] = useState("");
  const [jsonImporting, setJsonImporting] = useState(false);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const fetchTasks = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/tasks");
      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not load tasks.");
        return;
      }
      setAllTasks(data.tasks ?? []);
      if (data.today_ist) {
        setTodayKey(data.today_ist);
        setExpandedDates((prev) =>
          Object.keys(prev).length === 0
            ? { [data.today_ist]: true, [NO_DATE_KEY]: true }
            : prev
        );
      }
    } catch {
      setError("Network error while loading tasks.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  // All distinct tags across tasks
  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const t of allTasks) {
      for (const tg of t.tags ?? []) set.add(tg);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allTasks]);

  // Instant client-side filtering & search
  const tasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const nowMs = Date.now();
    return allTasks.filter((t) => {
      if (filter === "pending" && t.status !== "pending") return false;
      if (filter === "in_progress" && t.status !== "in_progress") return false;
      if (filter === "done" && t.status !== "done") return false;
      if (filter === "high" && t.priority !== "high") return false;
      if (filter === "no_date" && t.due_at !== null) return false;
      if (
        filter === "today" &&
        (!t.due_at || getIstDateString(new Date(t.due_at)) !== todayKey)
      ) {
        return false;
      }
      if (
        filter === "overdue" &&
        (!t.due_at ||
          new Date(t.due_at).getTime() >= nowMs ||
          ["done", "cancelled"].includes(t.status))
      ) {
        return false;
      }
      if (tagFilter !== "all" && !(t.tags ?? []).includes(tagFilter)) {
        return false;
      }
      if (q) {
        const hitTitle = t.title.toLowerCase().includes(q);
        const hitDesc = (t.description ?? "").toLowerCase().includes(q);
        const hitTag = (t.tags ?? []).some((tg) => tg.toLowerCase().includes(q));
        if (!hitTitle && !hitDesc && !hitTag) return false;
      }
      return true;
    });
  }, [allTasks, filter, tagFilter, search, todayKey]);

  // Parse JSON preview for Bulk Creator
  const jsonPreview = useMemo(() => {
    if (!jsonText.trim()) return { tasks: [], error: null as string | null };
    try {
      const parsed = JSON.parse(jsonText);
      const arr = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.tasks)
        ? parsed.tasks
        : parsed && typeof parsed === "object"
        ? [parsed]
        : null;
      if (!arr || arr.length === 0) {
        return { tasks: [], error: "Provide a JSON object or non-empty array of tasks." };
      }
      const valid = arr.filter(
        (item: Record<string, unknown>) =>
          item && typeof item.title === "string" && item.title.trim().length > 0
      );
      if (valid.length === 0) {
        return { tasks: [], error: 'Each task needs at least a "title" field.' };
      }
      return { tasks: valid, error: null };
    } catch (e) {
      return {
        tasks: [],
        error: `Invalid JSON: ${(e as Error).message}`,
      };
    }
  }, [jsonText]);

  function addTagToForm(raw: string) {
    const parts = raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (parts.length === 0) return;
    setTags((prev) => Array.from(new Set([...prev, ...parts])).slice(0, 12));
    setTagInput("");
  }

  function openNewTask(defaultDateKey?: string) {
    setEditingTask(null);
    setTitle("");
    setDescription("");
    setHasDueDate(true);
    setDueDatePart(defaultDateKey || todayKey);
    setDueTimePart("10:00");
    setPriority("medium");
    setStatus("pending");
    setTags(tagFilter !== "all" ? [tagFilter] : []);
    setTagInput("");
    setReminderPreset("30m_before");
    setCustomReminderAt("");
    setRecurrenceType("none");
    setRecurrenceDays([]);
    setDraftSubtasks([]);
    setDraftSubInput("");
    setModalOpen(true);
  }

  function openEditTask(task: TaskItem) {
    setEditingTask(task);
    setTitle(task.title);
    setDescription(task.description ?? "");
    const pad = (n: number) => String(n).padStart(2, "0");
    if (task.due_at) {
      setHasDueDate(true);
      const localDue = new Date(task.due_at);
      setDueDatePart(
        `${localDue.getFullYear()}-${pad(localDue.getMonth() + 1)}-${pad(
          localDue.getDate()
        )}`
      );
      setDueTimePart(
        `${pad(localDue.getHours())}:${pad(localDue.getMinutes())}`
      );
    } else {
      setHasDueDate(false);
      setDueDatePart(todayKey);
      setDueTimePart("10:00");
    }
    setPriority(task.priority);
    setStatus(task.status);
    setTags(task.tags ?? []);
    setTagInput("");
    setReminderPreset(task.reminder_preset);
    if (task.reminder_preset === "custom" && task.reminder_at) {
      const rem = new Date(task.reminder_at);
      setCustomReminderAt(
        `${rem.getFullYear()}-${pad(rem.getMonth() + 1)}-${pad(
          rem.getDate()
        )}T${pad(rem.getHours())}:${pad(rem.getMinutes())}`
      );
    } else {
      setCustomReminderAt("");
    }
    setRecurrenceType(task.recurrence_type ?? "none");
    setRecurrenceDays(task.recurrence_days ?? []);
    setDraftSubtasks([]);
    setDraftSubInput("");
    setModalOpen(true);
  }

  async function handleSaveTask(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const dueIso =
        hasDueDate && dueDatePart
          ? new Date(`${dueDatePart}T${dueTimePart || "10:00"}`).toISOString()
          : null;

      const finalTags = tagInput.trim()
        ? Array.from(
            new Set([
              ...tags,
              ...tagInput
                .split(",")
                .map((s) => s.trim().toLowerCase())
                .filter(Boolean),
            ])
          )
        : tags;

      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        due_at: dueIso,
        priority,
        status,
        tags: finalTags,
        reminder_preset:
          dueIso || reminderPreset === "custom" ? reminderPreset : "none",
        custom_reminder_at:
          reminderPreset === "custom" && customReminderAt
            ? new Date(customReminderAt).toISOString()
            : null,
        recurrence_type: dueIso ? recurrenceType : "none",
        recurrence_days: dueIso && recurrenceType === "weekly" ? recurrenceDays : [],
        ...(editingTask ? {} : { subtasks: draftSubtasks }),
      };

      const res = await fetch(
        editingTask ? `/api/tasks/${editingTask.id}` : "/api/tasks",
        {
          method: editingTask ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save task");
        return;
      }
      setModalOpen(false);
      const groupKey = dueIso ? getIstDateString(new Date(dueIso)) : NO_DATE_KEY;
      setExpandedDates((prev) => ({ ...prev, [groupKey]: true }));
      showToast(editingTask ? "Task updated." : "Task created!");
      await fetchTasks(true);
    } catch {
      setError("Network error while saving task.");
    } finally {
      setSaving(false);
    }
  }

  async function handleBulkImportJson() {
    if (jsonPreview.error || jsonPreview.tasks.length === 0) return;
    setJsonImporting(true);
    setJsonError(null);
    try {
      const res = await fetch("/api/tasks/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tasks: jsonPreview.tasks }),
      });
      const data = await res.json();
      if (!res.ok) {
        setJsonError(data.error || "Could not import tasks.");
        return;
      }
      setJsonModalOpen(false);
      setJsonText("");
      showToast(`Imported ${data.created} task(s) from JSON!`);
      await fetchTasks(true);
    } catch {
      setJsonError("Network error during JSON import.");
    } finally {
      setJsonImporting(false);
    }
  }

  async function handleCopyAiPrompt() {
    await navigator.clipboard.writeText(AI_JSON_PROMPT);
    setCopiedPrompt(true);
    showToast("AI prompt copied! Paste it into ChatGPT/Claude/Gemini.");
    setTimeout(() => setCopiedPrompt(false), 2000);
  }

  async function toggleTaskDone(task: TaskItem) {
    const prevTasks = allTasks;
    const nextStatus: TaskStatus = task.status === "done" ? "pending" : "done";
    // Optimistic update — instant 0ms feedback, zero refresh flash
    setAllTasks((curr) =>
      curr.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t))
    );
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        setAllTasks(prevTasks);
        setError("Could not update task status.");
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (nextStatus === "done" && data.next_task_id) {
        showToast("Marked done! Next repeat task scheduled.");
        fetchTasks(true);
      } else {
        showToast(nextStatus === "done" ? "Marked done!" : "Reopened task.");
      }
    } catch {
      setAllTasks(prevTasks);
      setError("Network error updating task.");
    }
  }

  async function deleteTask(taskId: string) {
    const prevTasks = allTasks;
    setAllTasks((curr) => curr.filter((t) => t.id !== taskId));
    setSelectedIds((prev) => prev.filter((id) => id !== taskId));
    try {
      const res = await fetch(`/api/tasks/${taskId}`, { method: "DELETE" });
      if (!res.ok) {
        setAllTasks(prevTasks);
        setError("Could not delete task.");
        return;
      }
      showToast("Task deleted.");
    } catch {
      setAllTasks(prevTasks);
      setError("Network error deleting task.");
    }
  }

  async function handleBulkDelete(deleteCompleted = false) {
    const prevTasks = allTasks;
    if (deleteCompleted) {
      setAllTasks((curr) => curr.filter((t) => t.status !== "done"));
    } else {
      const idSet = new Set(selectedIds);
      setAllTasks((curr) => curr.filter((t) => !idSet.has(t.id)));
    }
    const idsToDelete = [...selectedIds];
    setSelectedIds([]);
    setSelectMode(false);
    try {
      const res = await fetch("/api/tasks/bulk", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          deleteCompleted ? { delete_completed: true } : { task_ids: idsToDelete }
        ),
      });
      if (!res.ok) {
        setAllTasks(prevTasks);
        setError("Bulk delete failed.");
        return;
      }
      showToast(
        deleteCompleted ? "Cleared all completed tasks." : "Deleted selected tasks."
      );
    } catch {
      setAllTasks(prevTasks);
      setError("Network error during bulk delete.");
    }
  }

  async function toggleSubtask(taskId: string, sub: Subtask) {
    const prevTasks = allTasks;
    const nextDone = !sub.is_done;
    // Optimistic toggle — instant 0ms feedback
    setAllTasks((curr) =>
      curr.map((t) =>
        t.id === taskId
          ? {
              ...t,
              subtasks: t.subtasks.map((s) =>
                s.id === sub.id ? { ...s, is_done: nextDone } : s
              ),
            }
          : t
      )
    );
    try {
      const res = await fetch(`/api/tasks/${taskId}/subtasks`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subtask_id: sub.id, is_done: nextDone }),
      });
      if (!res.ok) setAllTasks(prevTasks);
    } catch {
      setAllTasks(prevTasks);
    }
  }

  async function addSubtask(taskId: string) {
    const text = (newSubtaskText[taskId] ?? "").trim();
    if (!text) return;
    setNewSubtaskText((prev) => ({ ...prev, [taskId]: "" }));
    const res = await fetch(`/api/tasks/${taskId}/subtasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: text }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.subtask) {
        setAllTasks((curr) =>
          curr.map((t) =>
            t.id === taskId
              ? { ...t, subtasks: [...t.subtasks, data.subtask] }
              : t
          )
        );
      }
    }
  }

  async function deleteSubtask(taskId: string, subtaskId: string) {
    const prevTasks = allTasks;
    setAllTasks((curr) =>
      curr.map((t) =>
        t.id === taskId
          ? { ...t, subtasks: t.subtasks.filter((s) => s.id !== subtaskId) }
          : t
      )
    );
    try {
      const res = await fetch(`/api/tasks/${taskId}/subtasks`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subtask_id: subtaskId }),
      });
      if (!res.ok) setAllTasks(prevTasks);
    } catch {
      setAllTasks(prevTasks);
    }
  }

  async function handleSendDigest(type: "morning" | "evening") {
    setSendingDiscord(true);
    setError(null);
    try {
      const res = await fetch("/api/tasks/discord-digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not send digest.");
        return;
      }
      showToast(
        type === "morning"
          ? "8 AM Morning Brief sent to Discord!"
          : "9 PM Night Summary sent to Discord!"
      );
    } catch {
      setError("Network error sending Discord digest.");
    } finally {
      setSendingDiscord(false);
    }
  }

  async function handleTestDiscord(testOnly: boolean) {
    setSendingDiscord(true);
    setError(null);
    try {
      const res = await fetch("/api/tasks/dispatch-reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ test: testOnly }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Discord reminder failed.");
        return;
      }
      showToast(
        testOnly
          ? "Test reminder sent to Discord!"
          : `Sent ${data.sent} due reminder(s) to Discord.`
      );
    } catch {
      setError("Network error sending Discord notification.");
    } finally {
      setSendingDiscord(false);
    }
  }

  // Group tasks by IST date key (No-Date tasks under NO_DATE_KEY at the end)
  const groupedByDate = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const t of tasks) {
      const key = t.due_at ? getIstDateString(new Date(t.due_at)) : NO_DATE_KEY;
      const list = map.get(key) ?? [];
      list.push(t);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      if (a === NO_DATE_KEY) return 1;
      if (b === NO_DATE_KEY) return -1;
      return a.localeCompare(b);
    });
  }, [tasks]);

  const tasksByDateMap = useMemo(() => new Map(groupedByDate), [groupedByDate]);

  const calendarDays = useMemo(() => {
    const first = new Date(calMonth.year, calMonth.month, 1);
    const startWeekday = first.getDay();
    const daysInMonth = new Date(calMonth.year, calMonth.month + 1, 0).getDate();
    const cells: Array<{ dateKey: string; day: number } | null> = [];
    for (let i = 0; i < startWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${calMonth.year}-${String(calMonth.month + 1).padStart(
        2,
        "0"
      )}-${String(d).padStart(2, "0")}`;
      cells.push({ dateKey: key, day: d });
    }
    return cells;
  }, [calMonth]);

  const monthLabel = new Intl.DateTimeFormat("en-IN", {
    month: "long",
    year: "numeric",
  }).format(new Date(calMonth.year, calMonth.month, 1));

  const filterPills: Array<{ id: FilterPill; label: string }> = [
    { id: "all", label: "All" },
    { id: "today", label: "Today" },
    { id: "overdue", label: "Overdue" },
    { id: "no_date", label: "No Date" },
    { id: "pending", label: "Pending" },
    { id: "in_progress", label: "In Progress" },
    { id: "done", label: "Done" },
    { id: "high", label: "High Priority" },
  ];

  const completedCount = useMemo(
    () => allTasks.filter((t) => t.status === "done").length,
    [allTasks]
  );

  function renderTaskCard(task: TaskItem) {
    const isDone = task.status === "done";
    const isOverdue =
      Boolean(task.due_at) &&
      new Date(task.due_at as string).getTime() < Date.now() &&
      !["done", "cancelled"].includes(task.status);
    const isSelected = selectedIds.includes(task.id);
    const totalSubs = task.subtasks.length;
    const doneSubs = task.subtasks.filter((s) => s.is_done).length;
    const isExpanded = Boolean(expandedTasks[task.id]);

    return (
      <div
        key={task.id}
        className={`rounded-2xl border bg-surface transition-colors ${
          isSelected
            ? "border-violet-500 ring-2 ring-violet-200"
            : isDone
            ? "border-hairline-light opacity-75"
            : isOverdue
            ? "border-danger-border"
            : "border-hairline"
        }`}
      >
        {/* Compact Collapsible Header Row */}
        <div className="flex items-start gap-3 p-3.5 sm:p-4">
          {selectMode ? (
            <button
              type="button"
              onClick={() =>
                setSelectedIds((prev) =>
                  isSelected
                    ? prev.filter((id) => id !== task.id)
                    : [...prev, task.id]
                )
              }
              className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-violet-400 bg-surface"
              title="Select task"
            >
              {isSelected && <Check className="h-3.5 w-3.5 text-violet-700" />}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => toggleTaskDone(task)}
              className="mt-0.5 shrink-0 text-violet-700"
              title={isDone ? "Mark pending" : "Mark done"}
            >
              {isDone ? (
                <CheckCircle2 className="h-5 w-5 text-mint" />
              ) : (
                <Circle className="h-5 w-5 text-muted hover:text-violet-700" />
              )}
            </button>
          )}

          {/* Clickable title + meta to expand/collapse task */}
          <button
            type="button"
            onClick={() =>
              setExpandedTasks((prev) => ({
                ...prev,
                [task.id]: !isExpanded,
              }))
            }
            className="min-w-0 flex-1 text-left"
          >
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                  task.priority === "high"
                    ? "border-danger-border bg-danger-bg text-danger"
                    : task.priority === "medium"
                    ? "border-violet-200 bg-lilac text-violet-700"
                    : "border-mint-border bg-mint-bg text-mint"
                }`}
              >
                {task.priority}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-paper px-2 py-0.5 font-mono text-[10px] text-charcoal">
                <Clock className="h-3 w-3" />
                {task.due_at ? formatDateTimeIST(task.due_at) : "No date"}
              </span>
              {totalSubs > 0 && (
                <span className="rounded-full bg-paper px-2 py-0.5 font-mono text-[10px] font-semibold text-violet-700">
                  {doneSubs}/{totalSubs} subtasks
                </span>
              )}
              {formatRecurrenceLabel(task.recurrence_type, task.recurrence_days) && (
                <span className="inline-flex items-center gap-1 rounded-full border border-mint-border bg-mint-bg px-2 py-0.5 text-[10px] font-semibold text-mint">
                  <Repeat className="h-3 w-3" />
                  {formatRecurrenceLabel(task.recurrence_type, task.recurrence_days)}
                </span>
              )}
              {isOverdue && (
                <span className="rounded-full bg-danger-bg px-2 py-0.5 text-[10px] font-bold text-danger">
                  Overdue
                </span>
              )}
            </div>

            <h3
              className={`text-sm font-bold leading-snug ${
                isDone ? "line-through text-muted" : "text-ink"
              }`}
            >
              {task.title}
            </h3>

            {(task.tags ?? []).length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {task.tags.map((tg) => (
                  <span
                    key={tg}
                    className="inline-flex items-center gap-1 rounded-full border border-hairline bg-paper px-2 py-0.5 text-[10px] font-semibold text-violet-700"
                  >
                    <Tag className="h-2.5 w-2.5" />
                    {tg}
                  </span>
                ))}
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              setExpandedTasks((prev) => ({
                ...prev,
                [task.id]: !isExpanded,
              }))
            }
            className="mt-0.5 shrink-0 rounded-lg p-1 text-muted hover:bg-paper hover:text-violet-700"
            title={isExpanded ? "Collapse task" : "Expand task"}
          >
            {isExpanded ? (
              <ChevronDown className="h-4 w-4 text-violet-700" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Expanded Body */}
        {isExpanded && (
          <div className="space-y-3 border-t border-hairline-light px-4 pb-4 pt-3">
            {task.reminder_preset !== "none" && (
              <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-[10px] font-semibold text-violet-700">
                <Bell className="h-3 w-3" />
                {formatReminderLabel(task.reminder_preset, task.reminder_at)}
                {task.reminder_sent_at ? " · Sent" : ""}
              </span>
            )}

            {task.description && (
              <div className="rounded-xl border border-hairline-light bg-paper/50 px-3 py-2.5">
                <FormattedText text={task.description} />
              </div>
            )}

            {/* Subtasks */}
            <div className="space-y-1.5">
              {totalSubs > 0 && (
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wide text-muted">
                  Subtasks · {doneSubs}/{totalSubs}
                </p>
              )}
              {task.subtasks.map((sub) => (
                <div
                  key={sub.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-paper px-2.5 py-1.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => toggleSubtask(task.id, sub)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    {sub.is_done ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-mint" />
                    ) : (
                      <Circle className="h-3.5 w-3.5 shrink-0 text-muted" />
                    )}
                    <span
                      className={`truncate ${
                        sub.is_done ? "line-through text-muted" : "text-ink"
                      }`}
                    >
                      {sub.title}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteSubtask(task.id, sub.id)}
                    className="text-muted hover:text-danger"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <div className="flex gap-1.5 pt-1">
                <input
                  value={newSubtaskText[task.id] ?? ""}
                  onChange={(e) =>
                    setNewSubtaskText((p) => ({ ...p, [task.id]: e.target.value }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addSubtask(task.id);
                    }
                  }}
                  placeholder="+ Add subtask..."
                  className="flex-1 rounded-lg border border-hairline bg-alabaster px-2.5 py-1.5 text-xs outline-none focus:border-violet-600"
                />
                <button
                  type="button"
                  onClick={() => addSubtask(task.id)}
                  className="rounded-lg border border-hairline bg-surface px-3 py-1.5 text-[11px] font-semibold text-violet-700 hover:bg-lilac"
                >
                  Add
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-hairline-light pt-2.5">
              <button
                type="button"
                onClick={() => openEditTask(task)}
                className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs font-semibold text-charcoal hover:bg-lilac hover:text-violet-700"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => deleteTask(task.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-danger-border bg-danger-bg px-2.5 py-1.5 text-xs font-semibold text-danger"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <AppShell
      user={user}
      title="Founder Tasks"
      subtitle="Tags, JSON import, subtasks & Discord digests"
      rightSlot={
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setJsonError(null);
              setJsonModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface px-3 py-2 text-xs font-semibold text-charcoal hover:bg-lilac hover:text-violet-700"
          >
            <Code2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">JSON</span>
          </button>
          <button
            onClick={() => openNewTask()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-800"
          >
            <Plus className="h-4 w-4" />
            New Task
          </button>
        </div>
      }
    >
      {toast && (
        <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-alabaster shadow-lg lg:bottom-6">
          {toast}
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger">
          {error}
        </div>
      )}

      {/* Search + View Toggle + Digest buttons */}
      <div className="swb-card mb-4 flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks, tags (e.g. fertisure), or descriptions..."
            className="swb-input py-2 pl-10 text-sm"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-hairline bg-paper p-1">
            <button
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                viewMode === "list"
                  ? "bg-surface text-violet-700 shadow-sm"
                  : "text-charcoal"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
            <button
              onClick={() => setViewMode("calendar")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                viewMode === "calendar"
                  ? "bg-surface text-violet-700 shadow-sm"
                  : "text-charcoal"
              }`}
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              Calendar
            </button>
          </div>
          <button
            onClick={() => handleSendDigest("morning")}
            disabled={sendingDiscord}
            title="Send 8 AM Morning Brief"
            className="inline-flex items-center gap-1 rounded-xl border border-hairline bg-surface px-2.5 py-2 text-xs font-semibold text-charcoal hover:bg-lilac hover:text-violet-700 disabled:opacity-50"
          >
            <Sunrise className="h-3.5 w-3.5" />
            <span className="hidden md:inline">8 AM</span>
          </button>
          <button
            onClick={() => handleSendDigest("evening")}
            disabled={sendingDiscord}
            title="Send 9 PM Night Summary"
            className="inline-flex items-center gap-1 rounded-xl border border-hairline bg-surface px-2.5 py-2 text-xs font-semibold text-charcoal hover:bg-lilac hover:text-violet-700 disabled:opacity-50"
          >
            <Moon className="h-3.5 w-3.5" />
            <span className="hidden md:inline">9 PM</span>
          </button>
          <button
            onClick={() => handleTestDiscord(false)}
            disabled={sendingDiscord}
            title="Dispatch due Discord reminders now"
            className="inline-flex items-center gap-1 rounded-xl border border-violet-200 bg-lilac px-3 py-2 text-xs font-semibold text-violet-700 hover:bg-lilac-hover disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Send Due</span>
          </button>
        </div>
      </div>

      {/* Status Filter Pills */}
      <div className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto pb-1">
        {filterPills.map((p) => (
          <button
            key={p.id}
            onClick={() => setFilter(p.id)}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
              filter === p.id
                ? "border-violet-600 bg-violet-700 text-white"
                : "border-hairline bg-surface text-charcoal hover:bg-paper"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Tag Filter Pills */}
      {availableTags.length > 0 && (
        <div className="no-scrollbar mb-4 flex items-center gap-1.5 overflow-x-auto pb-1">
          <span className="shrink-0 pr-1 text-[11px] font-semibold text-muted">
            Tags:
          </span>
          <button
            onClick={() => setTagFilter("all")}
            className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
              tagFilter === "all"
                ? "border-ink bg-ink text-alabaster"
                : "border-hairline bg-paper text-charcoal hover:bg-lilac"
            }`}
          >
            All Tags
          </button>
          {availableTags.map((tg) => (
            <button
              key={tg}
              onClick={() => setTagFilter(tagFilter === tg ? "all" : tg)}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                tagFilter === tg
                  ? "border-violet-600 bg-lilac text-violet-700"
                  : "border-hairline bg-surface text-charcoal hover:bg-paper"
              }`}
            >
              <Tag className="h-2.5 w-2.5" />
              {tg}
            </button>
          ))}
        </div>
      )}

      {/* Bulk / Select Action Bar */}
      {(selectMode || selectedIds.length > 0 || completedCount > 0 || tasks.length > 0) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-paper px-3.5 py-2 text-xs">
          <span className="font-semibold text-charcoal">
            {selectMode
              ? `${selectedIds.length} task(s) selected`
              : `${tasks.length} task(s)`}
          </span>
          <div className="flex items-center gap-2">
            {selectMode ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setSelectMode(false);
                    setSelectedIds([]);
                  }}
                  className="font-semibold text-muted hover:text-ink"
                >
                  Cancel
                </button>
                {selectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleBulkDelete(false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-danger-border bg-danger-bg px-2.5 py-1 font-semibold text-danger"
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete Selected
                  </button>
                )}
              </>
            ) : (
              <>
                {tasks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectMode(true)}
                    className="rounded-lg border border-hairline bg-surface px-2.5 py-1 font-semibold text-charcoal hover:bg-lilac hover:text-violet-700"
                  >
                    Select
                  </button>
                )}
                {completedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleBulkDelete(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1 font-semibold text-charcoal hover:border-danger-border hover:text-danger"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear Completed
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="swb-card h-24 animate-pulse bg-paper" />
          ))}
        </div>
      ) : viewMode === "list" ? (
        groupedByDate.length === 0 ? (
          <div className="swb-card p-10 text-center">
            <p className="text-base font-bold text-ink">No tasks found</p>
            <p className="mt-1 text-sm text-charcoal">
              Click <strong>New Task</strong> or <strong>JSON</strong> to add
              tasks with tags, subtasks, and reminders.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {groupedByDate.map(([dateKey, items]) => {
              const isExpanded = Boolean(expandedDates[dateKey]);
              const doneCount = items.filter((i) => i.status === "done").length;
              const heading =
                dateKey === NO_DATE_KEY
                  ? "No Date / Anytime"
                  : formatIstDateHeading(dateKey, todayKey);
              return (
                <section key={dateKey} className="swb-card overflow-hidden">
                  <button
                    onClick={() =>
                      setExpandedDates((p) => ({ ...p, [dateKey]: !isExpanded }))
                    }
                    className="flex w-full items-center justify-between gap-3 bg-paper/70 px-4 py-3 text-left hover:bg-lilac/50"
                  >
                    <div className="flex items-center gap-2">
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4 text-violet-700" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-muted" />
                      )}
                      <span className="text-sm font-bold text-ink">{heading}</span>
                      <span className="rounded-full bg-lilac px-2 py-0.5 font-mono text-[10px] font-bold text-violet-700">
                        {doneCount}/{items.length}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-muted">
                      {dateKey === NO_DATE_KEY ? "backlog" : dateKey}
                    </span>
                  </button>
                  {isExpanded && (
                    <div className="space-y-3 p-3.5 sm:p-4">
                      {items.map((t) => renderTaskCard(t))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )
      ) : (
        /* Calendar View */
        <div className="space-y-5">
          <div className="swb-card p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <button
                onClick={() =>
                  setCalMonth((prev) =>
                    prev.month === 0
                      ? { year: prev.year - 1, month: 11 }
                      : { year: prev.year, month: prev.month - 1 }
                  )
                }
                className="rounded-xl border border-hairline bg-paper p-2 hover:bg-lilac"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <h2 className="text-base font-extrabold text-ink">{monthLabel}</h2>
              <button
                onClick={() =>
                  setCalMonth((prev) =>
                    prev.month === 11
                      ? { year: prev.year + 1, month: 0 }
                      : { year: prev.year, month: prev.month + 1 }
                  )
                }
                className="rounded-xl border border-hairline bg-paper p-2 hover:bg-lilac"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-2 grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-muted">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarDays.map((cell, idx) => {
                if (!cell) return <div key={`empty-${idx}`} />;
                const dayTasks = tasksByDateMap.get(cell.dateKey) ?? [];
                const isSelected = selectedCalDate === cell.dateKey;
                const isToday = cell.dateKey === todayKey;
                return (
                  <button
                    key={cell.dateKey}
                    onClick={() => setSelectedCalDate(cell.dateKey)}
                    className={`flex min-h-[54px] flex-col items-center justify-between rounded-xl border p-1.5 text-xs ${
                      isSelected
                        ? "border-violet-600 bg-lilac font-bold text-violet-700"
                        : isToday
                        ? "border-violet-300 bg-violet-50/50 text-ink"
                        : "border-hairline-light bg-surface text-charcoal hover:bg-paper"
                    }`}
                  >
                    <span className="font-mono">{cell.day}</span>
                    {dayTasks.length > 0 && (
                      <span className="flex items-center gap-0.5">
                        {dayTasks.slice(0, 3).map((dt) => (
                          <span
                            key={dt.id}
                            className={`h-1.5 w-1.5 rounded-full ${
                              dt.status === "done"
                                ? "bg-mint"
                                : dt.priority === "high"
                                ? "bg-danger"
                                : "bg-violet-600"
                            }`}
                          />
                        ))}
                        {dayTasks.length > 3 && (
                          <span className="font-mono text-[9px] text-muted">
                            +{dayTasks.length - 3}
                          </span>
                        )}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-ink">
                {formatIstDateHeading(selectedCalDate, todayKey)} (
                {(tasksByDateMap.get(selectedCalDate) ?? []).length})
              </h3>
              <button
                onClick={() => openNewTask(selectedCalDate)}
                className="inline-flex items-center gap-1 rounded-xl border border-violet-200 bg-lilac px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-lilac-hover"
              >
                <Plus className="h-3.5 w-3.5" />
                Add on this date
              </button>
            </div>
            {(tasksByDateMap.get(selectedCalDate) ?? []).length === 0 ? (
              <div className="swb-card p-6 text-center text-xs text-muted">
                No tasks scheduled on {selectedCalDate}.
              </div>
            ) : (
              (tasksByDateMap.get(selectedCalDate) ?? []).map((t) =>
                renderTaskCard(t)
              )
            )}
          </div>
        </div>
      )}

      {/* JSON Bulk Task Creator Modal */}
      {jsonModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-hairline bg-surface shadow-2xl sm:rounded-2xl">
            <div className="sticky top-0 flex items-center justify-between border-b border-hairline-light bg-surface px-5 py-4">
              <div>
                <h3 className="text-base font-extrabold text-ink">
                  JSON Task Creator
                </h3>
                <p className="text-xs text-muted">
                  Generate tasks with AI and paste the JSON array here
                </p>
              </div>
              <button
                onClick={() => setJsonModalOpen(false)}
                className="rounded-lg p-1.5 text-muted hover:bg-paper"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              {/* AI Prompt Box */}
              <div className="rounded-2xl border border-violet-200 bg-lilac p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-violet-800">
                    Step 1: Copy this prompt for ChatGPT / Claude / Gemini
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyAiPrompt}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-violet-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-800"
                  >
                    {copiedPrompt ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedPrompt ? "Copied!" : "Copy AI Prompt"}
                  </button>
                </div>
                <pre className="max-h-36 overflow-auto rounded-xl bg-ink p-3 font-mono text-[11px] leading-relaxed text-alabaster">
                  {AI_JSON_PROMPT.trim()}
                </pre>
              </div>

              {/* Paste JSON */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-semibold text-charcoal">
                    Step 2: Paste JSON here
                  </label>
                  <button
                    type="button"
                    onClick={() => setJsonText(SAMPLE_JSON)}
                    className="text-xs font-semibold text-violet-700 hover:underline"
                  >
                    Load Example
                  </button>
                </div>
                <textarea
                  rows={8}
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                  placeholder='[{"title": "Call Fertisure team", "tags": ["fertisure"], "due_at": null, "priority": "high"}]'
                  className="swb-input font-mono text-xs leading-relaxed"
                />
              </div>

              {(jsonPreview.error || jsonError) && (
                <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger">
                  {jsonError || jsonPreview.error}
                </div>
              )}

              {!jsonPreview.error && jsonPreview.tasks.length > 0 && (
                <div className="rounded-xl border border-mint-border bg-mint-bg px-3.5 py-2.5 text-xs text-mint">
                  Ready to create <strong>{jsonPreview.tasks.length}</strong>{" "}
                  task(s)!
                </div>
              )}

              <button
                type="button"
                disabled={
                  jsonImporting ||
                  Boolean(jsonPreview.error) ||
                  jsonPreview.tasks.length === 0
                }
                onClick={handleBulkImportJson}
                className="w-full rounded-xl bg-violet-700 py-3 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-50"
              >
                {jsonImporting
                  ? "Creating tasks..."
                  : `Create ${jsonPreview.tasks.length || 0} Task(s)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Task Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <form
            onSubmit={handleSaveTask}
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-hairline bg-surface shadow-2xl sm:rounded-2xl"
          >
            <div className="sticky top-0 flex items-center justify-between border-b border-hairline-light bg-surface px-5 py-4">
              <h3 className="text-base font-extrabold text-ink">
                {editingTask ? "Edit Task" : "New Founder Task"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-muted hover:bg-paper"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-charcoal">
                  Task Title
                </label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Review Fertisure campaign"
                  className="swb-input"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-charcoal">
                  Description
                </label>
                <textarea
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Supports **bold**, `code`, - bullets, and clickable https:// URLs..."
                  className="swb-input resize-y text-xs leading-relaxed"
                />
              </div>

              {/* Tags / Categories */}
              <div>
                <label className="mb-1 block text-xs font-semibold text-charcoal">
                  Tags / Categories (press Enter or comma)
                </label>
                <div className="flex gap-2">
                  <input
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === ",") {
                        e.preventDefault();
                        addTagToForm(tagInput);
                      }
                    }}
                    placeholder="e.g. fertisure, marketing, urgent"
                    className="swb-input py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => addTagToForm(tagInput)}
                    className="rounded-xl border border-hairline bg-paper px-3 text-xs font-semibold text-violet-700 hover:bg-lilac"
                  >
                    Add
                  </button>
                </div>
                {tags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {tags.map((tg) => (
                      <span
                        key={tg}
                        className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-lilac px-2.5 py-0.5 text-xs font-semibold text-violet-700"
                      >
                        {tg}
                        <button
                          type="button"
                          onClick={() => setTags((p) => p.filter((x) => x !== tg))}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Upgraded Date & Time Selector (Optional!) */}
              <div className="rounded-2xl border border-hairline bg-paper/70 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">
                    Schedule Date &amp; Time
                  </span>
                  <button
                    type="button"
                    onClick={() => setHasDueDate((v) => !v)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                      !hasDueDate
                        ? "border-violet-600 bg-violet-700 text-white"
                        : "border-hairline bg-surface text-charcoal hover:bg-lilac"
                    }`}
                  >
                    {!hasDueDate ? "No Date (On)" : "No Date / Anytime"}
                  </button>
                </div>

                {hasDueDate && (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: "Today", key: todayKey },
                        { label: "Tomorrow", key: addDaysToKey(todayKey, 1) },
                        { label: "In 2 Days", key: addDaysToKey(todayKey, 2) },
                        { label: "Next Mon", key: getNextMondayKey(todayKey) },
                      ].map((q) => (
                        <button
                          key={q.label}
                          type="button"
                          onClick={() => setDueDatePart(q.key)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                            dueDatePart === q.key
                              ? "border-violet-600 bg-lilac text-violet-700"
                              : "border-hairline bg-surface text-charcoal hover:bg-lilac/60"
                          }`}
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="date"
                        required={hasDueDate}
                        value={dueDatePart}
                        onChange={(e) => setDueDatePart(e.target.value)}
                        className="swb-input py-2 text-sm font-mono"
                      />
                      <input
                        type="time"
                        required={hasDueDate}
                        value={dueTimePart}
                        onChange={(e) => setDueTimePart(e.target.value)}
                        className="swb-input py-2 text-sm font-mono"
                      />
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: "9 AM", val: "09:00" },
                        { label: "12 PM", val: "12:00" },
                        { label: "3 PM", val: "15:00" },
                        { label: "6 PM", val: "18:00" },
                        { label: "9 PM", val: "21:00" },
                      ].map((tm) => (
                        <button
                          key={tm.val}
                          type="button"
                          onClick={() => setDueTimePart(tm.val)}
                          className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold ${
                            dueTimePart === tm.val
                              ? "border-violet-600 bg-violet-700 text-white"
                              : "border-hairline bg-surface text-charcoal hover:bg-lilac"
                          }`}
                        >
                          {tm.label}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal">
                    Priority
                  </label>
                  <ThemedSelect
                    value={priority}
                    onChange={(v) => setPriority(v as TaskPriority)}
                    options={TASK_PRIORITIES}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal">
                    Status
                  </label>
                  <ThemedSelect
                    value={status}
                    onChange={(v) => setStatus(v as TaskStatus)}
                    options={TASK_STATUSES}
                  />
                </div>
              </div>

              {hasDueDate && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-charcoal">
                      Discord Reminder
                    </label>
                    <ThemedSelect
                      value={reminderPreset}
                      onChange={(v) => setReminderPreset(v as ReminderPreset)}
                      options={REMINDER_PRESETS}
                    />
                  </div>

                  {reminderPreset === "custom" && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-charcoal">
                        Custom Reminder Date &amp; Time
                      </label>
                      <input
                        type="datetime-local"
                        required
                        value={customReminderAt}
                        onChange={(e) => setCustomReminderAt(e.target.value)}
                        className="swb-input"
                      />
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-charcoal">
                      Repeat Task
                    </label>
                    <ThemedSelect
                      value={recurrenceType}
                      onChange={(v) => setRecurrenceType(v as RecurrenceType)}
                      options={RECURRENCE_OPTIONS}
                    />
                    {recurrenceType === "weekly" && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {WEEKDAYS.map((wd) => {
                          const active = recurrenceDays.includes(wd.value);
                          return (
                            <button
                              key={wd.value}
                              type="button"
                              onClick={() =>
                                setRecurrenceDays((prev) =>
                                  active
                                    ? prev.filter((d) => d !== wd.value)
                                    : [...prev, wd.value].sort((a, b) => a - b)
                                )
                              }
                              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                                active
                                  ? "border-violet-600 bg-violet-700 text-white"
                                  : "border-hairline bg-paper text-charcoal hover:bg-lilac"
                              }`}
                            >
                              {wd.short}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}

              {!editingTask && (
                <div className="border-t border-hairline-light pt-3">
                  <label className="mb-1.5 block text-xs font-semibold text-charcoal">
                    Subtasks (optional)
                  </label>
                  <div className="flex gap-2">
                    <input
                      value={draftSubInput}
                      onChange={(e) => setDraftSubInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          if (draftSubInput.trim()) {
                            setDraftSubtasks((p) => [...p, draftSubInput.trim()]);
                            setDraftSubInput("");
                          }
                        }
                      }}
                      placeholder="Add a subtask step..."
                      className="swb-input py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (draftSubInput.trim()) {
                          setDraftSubtasks((p) => [...p, draftSubInput.trim()]);
                          setDraftSubInput("");
                        }
                      }}
                      className="rounded-xl border border-hairline bg-paper px-3 text-xs font-semibold text-violet-700 hover:bg-lilac"
                    >
                      Add
                    </button>
                  </div>
                  {draftSubtasks.length > 0 && (
                    <div className="mt-2 space-y-1.5">
                      {draftSubtasks.map((s, idx) => (
                        <div
                          key={`${s}-${idx}`}
                          className="flex items-center justify-between rounded-lg bg-paper px-3 py-1.5 text-xs"
                        >
                          <span>{s}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setDraftSubtasks((p) => p.filter((_, i) => i !== idx))
                            }
                            className="text-muted hover:text-danger"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-xl bg-violet-700 py-3 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-60"
              >
                {saving
                  ? "Saving..."
                  : editingTask
                  ? "Save Task Changes"
                  : "Create Task"}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
