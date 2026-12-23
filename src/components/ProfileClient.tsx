"use client";

import React, { useEffect, useState } from "react";
import {
  Lock,
  Upload,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
} from "lucide-react";
import { AppShell, type ShellUser } from "@/components/AppShell";
import { formatDateTimeIST } from "@/lib/domain/constants";

interface ProfileData {
  id: string;
  email: string;
  username: string;
  role: string;
  full_name: string;
  phone: string | null;
  profile_locked: boolean;
  profile_locked_at: string | null;
  has_aadhaar_front: boolean;
  has_aadhaar_back: boolean;
  aadhaar_front_url: string | null;
  aadhaar_back_url: string | null;
}

export function ProfileClient({ user }: { user: ShellUser }) {
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [fullName, setFullName] = useState(user.full_name);
  const [email, setEmail] = useState(user.email);
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploadingSide, setUploadingSide] = useState<"front" | "back" | null>(
    null
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function loadProfile() {
    setLoading(true);
    try {
      const res = await fetch("/api/profile");
      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }
      const data = await res.json();
      if (data.profile) {
        setProfile(data.profile);
        setFullName(data.profile.full_name || "");
        setEmail(data.profile.email || "");
        setPhone(data.profile.phone || "");
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProfile();
  }, []);

  async function handleUpload(side: "front" | "back", file: File) {
    setError(null);
    setSuccess(null);
    if (!["image/png", "image/jpeg"].includes(file.type)) {
      setError("Only PNG or JPEG images are accepted.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Image size must be 5 MB or smaller.");
      return;
    }
    setUploadingSide(side);
    try {
      const form = new FormData();
      form.append("side", side);
      form.append("file", file);
      const res = await fetch("/api/profile/kyc-upload", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Upload failed");
        return;
      }
      setSuccess(`Aadhaar ${side} uploaded securely.`);
      await loadProfile();
    } catch {
      setError("Network error during upload.");
    } finally {
      setUploadingSide(null);
    }
  }

  async function handleSaveLock(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSaving(true);
    try {
      const res = await fetch("/api/profile/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ full_name: fullName, email, phone }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save profile.");
        return;
      }
      setSuccess("Profile saved and locked. Only Admin can make changes now.");
      await loadProfile();
    } catch {
      setError("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  }

  const isLocked =
    Boolean(profile?.profile_locked) &&
    user.role !== "admin" &&
    user.role !== "founder";

  return (
    <AppShell
      user={user}
      title="My Profile & KYC"
      subtitle="Personal details and private Aadhaar verification"
    >
      {loading ? (
        <div className="swb-card h-72 animate-pulse bg-paper" />
      ) : (
        <div className="mx-auto max-w-2xl space-y-5">
          {profile?.profile_locked ? (
            <div className="flex items-start gap-3 rounded-2xl border border-mint-border bg-mint-bg p-4 text-sm text-mint">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-bold">Profile Locked & Verified</p>
                <p className="mt-0.5 text-xs">
                  Saved on {formatDateTimeIST(profile.profile_locked_at)}. Once
                  saved, only Admin can edit your details or unlock KYC.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-2xl border border-warning-border bg-warning-bg p-4 text-sm text-warning">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-bold">Review carefully before saving</p>
                <p className="mt-0.5 text-xs">
                  Once you click Save &amp; Lock, your profile cannot be edited
                  by you. Only an Admin can unlock or update it.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger">
              {error}
            </div>
          )}
          {success && (
            <div className="flex items-center gap-2 rounded-xl border border-mint-border bg-mint-bg px-4 py-3 text-sm text-mint">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {/* Profile Form */}
          <form onSubmit={handleSaveLock} className="swb-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-ink">Employee Details</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-lilac px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-violet-700">
                <ShieldCheck className="h-3 w-3" />
                {profile?.role}
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-charcoal">
                  Full Name
                </label>
                <input
                  required
                  disabled={isLocked}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="swb-input disabled:bg-paper disabled:text-muted"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-charcoal">
                  Username
                </label>
                <input
                  disabled
                  value={profile?.username ?? ""}
                  className="swb-input bg-paper text-muted font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-charcoal">
                  Email ID
                </label>
                <input
                  type="email"
                  required
                  disabled={isLocked}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="swb-input disabled:bg-paper disabled:text-muted"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-charcoal">
                  Phone Number
                </label>
                <input
                  type="tel"
                  required
                  disabled={isLocked}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="98765 43210"
                  className="swb-input font-mono disabled:bg-paper disabled:text-muted"
                />
              </div>
            </div>

            {/* Aadhaar Uploads */}
            <div className="border-t border-hairline-light pt-4">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-charcoal">
                Aadhaar Card Upload (PNG / JPEG, max 5 MB)
              </p>
              <p className="mb-3 text-[11px] text-muted">
                Stored privately in encrypted Supabase Storage. Visible only to
                you and Admin via temporary signed links.
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                {(["front", "back"] as const).map((side) => {
                  const previewUrl =
                    side === "front"
                      ? profile?.aadhaar_front_url
                      : profile?.aadhaar_back_url;
                  const uploaded =
                    side === "front"
                      ? profile?.has_aadhaar_front
                      : profile?.has_aadhaar_back;
                  return (
                    <div
                      key={side}
                      className="rounded-2xl border border-dashed border-hairline bg-paper p-3.5 text-center"
                    >
                      <p className="mb-2 text-xs font-semibold text-ink capitalize">
                        Aadhaar {side} {side === "front" ? "(Required)" : "(Optional)"}
                      </p>
                      {previewUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={previewUrl}
                          alt={`Aadhaar ${side}`}
                          className="mx-auto mb-2.5 h-32 w-full rounded-xl border border-hairline object-cover"
                        />
                      ) : (
                        <div className="mb-2.5 flex h-24 items-center justify-center rounded-xl bg-surface text-xs text-muted border border-hairline-light">
                          {uploaded ? "Uploaded (refresh to view)" : "Not uploaded"}
                        </div>
                      )}
                      {!isLocked && (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-hairline bg-surface px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-lilac">
                          <Upload className="h-3.5 w-3.5" />
                          {uploadingSide === side
                            ? "Uploading..."
                            : previewUrl
                            ? "Replace"
                            : "Upload Image"}
                          <input
                            type="file"
                            accept="image/png,image/jpeg"
                            className="hidden"
                            disabled={uploadingSide !== null}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleUpload(side, file);
                            }}
                          />
                        </label>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {!isLocked && (
              <button
                type="submit"
                disabled={saving}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-700 py-3 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-60"
              >
                <Lock className="h-4 w-4" />
                {saving ? "Saving & Locking..." : "Save & Lock Profile"}
              </button>
            )}
          </form>
        </div>
      )}
    </AppShell>
  );
}
