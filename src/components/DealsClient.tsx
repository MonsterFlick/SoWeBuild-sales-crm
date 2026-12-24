"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Handshake,
  PhoneCall,
  MessageCircle,
  CalendarClock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Send,
  X,
  Plus,
} from "lucide-react";
import { AppShell, type ShellUser } from "@/components/AppShell";
import { ThemedSelect } from "@/components/ThemedSelect";
import {
  DEAL_STAGES,
  type DealStageValue,
  formatCurrencyINR,
  formatDateTimeIST,
} from "@/lib/domain/constants";
import { buildTelHref, formatIndianPhone } from "@/lib/domain/phone";
import {
  buildWhatsAppHref,
  DEFAULT_WHATSAPP_TEMPLATES,
  renderWhatsAppMessage,
  type WhatsAppTemplate,
} from "@/lib/domain/whatsapp";

interface DealNote {
  id: string;
  note: string;
  note_type: string;
  created_at: string;
  author?: { full_name: string } | null;
}

interface DealItem {
  id: string;
  stage: DealStageValue;
  service_package: string | null;
  quoted_amount: number | null;
  advance_amount: number | null;
  next_followup_at: string | null;
  admin_note: string | null;
  lost_reason: string | null;
  updated_at: string;
  owner?: { id: string; full_name: string; email: string } | null;
  lead?: {
    id: string;
    name: string;
    phone_normalized: string;
    city: string;
    main_category: string | null;
    has_website: boolean;
    website: string | null;
    last_remark: string | null;
    vertical?: { name: string; rate: number } | null;
  } | null;
  notes: DealNote[];
}

const STAGE_BADGE: Record<string, string> = {
  new_positive: "bg-lilac text-violet-700 border-violet-200",
  follow_up: "bg-warning-bg text-warning border-warning-border",
  proposal_sent: "bg-violet-50 text-violet-700 border-violet-200",
  negotiation: "bg-violet-50 text-violet-800 border-violet-300",
  pending_approval: "bg-warning-bg text-warning border-warning-border",
  won: "bg-mint-bg text-mint border-mint-border",
  lost: "bg-danger-bg text-danger border-danger-border",
};

export function DealsClient({ user }: { user: ShellUser }) {
  const [allDeals, setAllDeals] = useState<DealItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [stageTab, setStageTab] = useState("all");
  const [selectedDeal, setSelectedDeal] = useState<DealItem | null>(null);
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>(
    DEFAULT_WHATSAPP_TEMPLATES
  );
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [verticals, setVerticals] = useState<Array<{ id: number; name: string }>>([]);

  // Manual Add Deal modal state
  const [showAddDeal, setShowAddDeal] = useState(false);
  const [manualSaving, setManualSaving] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const [manualForm, setManualForm] = useState({
    business_name: "",
    phone: "",
    city: "",
    vertical_id: "",
    website: "",
    stage: "new_positive",
    service_package: "",
    quoted_amount: "",
    advance_amount: "",
    next_followup_at: "",
    note: "",
  });

  // Form state for editing selected deal
  const [stage, setStage] = useState<string>("new_positive");
  const [servicePackage, setServicePackage] = useState("");
  const [quotedAmount, setQuotedAmount] = useState("");
  const [advanceAmount, setAdvanceAmount] = useState("");
  const [nextFollowup, setNextFollowup] = useState("");
  const [lostReason, setLostReason] = useState("");
  const [newNote, setNewNote] = useState("");
  const [saving, setSaving] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const fetchDeals = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/deals");
      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }
      const data = await res.json();
      setAllDeals(data.deals ?? []);
      if (Array.isArray(data.verticals)) setVerticals(data.verticals);
      if (Array.isArray(data.whatsapp_templates) && data.whatsapp_templates.length > 0) {
        setTemplates(data.whatsapp_templates);
      }
      if (selectedDeal) {
        const refreshed = (data.deals ?? []).find(
          (d: DealItem) => d.id === selectedDeal.id
        );
        if (refreshed) setSelectedDeal(refreshed);
      }
    } catch {
      setError("Could not load deals.");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    fetchDeals();
  }, [fetchDeals]);

  // Instant client-side stage chip filtering (0ms!)
  const deals = React.useMemo(() => {
    if (stageTab === "all") return allDeals;
    if (stageTab === "followup_due") {
      const endOfToday = new Date();
      endOfToday.setHours(23, 59, 59, 999);
      return allDeals.filter(
        (d) =>
          !["won", "lost", "pending_approval"].includes(d.stage) &&
          d.next_followup_at &&
          new Date(d.next_followup_at).getTime() <= endOfToday.getTime()
      );
    }
    return allDeals.filter((d) => d.stage === stageTab);
  }, [allDeals, stageTab]);

  function openDeal(deal: DealItem) {
    setSelectedDeal(deal);
    setStage(deal.stage);
    setServicePackage(deal.service_package ?? "");
    setQuotedAmount(
      deal.quoted_amount !== null && deal.quoted_amount !== undefined
        ? String(deal.quoted_amount)
        : ""
    );
    setAdvanceAmount(
      deal.advance_amount !== null && deal.advance_amount !== undefined
        ? String(deal.advance_amount)
        : ""
    );
    setNextFollowup(
      deal.next_followup_at
        ? new Date(deal.next_followup_at).toISOString().slice(0, 16)
        : ""
    );
    setLostReason(deal.lost_reason ?? "");
    setNewNote("");
    setError(null);
  }

  async function saveDealChanges(overrideStage?: string) {
    if (!selectedDeal) return;
    setSaving(true);
    setError(null);
    const targetStage = overrideStage ?? stage;
    try {
      const res = await fetch(`/api/deals/${selectedDeal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stage: targetStage === "won" ? undefined : targetStage,
          service_package: servicePackage || null,
          quoted_amount: quotedAmount ? Number(quotedAmount) : null,
          advance_amount: advanceAmount ? Number(advanceAmount) : null,
          next_followup_at: nextFollowup || null,
          lost_reason: targetStage === "lost" ? lostReason || null : null,
          note: newNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update deal");
        return;
      }
      showToast(
        overrideStage === "pending_approval"
          ? "Sent to Admin for deal approval!"
          : "Deal updated."
      );
      setNewNote("");
      await fetchDeals();
      if (overrideStage === "pending_approval") {
        setSelectedDeal(null);
      }
    } catch {
      setError("Network error while saving deal.");
    } finally {
      setSaving(false);
    }
  }

  async function addQuickNote() {
    if (!selectedDeal || !newNote.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/deals/${selectedDeal.id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: newNote.trim() }),
      });
      if (res.ok) {
        setNewNote("");
        showToast("Note added.");
        await fetchDeals();
      }
    } finally {
      setSaving(false);
    }
  }

  const tabs = [
    { id: "all", label: "All" },
    { id: "followup_due", label: "Follow Up Due" },
    { id: "new_positive", label: "New" },
    { id: "follow_up", label: "Follow Up" },
    { id: "proposal_sent", label: "Proposal" },
    { id: "pending_approval", label: "Pending Approval" },
    { id: "won", label: "Won" },
    { id: "lost", label: "Lost" },
  ];

  const followupTemplate =
    templates.find((t) => t.id === "followup_demo") ?? templates[0];

  async function handleCreateManualDeal(e: React.FormEvent) {
    e.preventDefault();
    setManualSaving(true);
    setManualError(null);
    try {
      const res = await fetch("/api/deals/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          business_name: manualForm.business_name.trim(),
          phone: manualForm.phone.trim(),
          city: manualForm.city.trim(),
          vertical_id: manualForm.vertical_id ? Number(manualForm.vertical_id) : null,
          website: manualForm.website.trim() || null,
          stage: manualForm.stage,
          service_package: manualForm.service_package.trim() || null,
          quoted_amount: manualForm.quoted_amount ? Number(manualForm.quoted_amount) : null,
          advance_amount: manualForm.advance_amount ? Number(manualForm.advance_amount) : null,
          next_followup_at: manualForm.next_followup_at || null,
          note: manualForm.note.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setManualError(data.error || "Could not add deal");
        return;
      }
      setShowAddDeal(false);
      setManualForm({
        business_name: "",
        phone: "",
        city: "",
        vertical_id: "",
        website: "",
        stage: "new_positive",
        service_package: "",
        quoted_amount: "",
        advance_amount: "",
        next_followup_at: "",
        note: "",
      });
      showToast("Manual deal added!");
      await fetchDeals();
    } catch {
      setManualError("Network error while adding deal.");
    } finally {
      setManualSaving(false);
    }
  }

  return (
    <AppShell
      user={user}
      title="Positive Leads & Deals"
      subtitle={
        user.role === "admin" || user.role === "founder"
          ? "Team-wide positive pipeline"
          : "Your positive leads & active deals"
      }
      rightSlot={
        <button
          onClick={() => {
            setManualError(null);
            setShowAddDeal(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-violet-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-800"
        >
          <Plus className="h-4 w-4" />
          Add Deal
        </button>
      }
    >
      {toast && (
        <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-alabaster shadow-lg lg:bottom-6">
          {toast}
        </div>
      )}

      {/* Stage Filter Tabs */}
      <div className="no-scrollbar mb-5 flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setStageTab(t.id)}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
              stageTab === t.id
                ? "border-violet-600 bg-violet-700 text-white"
                : "border-hairline bg-surface text-charcoal hover:bg-paper"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="swb-card h-36 animate-pulse bg-paper" />
          ))}
        </div>
      ) : deals.length === 0 ? (
        <div className="swb-card p-10 text-center">
          <Handshake className="mx-auto mb-3 h-8 w-8 text-muted" />
          <p className="text-base font-bold text-ink">No deals in this view</p>
          <p className="mt-1 text-sm text-charcoal">
            Mark a lead as Positive in your calling queue to move it here.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {deals.map((deal) => (
            <article
              key={deal.id}
              onClick={() => openDeal(deal)}
              className="swb-card cursor-pointer p-4 sm:p-5 hover:border-violet-300"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-base font-bold text-ink">
                    {deal.lead?.name ?? "Unnamed Lead"}
                  </h2>
                  <p className="text-xs text-muted">
                    {deal.lead?.city}
                    {deal.lead?.vertical ? ` · ${deal.lead.vertical.name}` : ""}
                    {(user.role === "admin" || user.role === "founder") && deal.owner
                      ? ` · Owner: ${deal.owner.full_name}`
                      : ""}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    STAGE_BADGE[deal.stage] ?? "bg-paper text-charcoal"
                  }`}
                >
                  {DEAL_STAGES.find((s) => s.value === deal.stage)?.label ??
                    deal.stage}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-paper p-3 text-xs">
                <div>
                  <p className="text-muted">Quoted</p>
                  <p className="font-mono font-semibold text-ink">
                    {formatCurrencyINR(deal.quoted_amount)}
                  </p>
                </div>
                <div>
                  <p className="text-muted">Advance</p>
                  <p className="font-mono font-semibold text-ink">
                    {formatCurrencyINR(deal.advance_amount)}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-charcoal">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock className="h-3.5 w-3.5 text-muted" />
                  Follow-up: {formatDateTimeIST(deal.next_followup_at)}
                </span>
                {deal.service_package && (
                  <span className="font-medium text-violet-700">
                    {deal.service_package}
                  </span>
                )}
              </div>

              {deal.admin_note && (
                <div className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-warning-border bg-warning-bg px-2.5 py-1.5 text-[11px] text-warning">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>Admin note: {deal.admin_note}</span>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Deal Detail Drawer */}
      {selectedDeal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-0 sm:items-center sm:p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-hairline bg-surface shadow-2xl">
            <div className="sticky top-0 flex items-start justify-between gap-3 border-b border-hairline-light bg-surface px-5 py-4">
              <div className="min-w-0">
                <h3 className="truncate text-lg font-extrabold text-ink">
                  {selectedDeal.lead?.name}
                </h3>
                <p className="font-mono text-xs text-muted">
                  {selectedDeal.lead?.phone_normalized
                    ? formatIndianPhone(selectedDeal.lead.phone_normalized)
                    : "-"}{" "}
                  · {selectedDeal.lead?.city}
                </p>
              </div>
              <button
                onClick={() => setSelectedDeal(null)}
                className="rounded-lg p-1.5 text-muted hover:bg-paper"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              {error && (
                <div className="rounded-xl border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger">
                  {error}
                </div>
              )}

              {/* Quick Contact Row */}
              {selectedDeal.lead?.phone_normalized && (
                <div className="flex flex-wrap gap-2">
                  <a
                    href={buildTelHref(selectedDeal.lead.phone_normalized)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-violet-700 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-800"
                  >
                    <PhoneCall className="h-3.5 w-3.5" />
                    Call Client
                  </a>
                  <a
                    href={buildWhatsAppHref(
                      selectedDeal.lead.phone_normalized,
                      renderWhatsAppMessage(followupTemplate?.body ?? "", {
                        name: selectedDeal.lead.name,
                        city: selectedDeal.lead.city,
                        caller: user.full_name.split(" ")[0] || user.full_name,
                      })
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-mint px-3 py-2 text-xs font-semibold text-white hover:opacity-90"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp Follow-up
                  </a>
                </div>
              )}

              {/* Fields */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal">
                    Deal Stage
                  </label>
                  <ThemedSelect
                    value={stage}
                    disabled={
                      selectedDeal.stage === "won" &&
                      user.role !== "admin" &&
                      user.role !== "founder"
                    }
                    onChange={setStage}
                    options={DEAL_STAGES.filter((s) => s.value !== "won").map(
                      (s) => ({ value: s.value, label: s.label })
                    )}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal">
                    Service Package
                  </label>
                  <input
                    value={servicePackage}
                    onChange={(e) => setServicePackage(e.target.value)}
                    placeholder="e.g. Business Website + SEO"
                    className="swb-input py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal">
                    Quoted Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={quotedAmount}
                    onChange={(e) => setQuotedAmount(e.target.value)}
                    placeholder="25000"
                    className="swb-input py-2 text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal">
                    Advance Received (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={advanceAmount}
                    onChange={(e) => setAdvanceAmount(e.target.value)}
                    placeholder="10000"
                    className="swb-input py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-charcoal">
                  Next Follow-up
                </label>
                <input
                  type="datetime-local"
                  value={nextFollowup}
                  onChange={(e) => setNextFollowup(e.target.value)}
                  className="swb-input py-2 text-sm"
                />
              </div>

              {stage === "lost" && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal">
                    Reason Deal Did Not Convert
                  </label>
                  <input
                    value={lostReason}
                    onChange={(e) => setLostReason(e.target.value)}
                    placeholder="Budget mismatch, hired another agency, etc."
                    className="swb-input py-2 text-sm"
                  />
                </div>
              )}

              {/* Save / Submit Actions */}
              {selectedDeal.stage !== "won" && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => saveDealChanges()}
                    disabled={saving}
                    className="flex-1 rounded-xl border border-hairline bg-paper px-3 py-2.5 text-xs font-semibold text-ink hover:bg-lilac"
                  >
                    {saving ? "Saving..." : "Save Changes"}
                  </button>
                  {selectedDeal.stage !== "pending_approval" && (
                    <button
                      type="button"
                      onClick={() => saveDealChanges("pending_approval")}
                      disabled={saving}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-mint px-3 py-2.5 text-xs font-semibold text-white hover:opacity-90"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark Deal Confirmed
                    </button>
                  )}
                  {selectedDeal.stage !== "lost" && (
                    <button
                      type="button"
                      onClick={() => saveDealChanges("lost")}
                      disabled={saving}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-danger-border bg-danger-bg px-3 py-2.5 text-xs font-semibold text-danger"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Lost
                    </button>
                  )}
                </div>
              )}

              {/* Follow-up Timeline Notes */}
              <div className="border-t border-hairline-light pt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-charcoal">
                  Follow-up Timeline
                </p>
                <div className="mb-3 flex gap-2">
                  <input
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    placeholder="Add a quick follow-up note..."
                    className="swb-input py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={addQuickNote}
                    disabled={saving || !newNote.trim()}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-700 text-white hover:bg-violet-800 disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
                <div className="max-h-48 space-y-2 overflow-y-auto">
                  {selectedDeal.notes.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-xl border border-hairline-light bg-paper px-3 py-2 text-xs"
                    >
                      <p className="text-ink">{n.note}</p>
                      <p className="mt-1 text-[10px] text-muted">
                        {n.author?.full_name ?? "Team"} ·{" "}
                        {formatDateTimeIST(n.created_at)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Manual Add Deal Modal */}
      {showAddDeal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <form
            onSubmit={handleCreateManualDeal}
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-hairline bg-surface shadow-2xl sm:rounded-2xl"
          >
            <div className="sticky top-0 flex items-center justify-between border-b border-hairline-light bg-surface px-5 py-4">
              <div>
                <h3 className="text-base font-extrabold text-ink">
                  Add Deal Manually
                </h3>
                <p className="text-xs text-muted">
                  Add a client not yet in the calling queue
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddDeal(false)}
                className="rounded-lg p-1.5 text-muted hover:bg-paper"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3.5 p-5">
              {manualError && (
                <div className="rounded-xl border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger">
                  {manualError}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-charcoal">
                  Business / Client Name *
                </label>
                <input
                  required
                  value={manualForm.business_name}
                  onChange={(e) =>
                    setManualForm({ ...manualForm, business_name: e.target.value })
                  }
                  placeholder="e.g. Royal Heights Realty"
                  className="swb-input py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal">
                    Phone Number *
                  </label>
                  <input
                    required
                    type="tel"
                    value={manualForm.phone}
                    onChange={(e) =>
                      setManualForm({ ...manualForm, phone: e.target.value })
                    }
                    placeholder="98765 43210"
                    className="swb-input py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal">
                    City *
                  </label>
                  <input
                    required
                    value={manualForm.city}
                    onChange={(e) =>
                      setManualForm({ ...manualForm, city: e.target.value })
                    }
                    placeholder="e.g. Navi Mumbai"
                    className="swb-input py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal">
                    Category
                  </label>
                  <ThemedSelect
                    value={manualForm.vertical_id}
                    onChange={(v) =>
                      setManualForm({ ...manualForm, vertical_id: v })
                    }
                    options={[
                      { value: "", label: "Select category" },
                      ...verticals.map((v) => ({
                        value: String(v.id),
                        label: v.name,
                      })),
                    ]}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal">
                    Stage
                  </label>
                  <ThemedSelect
                    value={manualForm.stage}
                    onChange={(v) => setManualForm({ ...manualForm, stage: v })}
                    options={DEAL_STAGES.filter(
                      (s) => s.value !== "won" && s.value !== "lost"
                    ).map((s) => ({ value: s.value, label: s.label }))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal">
                    Quoted Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={manualForm.quoted_amount}
                    onChange={(e) =>
                      setManualForm({ ...manualForm, quoted_amount: e.target.value })
                    }
                    placeholder="25000"
                    className="swb-input py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal">
                    Advance Received (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={manualForm.advance_amount}
                    onChange={(e) =>
                      setManualForm({ ...manualForm, advance_amount: e.target.value })
                    }
                    placeholder="5000"
                    className="swb-input py-2 font-mono text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal">
                    Service Package
                  </label>
                  <input
                    value={manualForm.service_package}
                    onChange={(e) =>
                      setManualForm({
                        ...manualForm,
                        service_package: e.target.value,
                      })
                    }
                    placeholder="e.g. Business Website"
                    className="swb-input py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal">
                    Website (if any)
                  </label>
                  <input
                    value={manualForm.website}
                    onChange={(e) =>
                      setManualForm({ ...manualForm, website: e.target.value })
                    }
                    placeholder="https://..."
                    className="swb-input py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-charcoal">
                  Next Follow-up
                </label>
                <input
                  type="datetime-local"
                  value={manualForm.next_followup_at}
                  onChange={(e) =>
                    setManualForm({
                      ...manualForm,
                      next_followup_at: e.target.value,
                    })
                  }
                  className="swb-input py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-charcoal">
                  Notes
                </label>
                <textarea
                  rows={3}
                  value={manualForm.note}
                  onChange={(e) =>
                    setManualForm({ ...manualForm, note: e.target.value })
                  }
                  placeholder="How you got this lead, requirements, next steps..."
                  className="swb-input resize-none text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={manualSaving}
                className="w-full rounded-xl bg-violet-700 py-3 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-60"
              >
                {manualSaving ? "Saving Deal..." : "Add Deal to Pipeline"}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
