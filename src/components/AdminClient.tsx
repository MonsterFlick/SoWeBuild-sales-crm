"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  XCircle,
  Users,
  Upload,
  History,
  Settings,
  UserPlus,
  Lock,
  Unlock,
  Eye,
  Pencil,
  X,
  FileSpreadsheet,
} from "lucide-react";
import { AppShell, type ShellUser } from "@/components/AppShell";
import { ThemedSelect } from "@/components/ThemedSelect";
import { formatCurrencyINR, formatDateTimeIST } from "@/lib/domain/constants";
import { normalizeIndianPhone } from "@/lib/domain/phone";
import type { WhatsAppTemplate } from "@/lib/domain/whatsapp";

type AdminTab =
  | "overview"
  | "approvals"
  | "employees"
  | "import"
  | "logs"
  | "settings";

interface NormalizedImportRow {
  place_id?: string | null;
  name: string;
  description?: string | null;
  rating?: number | null;
  reviews?: number | null;
  website?: string | null;
  phone: string;
  main_category?: string | null;
  categories?: string | null;
  address?: string | null;
  city?: string | null;
  workday_timing?: string | null;
  is_temporarily_closed?: boolean;
  is_spending_on_ads?: boolean;
  maps_link?: string | null;
  query?: string | null;
}

export function AdminClient({ user }: { user: ShellUser }) {
  const [tab, setTab] = useState<AdminTab>("overview");
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Overview
  const [overview, setOverview] = useState<{
    kpis: Record<string, number>;
    employees: Array<{
      id: string;
      full_name: string;
      is_active: boolean;
      calls_today: number;
      positives_today: number;
      won_deals: number;
    }>;
    by_city: Array<{
      city: string;
      total: number;
      positive: number;
      available: number;
    }>;
    by_vertical: Array<{
      name: string;
      rate: number;
      total: number;
      positive: number;
    }>;
  } | null>(null);

  // Approvals
  const [pendingDeals, setPendingDeals] = useState<
    Array<{
      id: string;
      quoted_amount: number | null;
      advance_amount: number | null;
      service_package: string | null;
      updated_at: string;
      owner?: { full_name: string } | null;
      lead?: { name: string; city: string; phone_normalized: string } | null;
    }>
  >([]);
  const [reviewNote, setReviewNote] = useState<Record<string, string>>({});

  // Employees
  const [employeesList, setEmployeesList] = useState<
    Array<{
      id: string;
      full_name: string;
      email: string;
      username: string;
      role: "founder" | "admin" | "employee";
      is_active: boolean;
      phone: string | null;
      profile_locked: boolean;
      aadhaar_front_url: string | null;
      aadhaar_back_url: string | null;
    }>
  >([]);
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUser, setNewUser] = useState({
    full_name: "",
    email: "",
    username: "",
    password: "",
    phone: "",
    role: "employee" as "employee" | "admin",
  });
  const [kycModalUser, setKycModalUser] = useState<(typeof employeesList)[0] | null>(null);
  const [editingUser, setEditingUser] = useState<(typeof employeesList)[0] | null>(null);
  const [editForm, setEditForm] = useState({
    full_name: "",
    email: "",
    username: "",
    phone: "",
    role: "employee" as "employee" | "admin",
    new_password: "",
  });
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Import state
  const [verticals, setVerticals] = useState<
    Array<{ id: number; name: string; rate: number }>
  >([]);
  const [importFilename, setImportFilename] = useState("");
  const [parsedRows, setParsedRows] = useState<NormalizedImportRow[]>([]);
  const [previewStats, setPreviewStats] = useState<{
    total: number;
    valid: number;
    duplicatesInFile: number;
    invalid: number;
  } | null>(null);
  const [defaultCity, setDefaultCity] = useState("");
  const [defaultVerticalId, setDefaultVerticalId] = useState<string>("");
  const [duplicateMode, setDuplicateMode] = useState<
    "skip" | "update_metadata_only"
  >("skip");
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<{
    inserted: number;
    updated: number;
    skipped: number;
    invalid: number;
  } | null>(null);

  // Call Logs
  const [callLogs, setCallLogs] = useState<
    Array<{
      id: string;
      action: string;
      status_after: string | null;
      remark: string | null;
      created_at: string;
      user?: { full_name: string } | null;
      lead?: { name: string; city: string } | null;
    }>
  >([]);

  // Settings
  const [requireKyc, setRequireKyc] = useState(false);
  const [waTemplates, setWaTemplates] = useState<WhatsAppTemplate[]>([]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const loadTabData = useCallback(async (active: AdminTab) => {
    setError(null);
    try {
      if (active === "overview") {
        const res = await fetch("/api/admin/overview");
        if (res.ok) setOverview(await res.json());
      } else if (active === "approvals") {
        const res = await fetch("/api/deals?stage=pending_approval");
        if (res.ok) {
          const data = await res.json();
          setPendingDeals(data.deals ?? []);
        }
      } else if (active === "employees") {
        const res = await fetch("/api/admin/users");
        if (res.ok) {
          const data = await res.json();
          setEmployeesList(data.users ?? []);
        }
      } else if (active === "import" || active === "settings") {
        const res = await fetch("/api/admin/settings");
        if (res.ok) {
          const data = await res.json();
          setRequireKyc(Boolean(data.require_kyc_before_calling));
          setWaTemplates(data.whatsapp_templates ?? []);
          setVerticals(data.verticals ?? []);
        }
      } else if (active === "logs") {
        const res = await fetch("/api/admin/call-logs?limit=150");
        if (res.ok) {
          const data = await res.json();
          setCallLogs(data.logs ?? []);
        }
      }
    } catch {
      setError("Failed to load admin data.");
    }
  }, []);

  useEffect(() => {
    loadTabData(tab);
  }, [tab, loadTabData]);

  async function handleReviewDeal(dealId: string, decision: "approve" | "return") {
    setError(null);
    const note = (reviewNote[dealId] ?? "").trim();
    if (decision === "return" && !note) {
      setError("Add a short reason in the note box before returning a deal.");
      return;
    }
    const res = await fetch(`/api/admin/deals/${dealId}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, admin_note: note || undefined }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Review failed");
      return;
    }
    showToast(
      decision === "approve"
        ? "Deal approved and marked Won!"
        : "Deal returned to caller with note."
    );
    loadTabData("approvals");
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newUser),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not create user");
      return;
    }
    showToast(`Created account for ${newUser.full_name}`);
    setShowAddUser(false);
    setNewUser({
      full_name: "",
      email: "",
      username: "",
      password: "",
      phone: "",
      role: "employee",
    });
    loadTabData("employees");
  }

  async function handlePatchUser(
    id: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) {
    setError(null);
    const res = await fetch(`/api/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Update failed");
      return;
    }
    showToast(successMsg);
    loadTabData("employees");
  }

  function openEditUser(emp: (typeof employeesList)[0]) {
    setEditError(null);
    setEditingUser(emp);
    setEditForm({
      full_name: emp.full_name,
      email: emp.email,
      username: emp.username,
      phone: emp.phone ?? "",
      role: emp.role === "admin" ? "admin" : "employee",
      new_password: "",
    });
  }

  async function handleSaveEditUser(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setEditError(null);
    setSavingEdit(true);

    try {
      const payload: Record<string, unknown> = {
        full_name: editForm.full_name.trim(),
        email: editForm.email.trim(),
        username: editForm.username.trim(),
        phone: editForm.phone.trim() || null,
      };
      if (editingUser.role !== "founder" && user.role === "founder") {
        payload.role = editForm.role;
      }
      if (editForm.new_password.trim()) {
        payload.new_password = editForm.new_password;
      }

      const res = await fetch(`/api/admin/users/${editingUser.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setEditError(data.error || "Could not update employee");
        return;
      }
      showToast(`Updated ${editForm.full_name.trim()}`);
      setEditingUser(null);
      loadTabData("employees");
    } catch {
      setEditError("Network error while saving changes.");
    } finally {
      setSavingEdit(false);
    }
  }

  function mapRawRecord(raw: Record<string, unknown>): NormalizedImportRow | null {
    const get = (...keys: string[]) => {
      for (const k of keys) {
        if (raw[k] !== undefined && raw[k] !== null && String(raw[k]).trim() !== "") {
          return raw[k];
        }
      }
      return undefined;
    };

    const name = get("name", "Name", "business_name", "Business Name");
    const phone = get("phone", "Phone", "phone_number", "Phone Number", "mobile");
    if (!name || !phone) return null;

    const ratingVal = Number(get("rating", "Rating"));
    const reviewsVal = Number(get("reviews", "Reviews"));

    return {
      place_id: get("place_id", "placeId") ? String(get("place_id", "placeId")) : null,
      name: String(name).trim(),
      description: get("description", "Description") ? String(get("description", "Description")) : null,
      rating: Number.isFinite(ratingVal) && ratingVal > 0 ? ratingVal : null,
      reviews: Number.isFinite(reviewsVal) && reviewsVal >= 0 ? Math.round(reviewsVal) : 0,
      website: get("website", "Website") ? String(get("website", "Website")) : null,
      phone: String(phone).trim(),
      main_category: get("main_category", "category", "Main Category") ? String(get("main_category", "category", "Main Category")) : null,
      categories: get("categories", "Categories") ? String(get("categories", "Categories")) : null,
      address: get("address", "Address") ? String(get("address", "Address")) : null,
      city: get("city", "City") ? String(get("city", "City")) : null,
      workday_timing: get("workday_timing", "timing", "Hours") ? String(get("workday_timing", "timing", "Hours")) : null,
      is_temporarily_closed: Boolean(get("is_temporarily_closed") === true || String(get("is_temporarily_closed")).toLowerCase() === "true"),
      is_spending_on_ads: Boolean(get("is_spending_on_ads") === true || String(get("is_spending_on_ads")).toLowerCase() === "true"),
      maps_link: get("link", "maps_link", "Google Maps Link") ? String(get("link", "maps_link", "Google Maps Link")) : null,
      query: get("query", "Query") ? String(get("query", "Query")) : null,
    };
  }

  async function handleFileSelect(file: File) {
    setError(null);
    setImportResult(null);
    setImportFilename(file.name);

    try {
      let rawRecords: Array<Record<string, unknown>> = [];
      const lower = file.name.toLowerCase();

      if (lower.endsWith(".json")) {
        const text = await file.text();
        const json = JSON.parse(text);
        rawRecords = Array.isArray(json)
          ? json
          : Array.isArray(json.leads)
          ? json.leads
          : Array.isArray(json.data)
          ? json.data
          : [json];
      } else if (lower.endsWith(".csv")) {
        const Papa = (await import("papaparse")).default;
        const text = await file.text();
        const parsed = Papa.parse<Record<string, unknown>>(text, {
          header: true,
          skipEmptyLines: true,
        });
        rawRecords = parsed.data;
      } else if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
        const XLSX = await import("xlsx");
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: "array" });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        rawRecords = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      } else {
        setError("Unsupported file. Upload .csv, .json, or .xlsx");
        return;
      }

      const validRows: NormalizedImportRow[] = [];
      const seenPhones = new Set<string>();
      const seenPlaces = new Set<string>();
      let dupes = 0;
      let invalid = 0;

      for (const rec of rawRecords) {
        const mapped = mapRawRecord(rec);
        if (!mapped) {
          invalid += 1;
          continue;
        }
        const norm = normalizeIndianPhone(mapped.phone);
        if (!norm) {
          invalid += 1;
          continue;
        }
        if (seenPhones.has(norm) || (mapped.place_id && seenPlaces.has(mapped.place_id))) {
          dupes += 1;
          continue;
        }
        seenPhones.add(norm);
        if (mapped.place_id) seenPlaces.add(mapped.place_id);
        validRows.push(mapped);
      }

      setParsedRows(validRows);
      setPreviewStats({
        total: rawRecords.length,
        valid: validRows.length,
        duplicatesInFile: dupes,
        invalid,
      });
    } catch (err) {
      console.error(err);
      setError("Could not parse file. Please check the file format.");
    }
  }

  async function runImport() {
    if (parsedRows.length === 0) return;
    setImporting(true);
    setError(null);
    const CHUNK = 250;
    const totals = { inserted: 0, updated: 0, skipped: 0, invalid: 0 };

    try {
      for (let i = 0; i < parsedRows.length; i += CHUNK) {
        const slice = parsedRows.slice(i, i + CHUNK);
        const isLast = i + CHUNK >= parsedRows.length;
        setImportProgress(
          `Uploading ${Math.min(i + CHUNK, parsedRows.length)} / ${parsedRows.length}...`
        );
        const res = await fetch("/api/admin/leads/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filename: importFilename,
            duplicate_mode: duplicateMode,
            default_city: defaultCity.trim() || undefined,
            default_vertical_id: defaultVerticalId
              ? Number(defaultVerticalId)
              : null,
            log_summary: isLast,
            rows: slice,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Import failed mid-batch");
          break;
        }
        totals.inserted += data.inserted ?? 0;
        totals.updated += data.updated ?? 0;
        totals.skipped += data.skipped ?? 0;
        totals.invalid += data.invalid ?? 0;
      }
      setImportResult(totals);
      showToast(`Imported ${totals.inserted} new leads!`);
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  }

  async function handleSaveSettings() {
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        require_kyc_before_calling: requireKyc,
        whatsapp_templates: waTemplates,
      }),
    });
    if (res.ok) showToast("Settings saved.");
    else setError("Could not save settings.");
  }

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "overview", label: "Overview", icon: BarChart3 },
    { id: "approvals", label: "Approvals", icon: CheckCircle2 },
    { id: "employees", label: "Employees", icon: Users },
    { id: "import", label: "Import", icon: Upload },
    { id: "logs", label: "Call Logs", icon: History },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  return (
    <AppShell
      user={user}
      title="Admin Console"
      subtitle="Team performance, deal approvals, KYC & lead imports"
    >
      {toast && (
        <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-alabaster shadow-lg lg:bottom-6">
          {toast}
        </div>
      )}

      {/* Tabs */}
      <div className="no-scrollbar mb-5 flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold ${
                active
                  ? "border-violet-600 bg-violet-700 text-white"
                  : "border-hairline bg-surface text-charcoal hover:bg-paper"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger">
          {error}
        </div>
      )}

      {/* OVERVIEW */}
      {tab === "overview" && overview && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: "Total Leads", value: overview.kpis.total_leads, sub: `${overview.kpis.available_leads} available` },
              { label: "Calls Today", value: overview.kpis.calls_today, sub: `${overview.kpis.positive_rate}% positive rate` },
              { label: "Pending Approvals", value: overview.kpis.pending_approvals, sub: "Awaiting review" },
              { label: "Won Revenue", value: formatCurrencyINR(overview.kpis.won_revenue), sub: `${overview.kpis.won_count} closed deals` },
            ].map((card) => (
              <div key={card.label} className="swb-card p-4">
                <p className="text-xs font-semibold text-muted">{card.label}</p>
                <p className="mt-1 font-mono text-2xl font-bold text-ink">
                  {card.value}
                </p>
                <p className="mt-0.5 text-[11px] text-charcoal">{card.sub}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="swb-card p-4 sm:p-5">
              <h2 className="mb-3 text-sm font-bold text-ink">Team Today</h2>
              <div className="space-y-2.5">
                {overview.employees.map((e) => (
                  <div
                    key={e.id}
                    className="flex items-center justify-between rounded-xl bg-paper px-3 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-ink">{e.full_name}</p>
                      <p className="text-[11px] text-muted">
                        {e.is_active ? "Active" : "Inactive"} · {e.won_deals} won deals
                      </p>
                    </div>
                    <div className="text-right font-mono">
                      <p className="font-bold text-violet-700">
                        {e.calls_today} calls
                      </p>
                      <p className="text-[11px] text-mint">
                        {e.positives_today} positive
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="swb-card p-4 sm:p-5">
              <h2 className="mb-3 text-sm font-bold text-ink">Top Verticals</h2>
              <div className="space-y-2">
                {overview.by_vertical.map((v) => (
                  <div
                    key={v.name}
                    className="flex items-center justify-between rounded-xl bg-paper px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-ink">{v.name}</span>
                    <span className="font-mono text-charcoal">
                      {v.total} leads · {v.positive} pos
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* APPROVALS */}
      {tab === "approvals" && (
        <div className="space-y-3">
          {pendingDeals.length === 0 ? (
            <div className="swb-card p-10 text-center text-sm text-charcoal">
              No deals waiting for Admin approval right now.
            </div>
          ) : (
            pendingDeals.map((d) => (
              <div key={d.id} className="swb-card p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-ink">
                      {d.lead?.name}
                    </h3>
                    <p className="text-xs text-muted">
                      {d.lead?.city} · Closed by{" "}
                      <strong className="text-ink">{d.owner?.full_name}</strong>{" "}
                      · {formatDateTimeIST(d.updated_at)}
                    </p>
                  </div>
                  <div className="text-right font-mono text-xs">
                    <p className="font-bold text-ink">
                      Quoted: {formatCurrencyINR(d.quoted_amount)}
                    </p>
                    <p className="text-mint">
                      Advance: {formatCurrencyINR(d.advance_amount)}
                    </p>
                  </div>
                </div>
                {d.service_package && (
                  <p className="text-xs font-medium text-violet-700">
                    Package: {d.service_package}
                  </p>
                )}
                <input
                  value={reviewNote[d.id] ?? ""}
                  onChange={(e) =>
                    setReviewNote((p) => ({ ...p, [d.id]: e.target.value }))
                  }
                  placeholder="Optional approval note (required if returning)"
                  className="swb-input py-2 text-xs"
                />
                <div className="flex gap-2">
                  <button
                    onClick={() => handleReviewDeal(d.id, "approve")}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-mint py-2.5 text-xs font-semibold text-white hover:opacity-90"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Approve (Won)
                  </button>
                  <button
                    onClick={() => handleReviewDeal(d.id, "return")}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-danger-border bg-danger-bg py-2.5 text-xs font-semibold text-danger"
                  >
                    <XCircle className="h-4 w-4" />
                    Return with Note
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* EMPLOYEES */}
      {tab === "employees" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => setShowAddUser(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-700 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-800"
            >
              <UserPlus className="h-4 w-4" />
              Add Employee
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {employeesList.map((emp) => (
              <div key={emp.id} className="swb-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-ink">{emp.full_name}</p>
                      <span className="rounded-full border border-hairline bg-paper px-2 py-0.5 text-[9px] font-bold uppercase text-charcoal">
                        {emp.role}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-muted">
                      @{emp.username} · {emp.email}
                      {emp.phone ? ` · ${emp.phone}` : ""}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      emp.is_active
                        ? "bg-mint-bg text-mint border border-mint-border"
                        : "bg-danger-bg text-danger border border-danger-border"
                    }`}
                  >
                    {emp.is_active ? "Active" : "Inactive"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(user.role === "founder" || emp.role === "employee") && (
                    <button
                      onClick={() => openEditUser(emp)}
                      className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-surface px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-lilac"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  )}
                  <button
                    onClick={() =>
                      handlePatchUser(
                        emp.id,
                        { is_active: !emp.is_active },
                        emp.is_active
                          ? "Employee deactivated & logged out."
                          : "Employee activated."
                      )
                    }
                    className="rounded-lg border border-hairline bg-paper px-3 py-1.5 text-xs font-semibold text-ink hover:bg-lilac"
                  >
                    {emp.is_active ? "Deactivate" : "Activate"}
                  </button>
                  <button
                    onClick={() =>
                      handlePatchUser(
                        emp.id,
                        { profile_locked: !emp.profile_locked },
                        emp.profile_locked
                          ? "Profile unlocked for employee."
                          : "Profile locked."
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-paper px-3 py-1.5 text-xs font-semibold text-ink hover:bg-lilac"
                  >
                    {emp.profile_locked ? (
                      <Unlock className="h-3.5 w-3.5" />
                    ) : (
                      <Lock className="h-3.5 w-3.5" />
                    )}
                    {emp.profile_locked ? "Unlock KYC" : "Lock KYC"}
                  </button>
                  <button
                    onClick={() => setKycModalUser(emp)}
                    className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-lilac px-3 py-1.5 text-xs font-semibold text-violet-700"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    View KYC
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* IMPORT LEADS */}
      {tab === "import" && (
        <div className="mx-auto max-w-2xl space-y-4">
          <div className="swb-card p-5 space-y-4">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-violet-700" />
              <h2 className="text-base font-bold text-ink">
                Import Leads (CSV / JSON / XLSX)
              </h2>
            </div>
            <p className="text-xs text-charcoal">
              Files are parsed locally in your browser and checked for duplicates
              by <span className="font-mono">place_id</span> and normalized 10-digit
              phone number. Existing call status and history are never overwritten.
            </p>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-charcoal">
                  Default City (optional override)
                </label>
                <input
                  value={defaultCity}
                  onChange={(e) => setDefaultCity(e.target.value)}
                  placeholder="e.g. Navi Mumbai"
                  className="swb-input py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-charcoal">
                  Default Vertical (optional override)
                </label>
                <ThemedSelect
                  value={defaultVerticalId}
                  onChange={setDefaultVerticalId}
                  options={[
                    { value: "", label: "Auto-detect from category" },
                    ...verticals.map((v) => ({
                      value: String(v.id),
                      label: v.name,
                    })),
                  ]}
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-charcoal">
                Duplicate Handling Mode
              </label>
              <ThemedSelect
                value={duplicateMode}
                onChange={(v) =>
                  setDuplicateMode(v as "skip" | "update_metadata_only")
                }
                options={[
                  { value: "skip", label: "Skip duplicates (Recommended)" },
                  {
                    value: "update_metadata_only",
                    label: "Update business info only (keep call history)",
                  },
                ]}
              />
            </div>

            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-violet-200 bg-violet-50/50 p-6 text-center hover:bg-lilac">
              <Upload className="mb-2 h-6 w-6 text-violet-700" />
              <span className="text-sm font-semibold text-ink">
                {importFilename || "Choose .csv, .json, or .xlsx file"}
              </span>
              <span className="mt-0.5 text-xs text-muted">
                Supports Google Maps scraper exports directly
              </span>
              <input
                type="file"
                accept=".csv,.json,.xlsx,.xls"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileSelect(file);
                }}
              />
            </label>

            {previewStats && (
              <div className="rounded-xl border border-hairline bg-paper p-4">
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <div>
                    <p className="text-muted">Total Rows</p>
                    <p className="font-mono text-base font-bold text-ink">
                      {previewStats.total}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted">Ready to Send</p>
                    <p className="font-mono text-base font-bold text-mint">
                      {previewStats.valid}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted">In-File Dupes</p>
                    <p className="font-mono text-base font-bold text-warning">
                      {previewStats.duplicatesInFile}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted">Invalid</p>
                    <p className="font-mono text-base font-bold text-danger">
                      {previewStats.invalid}
                    </p>
                  </div>
                </div>
                <button
                  onClick={runImport}
                  disabled={importing || parsedRows.length === 0}
                  className="mt-4 w-full rounded-xl bg-violet-700 py-2.5 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-50"
                >
                  {importing
                    ? importProgress || "Importing..."
                    : `Import ${parsedRows.length} Leads`}
                </button>
              </div>
            )}

            {importResult && (
              <div className="rounded-xl border border-mint-border bg-mint-bg p-4 text-xs text-mint">
                <strong>Import complete:</strong> {importResult.inserted} new
                inserted · {importResult.updated} updated · {importResult.skipped}{" "}
                duplicates skipped · {importResult.invalid} invalid.
              </div>
            )}
          </div>
        </div>
      )}

      {/* CALL LOGS */}
      {tab === "logs" && (
        <div className="swb-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-hairline bg-paper text-charcoal">
                <tr>
                  <th className="px-4 py-3 font-semibold">Time (IST)</th>
                  <th className="px-4 py-3 font-semibold">Caller</th>
                  <th className="px-4 py-3 font-semibold">Lead</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Remark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline-light">
                {callLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-muted">
                      {formatDateTimeIST(log.created_at)}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-ink">
                      {log.user?.full_name ?? "-"}
                    </td>
                    <td className="px-4 py-2.5 text-charcoal">
                      {log.lead?.name ?? "-"}{" "}
                      <span className="text-muted">({log.lead?.city})</span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-violet-700">
                      {log.status_after ?? log.action}
                    </td>
                    <td className="px-4 py-2.5 text-charcoal">
                      {log.remark ?? "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SETTINGS */}
      {tab === "settings" && (
        <div className="mx-auto max-w-2xl space-y-4">
          <div className="swb-card p-5 space-y-4">
            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl bg-paper p-3.5">
              <div>
                <p className="text-sm font-bold text-ink">
                  Require KYC Before Calling
                </p>
                <p className="text-xs text-muted">
                  When enabled, employees must complete &amp; lock their profile
                  + Aadhaar upload before loading leads.
                </p>
              </div>
              <input
                type="checkbox"
                checked={requireKyc}
                onChange={(e) => setRequireKyc(e.target.checked)}
                className="h-5 w-5 accent-violet-600"
              />
            </label>

            <div className="space-y-3 border-t border-hairline-light pt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-charcoal">
                WhatsApp Pitch Templates
              </p>
              <p className="text-[11px] text-muted">
                Placeholders supported: <code>{"{{name}}"}</code>,{" "}
                <code>{"{{city}}"}</code>, <code>{"{{caller}}"}</code>
              </p>
              {waTemplates.map((tpl, idx) => (
                <div key={tpl.id} className="space-y-1.5 rounded-xl bg-paper p-3">
                  <input
                    value={tpl.label}
                    onChange={(e) => {
                      const next = [...waTemplates];
                      next[idx] = { ...tpl, label: e.target.value };
                      setWaTemplates(next);
                    }}
                    className="swb-input py-1.5 text-xs font-semibold"
                  />
                  <textarea
                    rows={3}
                    value={tpl.body}
                    onChange={(e) => {
                      const next = [...waTemplates];
                      next[idx] = { ...tpl, body: e.target.value };
                      setWaTemplates(next);
                    }}
                    className="swb-input py-2 text-xs"
                  />
                </div>
              ))}
            </div>

            <button
              onClick={handleSaveSettings}
              className="w-full rounded-xl bg-violet-700 py-2.5 text-sm font-semibold text-white hover:bg-violet-800"
            >
              Save Settings
            </button>
          </div>
        </div>
      )}

      {/* Add Employee Modal */}
      {showAddUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreateUser}
            className="w-full max-w-md rounded-2xl border border-hairline bg-surface p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">Add Employee</h3>
              <button type="button" onClick={() => setShowAddUser(false)}>
                <X className="h-5 w-5 text-muted" />
              </button>
            </div>
            <input
              required
              placeholder="Full Name"
              value={newUser.full_name}
              onChange={(e) =>
                setNewUser({ ...newUser, full_name: e.target.value })
              }
              className="swb-input py-2 text-sm"
            />
            <input
              required
              type="email"
              placeholder="Email ID"
              value={newUser.email}
              onChange={(e) =>
                setNewUser({ ...newUser, email: e.target.value })
              }
              className="swb-input py-2 text-sm"
            />
            <input
              required
              placeholder="Username (e.g. rohit.swb)"
              value={newUser.username}
              onChange={(e) =>
                setNewUser({ ...newUser, username: e.target.value })
              }
              className="swb-input py-2 text-sm font-mono"
            />
            <input
              placeholder="Phone (optional)"
              value={newUser.phone}
              onChange={(e) =>
                setNewUser({ ...newUser, phone: e.target.value })
              }
              className="swb-input py-2 text-sm font-mono"
            />
            <input
              required
              type="password"
              minLength={6}
              placeholder="Temporary Password (min 6 chars)"
              value={newUser.password}
              onChange={(e) =>
                setNewUser({ ...newUser, password: e.target.value })
              }
              className="swb-input py-2 text-sm"
            />
            <ThemedSelect
              value={newUser.role}
              onChange={(v) =>
                setNewUser({
                  ...newUser,
                  role: v as "employee" | "admin",
                })
              }
              options={[
                { value: "employee", label: "Employee (Caller)" },
                ...(user.role === "founder"
                  ? [{ value: "admin", label: "Admin" }]
                  : []),
              ]}
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-violet-700 py-2.5 text-sm font-semibold text-white hover:bg-violet-800"
            >
              Create Account
            </button>
          </form>
        </div>
      )}

      {/* Edit Employee Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveEditUser}
            className="w-full max-w-md rounded-2xl border border-hairline bg-surface p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-ink">Edit Employee</h3>
                <p className="text-xs text-muted">@{editingUser.username}</p>
              </div>
              <button type="button" onClick={() => setEditingUser(null)}>
                <X className="h-5 w-5 text-muted" />
              </button>
            </div>

            {editError && (
              <div className="rounded-xl border border-danger-border bg-danger-bg px-3 py-2 text-xs font-medium text-danger">
                {editError}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-charcoal">
                Full Name
              </label>
              <input
                required
                minLength={2}
                placeholder="Full Name"
                value={editForm.full_name}
                onChange={(e) =>
                  setEditForm({ ...editForm, full_name: e.target.value })
                }
                className="swb-input py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-charcoal">
                Email ID
              </label>
              <input
                required
                type="email"
                placeholder="Email ID"
                value={editForm.email}
                onChange={(e) =>
                  setEditForm({ ...editForm, email: e.target.value })
                }
                className="swb-input py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-charcoal">
                Username
              </label>
              <input
                required
                minLength={2}
                placeholder="Username (e.g. rohit.swb)"
                value={editForm.username}
                onChange={(e) =>
                  setEditForm({ ...editForm, username: e.target.value })
                }
                className="swb-input py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-charcoal">
                Phone (optional)
              </label>
              <input
                placeholder="Phone (optional)"
                value={editForm.phone}
                onChange={(e) =>
                  setEditForm({ ...editForm, phone: e.target.value })
                }
                className="swb-input py-2 text-sm font-mono"
              />
            </div>

            {editingUser.role !== "founder" && user.role === "founder" && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-charcoal">
                  Role
                </label>
                <ThemedSelect
                  value={editForm.role}
                  onChange={(v) =>
                    setEditForm({
                      ...editForm,
                      role: v as "employee" | "admin",
                    })
                  }
                  options={[
                    { value: "employee", label: "Employee (Caller)" },
                    { value: "admin", label: "Admin" },
                  ]}
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-charcoal">
                Reset Password (optional)
              </label>
              <input
                type="password"
                minLength={6}
                placeholder="Leave blank to keep current password"
                value={editForm.new_password}
                onChange={(e) =>
                  setEditForm({ ...editForm, new_password: e.target.value })
                }
                className="swb-input py-2 text-sm"
              />
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="flex-1 rounded-xl border border-hairline bg-paper py-2.5 text-sm font-semibold text-ink hover:bg-lilac"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="flex-1 rounded-xl bg-violet-700 py-2.5 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-60"
              >
                {savingEdit ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* KYC Viewer Modal */}
      {kycModalUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-hairline bg-surface p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-ink">
                  {kycModalUser.full_name}
                </h3>
                <p className="text-xs text-muted">
                  {kycModalUser.email} · {kycModalUser.phone ?? "No phone"}
                </p>
              </div>
              <button onClick={() => setKycModalUser(null)}>
                <X className="h-5 w-5 text-muted" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {(["front", "back"] as const).map((side) => {
                const url =
                  side === "front"
                    ? kycModalUser.aadhaar_front_url
                    : kycModalUser.aadhaar_back_url;
                return (
                  <div
                    key={side}
                    className="rounded-xl border border-hairline bg-paper p-2.5"
                  >
                    <p className="mb-1.5 text-xs font-semibold capitalize text-charcoal">
                      Aadhaar {side}
                    </p>
                    {url ? (
                      <a href={url} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={url}
                          alt={`Aadhaar ${side}`}
                          className="h-36 w-full rounded-lg object-cover"
                        />
                      </a>
                    ) : (
                      <div className="flex h-36 items-center justify-center text-xs text-muted">
                        Not uploaded
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
