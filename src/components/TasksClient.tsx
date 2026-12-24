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
} from "lucide-react";
import { AppShell, type ShellUser } from "@/components/AppShell";
import { ThemedSelect } from "@/components/ThemedSelect";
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
  due_at: string;
  priority: TaskPriority;
  status: TaskStatus;
  reminder_preset: ReminderPreset;
  reminder_at: string | null;
  reminder_sent_at: string | null;
  recurrence_type?: RecurrenceType;
  recurrence_days?: number[];
  subtasks: Subtask[];
}

type FilterPill =
  | "all"
  | "pending"
  | "in_progress"
  | "done"
  | "overdue"
  | "today"
  | "high";

export function TasksClient({ user }: { user: ShellUser }) {
  const [allTasks, setAllTasks] = useState<TaskItem[]>([]);
  const [todayKey, setTodayKey] = useState(() => getIstDateString());
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");
  const [filter, setFilter] = useState<FilterPill>("all");
  const [search, setSearch] = useState("");
  const [expandedDates, setExpandedDates] = useState<Record<string, boolean>>({});
  const [expandedTaskDesc, setExpandedTaskDesc] = useState<Record<string, boolean>>({});
  const [newSubtaskText, setNewSubtaskText] = useState<Record<string, string>>({});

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
  const [dueAt, setDueAt] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [status, setStatus] = useState<TaskStatus>("pending");
  const [reminderPreset, setReminderPreset] = useState<ReminderPreset>("30m_before");
  const [customReminderAt, setCustomReminderAt] = useState("");
  const [recurrenceType, setRecurrenceType] = useState<RecurrenceType>("none");
  const [recurrenceDays, setRecurrenceDays] = useState<number[]>([]);
  const [draftSubtasks, setDraftSubtasks] = useState<string[]>([]);
  const [draftSubInput, setDraftSubInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [sendingDiscord, setSendingDiscord] = useState(false);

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
          Object.keys(prev).length === 0 ? { [data.today_ist]: true } : prev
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

  // Instant client-side filtering & search (0ms chip switching!)
  const tasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const nowMs = Date.now();
    return allTasks.filter((t) => {
      if (filter === "pending" && t.status !== "pending") return false;
      if (filter === "in_progress" && t.status !== "in_progress") return false;
      if (filter === "done" && t.status !== "done") return false;
      if (filter === "high" && t.priority !== "high") return false;
      if (filter === "today" && getIstDateString(new Date(t.due_at)) !== todayKey) {
        return false;
      }
      if (
        filter === "overdue" &&
        !(
          new Date(t.due_at).getTime() < nowMs &&
          !["done", "cancelled"].includes(t.status)
        )
      ) {
        return false;
      }
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !(t.description ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allTasks, filter, search, todayKey]);

  function openNewTask(defaultDateKey?: string) {
    setEditingTask(null);
    setTitle("");
    setDescription("");
    const baseKey = defaultDateKey || todayKey;
    setDueAt(`${baseKey}T10:00`);
    setPriority("medium");
    setStatus("pending");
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
    const localDue = new Date(task.due_at);
    const pad = (n: number) => String(n).padStart(2, "0");
    setDueAt(
      `${localDue.getFullYear()}-${pad(localDue.getMonth() + 1)}-${pad(
        localDue.getDate()
      )}T${pad(localDue.getHours())}:${pad(localDue.getMinutes())}`
    );
    setPriority(task.priority);
    setStatus(task.status);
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
    if (!title.trim() || !dueAt) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        due_at: new Date(dueAt).toISOString(),
        priority,
        status,
        reminder_preset: reminderPreset,
        custom_reminder_at:
          reminderPreset === "custom" && customReminderAt
            ? new Date(customReminderAt).toISOString()
            : null,
        recurrence_type: recurrenceType,
        recurrence_days: recurrenceType === "weekly" ? recurrenceDays : [],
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
      const newDateKey = getIstDateString(new Date(dueAt));
      setExpandedDates((prev) => ({ ...prev, [newDateKey]: true }));
      showToast(editingTask ? "Task updated." : "Task created!");
      await fetchTasks();
    } catch {
      setError("Network error while saving task.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleTaskDone(task: TaskItem) {
    const nextStatus: TaskStatus = task.status === "done" ? "pending" : "done";
    const res = await fetch(`/api/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      showToast(
        nextStatus === "done"
          ? data.next_task_id
            ? "Marked done! Next repeat task scheduled."
            : "Marked done!"
          : "Reopened task."
      );
      fetchTasks();
    }
  }

  async function deleteTask(taskId: string) {
    const res = await fetch(`/api/tasks/${taskId}`, { method: "DELETE" });
    if (res.ok) {
      showToast("Task deleted.");
      fetchTasks();
    }
  }

  async function toggleSubtask(taskId: string, sub: Subtask) {
    const res = await fetch(`/api/tasks/${taskId}/subtasks`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subtask_id: sub.id, is_done: !sub.is_done }),
    });
    if (res.ok) fetchTasks();
  }

  async function addSubtask(taskId: string) {
    const text = (newSubtaskText[taskId] ?? "").trim();
    if (!text) return;
    const res = await fetch(`/api/tasks/${taskId}/subtasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: text }),
    });
    if (res.ok) {
      setNewSubtaskText((prev) => ({ ...prev, [taskId]: "" }));
      fetchTasks();
    }
  }

  async function deleteSubtask(taskId: string, subtaskId: string) {
    const res = await fetch(`/api/tasks/${taskId}/subtasks`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subtask_id: subtaskId }),
    });
    if (res.ok) fetchTasks();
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
          ? "8 AM Morning Digest sent to Discord!"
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

  // Group tasks by IST date key
  const groupedByDate = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const t of tasks) {
      const key = getIstDateString(new Date(t.due_at));
      const list = map.get(key) ?? [];
      list.push(t);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [tasks]);

  const tasksByDateMap = useMemo(
    () => new Map(groupedByDate),
    [groupedByDate]
  );

  // Calendar grid days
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
    { id: "pending", label: "Pending" },
    { id: "in_progress", label: "In Progress" },
    { id: "done", label: "Done" },
    { id: "high", label: "High Priority" },
  ];

  function renderTaskCard(task: TaskItem) {
    const isDone = task.status === "done";
    const isOverdue =
      new Date(task.due_at).getTime() < Date.now() &&
      !["done", "cancelled"].includes(task.status);
    const totalSubs = task.subtasks.length;
    const doneSubs = task.subtasks.filter((s) => s.is_done).length;
    const showDesc = Boolean(expandedTaskDesc[task.id]);

    return (
      <div
        key={task.id}
        className={`rounded-2xl border bg-surface p-4 ${
          isDone
            ? "border-hairline-light opacity-75"
            : isOverdue
            ? "border-danger-border"
            : "border-hairline"
        }`}
      >
        <div className="flex items-start gap-3">
          <button
            onClick={() => toggleTaskDone(task)}
            className="mt-0.5 shrink-0 text-violet-700 hover:scale-105"
            title={isDone ? "Mark pending" : "Mark done"}
          >
            {isDone ? (
              <CheckCircle2 className="h-5 w-5 text-mint" />
            ) : (
              <Circle className="h-5 w-5 text-muted hover:text-violet-700" />
            )}
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                  task.priority === "high"
                    ? "bg-danger-bg text-danger border-danger-border"
                    : task.priority === "medium"
                    ? "bg-lilac text-violet-700 border-violet-200"
                    : "bg-mint-bg text-mint border-mint-border"
                }`}
              >
                {task.priority}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-paper px-2 py-0.5 font-mono text-[10px] text-charcoal">
                <Clock className="h-3 w-3" />
                {formatDateTimeIST(task.due_at)}
              </span>
              {task.reminder_preset !== "none" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700 border border-violet-200">
                  <Bell className="h-3 w-3" />
                  {formatReminderLabel(task.reminder_preset, task.reminder_at)}
                  {task.reminder_sent_at ? " · Sent" : ""}
                </span>
              )}
              {formatRecurrenceLabel(task.recurrence_type, task.recurrence_days) && (
                <span className="inline-flex items-center gap-1 rounded-full bg-mint-bg px-2 py-0.5 text-[10px] font-semibold text-mint border border-mint-border">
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
              className={`text-sm font-bold ${
                isDone ? "line-through text-muted" : "text-ink"
              }`}
            >
              {task.title}
            </h3>

            {task.description && (
              <div className="mt-1 text-xs text-charcoal">
                <p className={showDesc ? "" : "line-clamp-2"}>
                  {task.description}
                </p>
                {task.description.length > 100 && (
                  <button
                    onClick={() =>
                      setExpandedTaskDesc((p) => ({ ...p, [task.id]: !p[task.id] }))
                    }
                    className="mt-0.5 font-semibold text-violet-700"
                  >
                    {showDesc ? "Show less" : "Read more"}
                  </button>
                )}
              </div>
            )}

            {/* Subtasks */}
            <div className="mt-3 space-y-1.5 border-t border-hairline-light pt-2.5">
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
                  className="flex-1 rounded-lg border border-hairline bg-alabaster px-2.5 py-1 text-xs outline-none focus:border-violet-600"
                />
                <button
                  onClick={() => addSubtask(task.id)}
                  className="rounded-lg border border-hairline bg-surface px-2.5 py-1 text-[11px] font-semibold text-violet-700 hover:bg-lilac"
                >
                  Add
                </button>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              onClick={() => openEditTask(task)}
              className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-ink"
              title="Edit task"
            >
              <Edit3 className="h-4 w-4" />
            </button>
            <button
              onClick={() => deleteTask(task.id)}
              className="rounded-lg p-1.5 text-muted hover:bg-danger-bg hover:text-danger"
              title="Delete task"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AppShell
      user={user}
      title="Founder Tasks"
      subtitle="Private tasks, subtasks & Discord reminders"
      rightSlot={
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleTestDiscord(true)}
            disabled={sendingDiscord}
            title="Send a test alert to your Discord webhook"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface px-3 py-2 text-xs font-semibold text-charcoal hover:bg-lilac hover:text-violet-700 disabled:opacity-50"
          >
            <Bell className="h-3.5 w-3.5" />
            Test Discord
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

      {/* Search + View Toggle */}
      <div className="swb-card mb-4 p-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks or descriptions..."
            className="swb-input py-2 pl-10 text-sm"
          />
        </div>
        <div className="flex items-center gap-2">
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
            title="Send 8 AM Morning Pending Tasks digest to Discord"
            className="inline-flex items-center gap-1 rounded-xl border border-hairline bg-surface px-2.5 py-2 text-xs font-semibold text-charcoal hover:bg-lilac hover:text-violet-700 disabled:opacity-50"
          >
            <Sunrise className="h-3.5 w-3.5" />
            <span className="hidden md:inline">8 AM</span>
          </button>
          <button
            onClick={() => handleSendDigest("evening")}
            disabled={sendingDiscord}
            title="Send 9 PM End-of-Day Summary + Tomorrow's tasks to Discord"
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

      {/* Filter Pills */}
      <div className="no-scrollbar mb-5 flex gap-1.5 overflow-x-auto pb-1">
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
              Click <strong>New Task</strong> to schedule your first task with
              subtasks and a Discord reminder.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {groupedByDate.map(([dateKey, items]) => {
              const isExpanded = Boolean(expandedDates[dateKey]);
              const doneCount = items.filter((i) => i.status === "done").length;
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
                      <span className="text-sm font-bold text-ink">
                        {formatIstDateHeading(dateKey, todayKey)}
                      </span>
                      <span className="rounded-full bg-lilac px-2 py-0.5 font-mono text-[10px] font-bold text-violet-700">
                        {doneCount}/{items.length}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-muted">
                      {dateKey}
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

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-muted mb-2">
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
                          <span className="text-[9px] font-mono text-muted">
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

      {/* Create / Edit Task Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-0 sm:items-center sm:p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveTask}
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-hairline bg-surface shadow-2xl"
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
                  placeholder="e.g. Review weekly real estate lead batch"
                  className="swb-input"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-charcoal">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Details, links, notes..."
                  className="swb-input resize-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal">
                    Due Date &amp; Time
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={dueAt}
                    onChange={(e) => setDueAt(e.target.value)}
                    className="swb-input"
                  />
                </div>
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
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
