"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  PhoneCall,
  Star,
  Globe,
  MapPin,
  Clock,
  AlertTriangle,
  Sparkles,
  Copy,
  Check,
  MessageCircle,
  ExternalLink,
  X,
  CalendarClock,
  ShieldAlert,
  Search,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { AppShell, type ShellUser } from "@/components/AppShell";
import { ThemedSelect } from "@/components/ThemedSelect";
import {
  CALL_DISPOSITIONS,
  type CallDispositionValue,
  formatDateTimeIST,
} from "@/lib/domain/constants";
import { buildTelHref, formatIndianPhone } from "@/lib/domain/phone";
import {
  buildWhatsAppHref,
  DEFAULT_WHATSAPP_TEMPLATES,
  renderWhatsAppMessage,
  type WhatsAppTemplate,
} from "@/lib/domain/whatsapp";

interface VerticalInfo {
  id: number;
  slug?: string;
  name: string;
}

interface LeadItem {
  id: string;
  name: string;
  description: string | null;
  rating: number | null;
  reviews: number | null;
  website: string | null;
  has_website: boolean;
  main_category: string | null;
  address: string | null;
  city: string;
  vertical_id: number | null;
  vertical: VerticalInfo | null;
  workday_timing: string | null;
  is_temporarily_closed: boolean;
  is_spending_on_ads: boolean;
  maps_link: string | null;
  status: string;
  retry_count: number;
  is_locked_by_me?: boolean;
  phone_raw?: string;
  phone_normalized?: string;
  last_remark?: string | null;
  callback_at?: string | null;
}

interface ClaimedLead {
  id: string;
  name: string;
  phone_raw: string;
  phone_normalized: string;
  city: string;
  has_website: boolean;
  website: string | null;
  maps_link: string | null;
}

export function QueueClient({ user }: { user: ShellUser }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [leads, setLeads] = useState<LeadItem[]>([]);
  const [lockedLeads, setLockedLeads] = useState<LeadItem[]>([]);
  const [callbacks, setCallbacks] = useState<LeadItem[]>([]);
  const [verticals, setVerticals] = useState<VerticalInfo[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [kycBlocked, setKycBlocked] = useState(false);
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>(
    DEFAULT_WHATSAPP_TEMPLATES
  );

  // Filters & Pagination (default: Without Website Only = ON)
  const [cityFilter, setCityFilter] = useState("all");
  const [verticalFilter, setVerticalFilter] = useState("all");
  const [noWebsiteOnly, setNoWebsiteOnly] = useState(true);
  const [showWebsiteWarning, setShowWebsiteWarning] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    page: 1,
    page_size: 24,
    total: 0,
    total_pages: 1,
  });

  const [activeTab, setActiveTab] = useState<"queue" | "callbacks">("queue");
  const [expandedDesc, setExpandedDesc] = useState<Record<string, boolean>>({});

  // Claim / Call Drawer
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [activeCall, setActiveCall] = useState<ClaimedLead | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [disposition, setDisposition] = useState<CallDispositionValue | "">("");
  const [remark, setRemark] = useState("");
  const [callbackAt, setCallbackAt] = useState("");
  const [savingDisp, setSavingDisp] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] =
    useState("no_website_intro");

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchLeads = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      qs.set("page", String(page));
      qs.set("page_size", "24");
      qs.set("without_website", String(noWebsiteOnly));
      if (cityFilter !== "all") qs.set("city", cityFilter);
      if (verticalFilter !== "all") qs.set("vertical_id", verticalFilter);
      if (searchQuery) qs.set("q", searchQuery);

      const res = await fetch(`/api/leads/batch?${qs.toString()}`);
      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not load leads");
        return;
      }
      setLeads(data.leads ?? []);
      setLockedLeads(data.locked_leads ?? []);
      setCallbacks(data.callbacks ?? []);
      setVerticals(data.verticals ?? []);
      setCities(data.cities ?? []);
      setKycBlocked(Boolean(data.kyc_blocked));
      if (data.pagination) setPagination(data.pagination);
      if (
        Array.isArray(data.whatsapp_templates) &&
        data.whatsapp_templates.length > 0
      ) {
        setTemplates(data.whatsapp_templates);
      }
    } catch {
      setError("Network error while loading calling queue.");
    } finally {
      setLoading(false);
    }
  }, [page, cityFilter, verticalFilter, noWebsiteOnly, searchQuery]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  function handleToggleNoWebsite() {
    if (noWebsiteOnly) {
      // Warn before turning OFF
      setShowWebsiteWarning(true);
    } else {
      setNoWebsiteOnly(true);
      setPage(1);
    }
  }

  function confirmIncludeWebsites() {
    setNoWebsiteOnly(false);
    setShowWebsiteWarning(false);
    setPage(1);
  }

  async function handleCallNow(lead: LeadItem) {
    setClaimingId(lead.id);
    setError(null);
    try {
      const res = await fetch(`/api/leads/${lead.id}/claim`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Lead is no longer available.");
        await fetchLeads();
        return;
      }
      const claimed = data.lead as ClaimedLead;
      setActiveCall(claimed);
      setDisposition("");
      setRemark("");
      setCallbackAt("");
      setSelectedTemplateId(
        claimed.has_website ? "redesign_intro" : "no_website_intro"
      );

      if (
        typeof window !== "undefined" &&
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
      ) {
        window.location.href = buildTelHref(claimed.phone_normalized);
      }
    } catch {
      setError("Network error while claiming lead.");
    } finally {
      setClaimingId(null);
    }
  }

  async function handleSubmitDisposition(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCall) return;
    if (!disposition) {
      setError("Select a call status before saving.");
      return;
    }
    if (remark.trim().length < 3) {
      setError("Please add a brief remark (minimum 3 characters).");
      return;
    }
    if (disposition === "callback" && !callbackAt) {
      setError("Pick a callback date and time.");
      return;
    }

    setSavingDisp(true);
    setError(null);
    try {
      const res = await fetch(`/api/leads/${activeCall.id}/disposition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: disposition,
          remark: remark.trim(),
          callback_at: disposition === "callback" ? callbackAt : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save call status.");
        return;
      }

      if (disposition === "positive") {
        showToast("Marked Positive! Moved to your Deals page.");
      } else if (disposition === "callback") {
        showToast("Callback scheduled and saved.");
      } else {
        showToast("Call status and remark saved.");
      }

      setActiveCall(null);
      await fetchLeads();
    } catch {
      setError("Network error while saving status.");
    } finally {
      setSavingDisp(false);
    }
  }

  function handleCopyPhone(phone: string) {
    navigator.clipboard.writeText(formatIndianPhone(phone));
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 1800);
  }

  const activeTemplate =
    templates.find((t) => t.id === selectedTemplateId) ?? templates[0];

  const startIdx =
    pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.page_size + 1;
  const endIdx = Math.min(
    pagination.total,
    pagination.page * pagination.page_size
  );

  return (
    <AppShell
      user={user}
      title="Calling Queue"
      subtitle={`${pagination.total.toLocaleString("en-IN")} matching leads · Page ${pagination.page} of ${pagination.total_pages}`}
    >
      {/* Toast */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-alabaster shadow-lg lg:bottom-6">
          {toast}
        </div>
      )}

      {/* KYC Reminder Banner */}
      {!user.profile_locked && (
        <div
          className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
            kycBlocked
              ? "border-danger-border bg-danger-bg text-danger"
              : "border-warning-border bg-warning-bg text-warning"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>
              {kycBlocked
                ? "Admin requires completed profile & Aadhaar KYC before calling."
                : "Reminder: Please complete your profile & upload Aadhaar KYC."}
            </span>
          </div>
          <Link
            href="/profile"
            className="rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-paper"
          >
            Complete Profile
          </Link>
        </div>
      )}

      {/* Locked / In-Progress Call Banner */}
      {lockedLeads.length > 0 && (
        <div className="mb-4 rounded-2xl border border-violet-200 bg-lilac p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-violet-700">
                Active Call Needs Status
              </p>
              <p className="mt-0.5 text-sm font-bold text-ink">
                {lockedLeads[0].name}{" "}
                <span className="font-normal text-charcoal">
                  ({lockedLeads[0].city})
                </span>
              </p>
            </div>
            <button
              onClick={() => handleCallNow(lockedLeads[0])}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-800"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              Resume &amp; Log Status
            </button>
          </div>
        </div>
      )}

      {/* Error Alert */}
      {error && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="p-1">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Search + Filters Bar */}
      <div className="swb-card mb-5 space-y-3 p-3.5 sm:p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search business name, category, or locality..."
            className="swb-input py-2 pl-10 text-sm"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ThemedSelect
            value={cityFilter}
            onChange={(v) => {
              setCityFilter(v);
              setPage(1);
            }}
            ariaLabel="Filter by city"
            options={[
              { value: "all", label: "All Cities" },
              ...cities.map((c) => ({ value: c, label: c })),
            ]}
          />

          <ThemedSelect
            value={verticalFilter}
            onChange={(v) => {
              setVerticalFilter(v);
              setPage(1);
            }}
            ariaLabel="Filter by category"
            options={[
              { value: "all", label: "All Categories" },
              ...verticals.map((v) => ({
                value: String(v.id),
                label: v.name,
              })),
            ]}
          />

          <button
            type="button"
            role="switch"
            aria-checked={noWebsiteOnly}
            onClick={handleToggleNoWebsite}
            className={`group flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-sm font-semibold ${
              noWebsiteOnly
                ? "border-violet-500 bg-lilac text-violet-800 shadow-[0_0_0_3px_rgba(124,58,237,0.12)]"
                : "border-warning-border bg-warning-bg text-warning hover:bg-surface"
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <Globe
                className={`h-4 w-4 shrink-0 ${
                  noWebsiteOnly ? "text-violet-700" : "text-warning"
                }`}
              />
              <span className="truncate">Without Website Only</span>
            </span>
            <span
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ${
                noWebsiteOnly ? "bg-violet-600" : "bg-warning/40"
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-surface shadow-sm transition-transform duration-200 ${
                  noWebsiteOnly ? "translate-x-[18px]" : "translate-x-[3px]"
                }`}
              />
            </span>
          </button>

          <div className="flex rounded-xl border border-hairline bg-paper p-1">
            <button
              onClick={() => setActiveTab("queue")}
              className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold ${
                activeTab === "queue"
                  ? "bg-surface text-violet-700 shadow-sm"
                  : "text-charcoal"
              }`}
            >
              Queue ({pagination.total.toLocaleString("en-IN")})
            </button>
            <button
              onClick={() => setActiveTab("callbacks")}
              className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold ${
                activeTab === "callbacks"
                  ? "bg-surface text-violet-700 shadow-sm"
                  : "text-charcoal"
              }`}
            >
              Callbacks ({callbacks.length})
            </button>
          </div>
        </div>
        <p className="text-[11px] text-muted">
          Phone numbers stay hidden until you click Call Now. Showing{" "}
          {noWebsiteOnly
            ? "businesses without a website (best leads)."
            : "all businesses including those with websites."}
        </p>
      </div>

      {/* Lead Cards Grid */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="swb-card h-48 animate-pulse bg-paper" />
          ))}
        </div>
      ) : activeTab === "queue" && leads.length === 0 ? (
        <div className="swb-card p-10 text-center">
          <PhoneCall className="mx-auto mb-3 h-8 w-8 text-muted" />
          <p className="text-base font-bold text-ink">No leads match right now</p>
          <p className="mt-1 text-sm text-charcoal">
            Try clearing your search or selecting another city / category.
          </p>
        </div>
      ) : activeTab === "callbacks" && callbacks.length === 0 ? (
        <div className="swb-card p-10 text-center">
          <CalendarClock className="mx-auto mb-3 h-8 w-8 text-muted" />
          <p className="text-base font-bold text-ink">No scheduled callbacks</p>
          <p className="mt-1 text-sm text-charcoal">
            Leads you mark as Callback will show up here with their reminder time.
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            {(activeTab === "queue" ? leads : callbacks).map((lead) => {
              const isExpanded = Boolean(expandedDesc[lead.id]);
              return (
                <article
                  key={lead.id}
                  className="swb-card flex flex-col justify-between p-4 sm:p-5"
                >
                  <div>
                    {/* Top Badges (Category name only — no 10/10 rate) */}
                    <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                      {lead.vertical && (
                        <span className="inline-flex items-center rounded-full border border-violet-200 bg-lilac px-2.5 py-0.5 text-[11px] font-semibold text-violet-700">
                          {lead.vertical.name}
                        </span>
                      )}
                      {lead.city && (
                        <span className="inline-flex items-center rounded-full border border-hairline bg-paper px-2.5 py-0.5 text-[11px] font-semibold text-charcoal">
                          {lead.city}
                        </span>
                      )}
                      {!lead.has_website ? (
                        <span className="inline-flex items-center rounded-full border border-mint-border bg-mint-bg px-2.5 py-0.5 text-[11px] font-semibold text-mint">
                          No Website
                        </span>
                      ) : (
                        <a
                          href={lead.website || "#"}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-hairline bg-paper px-2.5 py-0.5 text-[11px] font-medium text-charcoal hover:text-violet-700"
                        >
                          <Globe className="h-3 w-3" />
                          Has Website
                        </a>
                      )}
                      {lead.is_spending_on_ads && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-[11px] font-semibold text-violet-700">
                          <Sparkles className="h-3 w-3" />
                          Running Ads
                        </span>
                      )}
                      {lead.is_temporarily_closed && (
                        <span className="inline-flex items-center rounded-full border border-danger-border bg-danger-bg px-2.5 py-0.5 text-[11px] font-semibold text-danger">
                          Temp Closed
                        </span>
                      )}
                    </div>

                    {/* Business Name & Rating */}
                    <h2 className="text-base font-bold leading-snug text-ink">
                      {lead.name}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-charcoal">
                      {lead.rating !== null && (
                        <span className="inline-flex items-center gap-1 font-semibold text-ink">
                          <Star className="h-3.5 w-3.5 fill-warning text-warning" />
                          {lead.rating}
                          <span className="font-normal text-muted">
                            ({lead.reviews ?? 0} reviews)
                          </span>
                        </span>
                      )}
                      {lead.main_category && (
                        <span className="text-muted">{lead.main_category}</span>
                      )}
                    </div>

                    {/* Description */}
                    {lead.description && (
                      <div className="mt-2.5 text-xs leading-relaxed text-charcoal">
                        <p className={isExpanded ? "" : "line-clamp-2"}>
                          {lead.description}
                        </p>
                        {lead.description.length > 110 && (
                          <button
                            onClick={() =>
                              setExpandedDesc((prev) => ({
                                ...prev,
                                [lead.id]: !prev[lead.id],
                              }))
                            }
                            className="mt-0.5 font-semibold text-violet-700 hover:underline"
                          >
                            {isExpanded ? "Show less" : "Read more"}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Meta Details */}
                    <div className="mt-3 space-y-1.5 text-xs text-charcoal">
                      {lead.address && (
                        <div className="flex items-start gap-1.5">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />
                          <span className="line-clamp-2">{lead.address}</span>
                        </div>
                      )}
                      {lead.workday_timing && (
                        <div className="flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 shrink-0 text-muted" />
                          <span>{lead.workday_timing}</span>
                        </div>
                      )}
                      {activeTab === "callbacks" && lead.callback_at && (
                        <div className="flex items-center gap-1.5 font-semibold text-violet-700">
                          <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            Callback: {formatDateTimeIST(lead.callback_at)}
                          </span>
                        </div>
                      )}
                      {activeTab === "callbacks" && lead.last_remark && (
                        <p className="rounded-lg bg-paper px-2.5 py-1.5 text-[11px] text-charcoal">
                          Last remark: {lead.last_remark}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="mt-4 flex items-center gap-2 border-t border-hairline-light pt-3.5">
                    <button
                      onClick={() => handleCallNow(lead)}
                      disabled={claimingId === lead.id || kycBlocked}
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-violet-800 disabled:opacity-50"
                    >
                      <PhoneCall className="h-4 w-4" />
                      {claimingId === lead.id
                        ? "Assigning..."
                        : lead.is_locked_by_me
                        ? "Log Call Status"
                        : "Call Now"}
                    </button>
                    {lead.maps_link && (
                      <a
                        href={lead.maps_link}
                        target="_blank"
                        rel="noreferrer"
                        title="Open in Google Maps"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-hairline bg-paper text-charcoal hover:border-violet-300 hover:text-violet-700"
                      >
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Pagination Bar */}
          {activeTab === "queue" && pagination.total_pages > 1 && (
            <div className="swb-card mt-5 flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <p className="text-xs text-charcoal">
                Showing{" "}
                <span className="font-mono font-semibold text-ink">
                  {startIdx}-{endIdx}
                </span>{" "}
                of{" "}
                <span className="font-mono font-semibold text-ink">
                  {pagination.total.toLocaleString("en-IN")}
                </span>
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setPage((p) => Math.max(1, p - 1));
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  disabled={pagination.page <= 1}
                  className="inline-flex items-center gap-1 rounded-xl border border-hairline bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-lilac hover:border-violet-200 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <span className="px-2 font-mono text-xs font-semibold text-charcoal">
                  {pagination.page} / {pagination.total_pages}
                </span>
                <button
                  onClick={() => {
                    setPage((p) => Math.min(pagination.total_pages, p + 1));
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  disabled={pagination.page >= pagination.total_pages}
                  className="inline-flex items-center gap-1 rounded-xl border border-hairline bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-lilac hover:border-violet-200 disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Warning Modal when turning OFF "Without Website Only" */}
      {showWebsiteWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-warning-border bg-surface p-6 shadow-2xl">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-warning-bg text-warning border border-warning-border">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h3 className="text-base font-extrabold text-ink">
              Include businesses with a website?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-charcoal">
              We sell websites — leads <strong>without a website</strong> are
              much easier to convert. Turning this off will mix in businesses
              that already have a website.
            </p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setShowWebsiteWarning(false)}
                className="flex-1 rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-800"
              >
                Keep No-Website Only
              </button>
              <button
                type="button"
                onClick={confirmIncludeWebsites}
                className="flex-1 rounded-xl border border-warning-border bg-warning-bg px-4 py-2.5 text-sm font-semibold text-warning hover:bg-paper"
              >
                Show All Anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Call Action Drawer / Modal */}
      {activeCall && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-hairline bg-surface shadow-2xl sm:rounded-2xl">
            <div className="sticky top-0 flex items-start justify-between gap-3 border-b border-hairline-light bg-surface px-5 py-4">
              <div className="min-w-0">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-violet-700">
                  Assigned to You
                </p>
                <h3 className="truncate text-lg font-extrabold text-ink">
                  {activeCall.name}
                </h3>
                <p className="text-xs text-muted">{activeCall.city}</p>
              </div>
              <button
                onClick={() => setActiveCall(null)}
                className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-ink"
                title="Close (lead stays assigned until status is logged)"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 p-5">
              {/* Revealed Phone Box */}
              <div className="rounded-2xl border border-violet-200 bg-lilac p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-violet-700">
                  Phone Number
                </p>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <a
                    href={buildTelHref(activeCall.phone_normalized)}
                    className="font-mono text-2xl font-bold tracking-tight text-ink hover:text-violet-700"
                  >
                    {formatIndianPhone(activeCall.phone_normalized)}
                  </a>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyPhone(activeCall.phone_normalized)
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-paper"
                    >
                      {copiedPhone ? (
                        <Check className="h-3.5 w-3.5 text-mint" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedPhone ? "Copied" : "Copy"}
                    </button>
                    <a
                      href={buildTelHref(activeCall.phone_normalized)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-violet-700 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-800"
                    >
                      <PhoneCall className="h-3.5 w-3.5" />
                      Dial
                    </a>
                  </div>
                </div>
              </div>

              {/* Quick WhatsApp Template */}
              <div className="rounded-2xl border border-mint-border bg-mint-bg p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-[180px] flex-1">
                    <ThemedSelect
                      size="sm"
                      value={selectedTemplateId}
                      onChange={setSelectedTemplateId}
                      ariaLabel="WhatsApp template"
                      options={templates.map((t) => ({
                        value: t.id,
                        label: t.label,
                      }))}
                    />
                  </div>
                  <a
                    href={buildWhatsAppHref(
                      activeCall.phone_normalized,
                      renderWhatsAppMessage(activeTemplate?.body ?? "", {
                        name: activeCall.name,
                        city: activeCall.city,
                        caller: user.full_name.split(" ")[0] || user.full_name,
                      })
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-mint px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Send WhatsApp
                  </a>
                </div>
              </div>

              {/* Disposition Form */}
              <form onSubmit={handleSubmitDisposition} className="space-y-4">
                <div>
                  <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-charcoal">
                    Call Outcome
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {CALL_DISPOSITIONS.map((d) => {
                      const active = disposition === d.value;
                      return (
                        <button
                          key={d.value}
                          type="button"
                          onClick={() => setDisposition(d.value)}
                          className={`rounded-xl border px-3 py-2.5 text-left ${
                            active
                              ? "border-violet-600 bg-lilac ring-2 ring-violet-200"
                              : "border-hairline bg-surface hover:bg-paper"
                          }`}
                        >
                          <p className="text-xs font-bold text-ink">{d.label}</p>
                          <p className="text-[11px] text-muted">
                            {d.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {disposition === "callback" && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-charcoal">
                      Callback Date &amp; Time (Required)
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={callbackAt}
                      onChange={(e) => setCallbackAt(e.target.value)}
                      className="swb-input"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-charcoal">
                    Remark (Mandatory)
                  </label>
                  <textarea
                    required
                    minLength={3}
                    rows={3}
                    value={remark}
                    onChange={(e) => setRemark(e.target.value)}
                    placeholder="What happened on the call? Next steps, decision maker name, objection..."
                    className="swb-input resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingDisp}
                  className="w-full rounded-xl bg-ink py-3 text-sm font-semibold text-alabaster hover:bg-ink-elevated disabled:opacity-60"
                >
                  {savingDisp ? "Saving..." : "Save Call Status & Release"}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
