"use client";

import { useCallback, useEffect, useState } from "react";
import { MailCheck, Megaphone, ShieldCheck, Trash2, UserCheck, Users } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { apiRequest, unwrapList } from "@/services/api";

interface EmailDeliveryStatus {
  mode: string;
  configured: boolean;
  host: string;
  port: number;
  from_email: string;
  user_set: boolean;
}

interface OverviewData {
  pending_approvals: number;
  rejected_users: number;
  active_users: number;
  total_users: number;
  college_email_users: number;
  pending_verifications: number;
  open_reports: number;
  college_email_domains: string[];
  google_oauth_enabled: boolean;
  email_delivery?: EmailDeliveryStatus;
}

interface OtpCodeRow {
  id: string;
  user_email: string;
  email_verified: boolean;
  purpose: string;
  used: boolean;
  status: "active" | "used" | "expired";
  expires_at: string;
  created_at: string;
}

interface PendingUserRow {
  id: string;
  email: string;
  display_name: string;
  department: string;
  degree: string;
  admission_year: number | null;
  role: string;
  account_status: string;
  verification_status: string;
  email_verified: boolean;
  is_college_email: boolean;
  auth_provider: string;
  approval_note: string;
  approval_requested_at: string | null;
  created_at: string;
}

interface VerificationRow {
  id: string;
  user_email: string;
  verification_type: string;
  status: string;
  note: string;
}

interface ReportRow {
  id: string;
  target_type: string;
  target_id: string;
  reason: string;
  status: string;
}

interface AdCampaignRow {
  id: string;
  sponsor_name: string;
  title: string;
  body: string;
  image_url: string;
  cta_label: string;
  target_url: string;
  placement: string;
  is_active: boolean;
  priority: number;
  impressions: number;
  clicks: number;
  ctr_percent: number;
}

interface AuditRow {
  id: string;
  actor_email: string;
  action: string;
  target_type: string;
  target_id: string;
  created_at: string;
}

export default function AdminPanelPage() {
  const { user } = useAuth();
  const isOwner = Boolean(user && (user.role === "admin" || user.is_superuser));
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [approvalFilter, setApprovalFilter] = useState<"pending_approval" | "rejected" | "active" | "all">("pending_approval");
  const [pendingUsers, setPendingUsers] = useState<PendingUserRow[]>([]);
  const [decisionNote, setDecisionNote] = useState<Record<string, string>>({});
  const [otpDelivery, setOtpDelivery] = useState<EmailDeliveryStatus | null>(null);
  const [otpRows, setOtpRows] = useState<OtpCodeRow[]>([]);
  const [otpSendEmail, setOtpSendEmail] = useState("");
  const [otpPurpose, setOtpPurpose] = useState<"verify_email" | "password_reset">("verify_email");
  const [otpVerifyEmail, setOtpVerifyEmail] = useState("");
  const [otpVerifyCode, setOtpVerifyCode] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);
  const [ads, setAds] = useState<AdCampaignRow[]>([]);
  const [adForm, setAdForm] = useState({
    sponsor_name: "", title: "", body: "", image_url: "",
    cta_label: "Learn More", target_url: "", placement: "all", priority: "1",
  });
  const [queue, setQueue] = useState<VerificationRow[]>([]);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    setError("");
    try {
      const [oRes, vRes, rRes, aRes] = await Promise.all([
        apiRequest<OverviewData>("/admin/overview/"),
        apiRequest<VerificationRow[] | { results: VerificationRow[] }>("/admin/verifications/"),
        apiRequest<ReportRow[] | { results: ReportRow[] }>("/admin/reports/"),
        apiRequest<AuditRow[] | { results: AuditRow[] }>("/admin/audit-logs/"),
      ]);
      setOverview(oRes);
      setQueue(unwrapList(vRes));
      setReports(unwrapList(rRes));
      setLogs(unwrapList(aRes));

      if (isOwner) {
        const [pRes, otpRes, adsRes] = await Promise.all([
          apiRequest<PendingUserRow[] | { results: PendingUserRow[] }>(
            `/admin/pending-users/?status=${approvalFilter}`
          ),
          apiRequest<{ email_delivery: EmailDeliveryStatus; recent_codes: OtpCodeRow[] }>("/admin/otp/"),
          apiRequest<AdCampaignRow[] | { results: AdCampaignRow[] }>("/admin/ads/"),
        ]);
        setPendingUsers(unwrapList(pRes));
        setOtpDelivery(otpRes.email_delivery);
        setOtpRows(otpRes.recent_codes);
        setAds(unwrapList(adsRes));
      } else {
        setPendingUsers([]);
        setOtpRows([]);
        setAds([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "App owner or moderator role required.");
    }
  }, [user, isOwner, approvalFilter]);

  useEffect(() => { load(); }, [load]);

  async function decideAccount(id: string, decision: "approve" | "reject") {
    setStatusMsg("");
    setError("");
    try {
      await apiRequest(`/admin/pending-users/${id}/decision/`, {
        method: "POST",
        body: JSON.stringify({ decision, note: decisionNote[id] || "" }),
      });
      setStatusMsg(decision === "approve" ? "Account approved — user can now sign in." : "Account request rejected.");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update account status.");
    }
  }

  async function sendOtp(email: string, purpose: "verify_email" | "password_reset" = "verify_email") {
    setOtpBusy(true);
    setStatusMsg("");
    setError("");
    try {
      const res = await apiRequest<{ detail: string }>("/admin/otp/send/", {
        method: "POST",
        body: JSON.stringify({ email: email.trim().toLowerCase(), purpose }),
      });
      setStatusMsg(res.detail);
      setOtpVerifyEmail(email.trim().toLowerCase());
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send OTP email.");
    } finally {
      setOtpBusy(false);
    }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setOtpBusy(true);
    setStatusMsg("");
    setError("");
    try {
      const res = await apiRequest<{ detail: string }>("/admin/otp/verify/", {
        method: "POST",
        body: JSON.stringify({
          email: otpVerifyEmail.trim().toLowerCase(),
          code: otpVerifyCode.trim(),
        }),
      });
      setStatusMsg(res.detail);
      setOtpVerifyCode("");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid or expired OTP code.");
    } finally {
      setOtpBusy(false);
    }
  }

  async function createAdCampaign(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg("");
    setError("");
    try {
      await apiRequest("/admin/ads/", {
        method: "POST",
        body: JSON.stringify({
          sponsor_name: adForm.sponsor_name.trim(),
          title: adForm.title.trim(),
          body: adForm.body.trim(),
          image_url: adForm.image_url.trim(),
          cta_label: adForm.cta_label.trim() || "Learn More",
          target_url: adForm.target_url.trim(),
          placement: adForm.placement,
          priority: Number(adForm.priority) || 0,
          is_active: true,
        }),
      });
      setAdForm({ sponsor_name: "", title: "", body: "", image_url: "", cta_label: "Learn More", target_url: "", placement: "all", priority: "1" });
      setStatusMsg("Sponsored ad campaign published.");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create ad campaign.");
    }
  }

  async function toggleAdActive(ad: AdCampaignRow) {
    try {
      await apiRequest(`/admin/ads/${ad.id}/`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !ad.is_active }),
      });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update ad.");
    }
  }

  async function deleteAd(id: string) {
    try {
      await apiRequest(`/admin/ads/${id}/`, { method: "DELETE" });
      setStatusMsg("Ad campaign deleted.");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete ad.");
    }
  }

  async function review(id: string, decision: "approved" | "rejected") {
    try {
      await apiRequest(`/admin/verifications/${id}/review/`, { method: "POST", body: JSON.stringify({ decision }) });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Review failed.");
    }
  }

  async function resolveReport(id: string, statusVal: "resolved" | "dismissed") {
    try {
      await apiRequest(`/admin/reports/${id}/action/`, { method: "POST", body: JSON.stringify({ status: statusVal, action_type: statusVal, reason: "Reviewed in owner dashboard" }) });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    }
  }

  return (
    <AppShell>
      <div className="hero-banner dark-art" style={{ minHeight: 168 }}>
        <img className="bg-art" src="/assets/03-web-modules/08-admin-trust-banner-1200x240.svg" alt="Amer Fort ramparts" />
        <div className="overlay-content">
          <span className="pill pill-hero">Owner &amp; Trust Dashboard</span>
          <h2>Access Approvals, Email OTP &amp; Audit Logs</h2>
          <p>
            Approve non-college requests, send &amp; verify 6-digit email OTPs, verify students &amp; alumni, and inspect audit logs.
          </p>
        </div>
      </div>

      {statusMsg && <div className="card" style={{ background: "var(--success-soft)", color: "var(--success-ink)", fontWeight: 600 }}>{statusMsg}</div>}
      {error && <div className="card muted" style={{ color: "var(--danger-ink)", fontWeight: 600 }}>{error}</div>}

      {overview && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
            <div className="card">
              <div className="muted" style={{ fontSize: 12 }}>Pending Approvals</div>
              <div style={{ fontSize: 26, fontWeight: 800, color: overview.pending_approvals > 0 ? "var(--warning-ink)" : "var(--ink)" }}>
                {overview.pending_approvals}
              </div>
            </div>
            <div className="card">
              <div className="muted" style={{ fontSize: 12 }}>Pending Verifications</div>
              <div style={{ fontSize: 26, fontWeight: 800 }}>{overview.pending_verifications}</div>
            </div>
            <div className="card">
              <div className="muted" style={{ fontSize: 12 }}>Open Reports</div>
              <div style={{ fontSize: 26, fontWeight: 800 }}>{overview.open_reports}</div>
            </div>
            <div className="card">
              <div className="muted" style={{ fontSize: 12 }}>Total Members</div>
              <div style={{ fontSize: 26, fontWeight: 800 }}>{overview.total_users}</div>
              <div className="muted" style={{ fontSize: 11.5 }}>{overview.college_email_users} college email</div>
            </div>
          </div>

          <div className="card row-between" style={{ flexWrap: "wrap", gap: 8 }}>
            <div className="muted" style={{ fontSize: 12.5 }}>
              Allowed college domains:{" "}
              <strong>{overview.college_email_domains.map((d) => `@${d}`).join(", ")}</strong>
            </div>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <span
                className="pill"
                style={
                  overview.google_oauth_enabled
                    ? { background: "var(--success-soft)", color: "var(--success-ink)" }
                    : { background: "var(--warning-soft)", color: "var(--warning-ink)" }
                }
              >
                Google Sign-In: {overview.google_oauth_enabled ? "Configured" : "Not configured"}
              </span>
              {overview.email_delivery && (
                <span
                  className="pill"
                  style={
                    overview.email_delivery.configured
                      ? { background: "var(--success-soft)", color: "var(--success-ink)" }
                      : { background: "var(--warning-soft)", color: "var(--warning-ink)" }
                  }
                >
                  Email OTP: {overview.email_delivery.configured ? `${overview.email_delivery.mode === "gmail_api" ? "Gmail API" : "SMTP"} (${overview.email_delivery.from_email || overview.email_delivery.host})` : `Not live (${overview.email_delivery.mode})`}
                </span>
              )}
            </div>
          </div>
        </>
      )}

      <div className="card">
        <div className="row-between" style={{ flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
          <div className="row" style={{ gap: 8 }}>
            <UserCheck size={18} color="var(--primary)" />
            <strong>Owner Account Approvals (Non-College Emails)</strong>
          </div>
          {isOwner && (
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              {(
                [
                  ["pending_approval", "Pending"],
                  ["active", "Active"],
                  ["rejected", "Rejected"],
                  ["all", "All"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`btn btn-sm${approvalFilter === value ? " btn-primary" : ""}`}
                  onClick={() => setApprovalFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        {!isOwner ? (
          <p className="muted" style={{ margin: 0 }}>
            Only the app owner (<code>admin</code> / superuser) can approve or reject non-college email accounts.
          </p>
        ) : pendingUsers.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>No accounts in this filter.</p>
        ) : (
          pendingUsers.map((u) => (
            <div key={u.id} style={{ padding: "12px 0", borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="row-between" style={{ flexWrap: "wrap", gap: 8 }}>
                <div>
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <strong>{u.display_name}</strong>
                    <span className="pill" style={{ fontSize: 11 }}>
                      {u.is_college_email ? "College email" : "Non-college"}
                    </span>
                    <span className="pill" style={{ fontSize: 11 }}>{u.auth_provider}</span>
                    <span className="pill" style={{ fontSize: 11 }}>{u.account_status}</span>
                    <span className="pill" style={{ fontSize: 11, background: u.email_verified ? "var(--success-soft)" : "var(--warning-soft)", color: u.email_verified ? "var(--success-ink)" : "var(--warning-ink)" }}>
                      {u.email_verified ? "Email verified" : "Unverified"}
                    </span>
                  </div>
                  <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                    {u.email} · {u.role}
                    {u.department ? ` · ${u.department}` : ""}
                    {u.admission_year ? ` · Batch ${u.admission_year}` : ""}
                  </div>
                  {u.approval_note && (
                    <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>
                      Note: <em>{u.approval_note}</em>
                    </div>
                  )}
                </div>
                <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                  <input
                    className="input"
                    placeholder="Optional owner note"
                    style={{ width: 190, padding: "6px 10px", fontSize: 12 }}
                    value={decisionNote[u.id] || ""}
                    onChange={(e) => setDecisionNote({ ...decisionNote, [u.id]: e.target.value })}
                  />
                  {!u.email_verified && (
                    <button type="button" className="btn btn-sm" disabled={otpBusy} onClick={() => sendOtp(u.email)}>
                      Send OTP
                    </button>
                  )}
                  {u.account_status !== "active" && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => decideAccount(u.id, "approve")}>
                      Approve
                    </button>
                  )}
                  {u.account_status !== "rejected" && u.email !== user?.email && (
                    <button type="button" className="btn btn-sm" onClick={() => decideAccount(u.id, "reject")}>
                      Reject
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="card">
        <div className="row" style={{ gap: 8, marginBottom: 10 }}>
          <MailCheck size={18} color="var(--primary)" />
          <strong>Email OTP Verification System (6-Digit Auto Generator)</strong>
        </div>

        {!isOwner ? (
          <p className="muted" style={{ margin: 0 }}>
            Only the app owner (<code>admin</code> / superuser) can send or inspect email OTP activity.
          </p>
        ) : (
          <>
            {otpDelivery && !otpDelivery.configured && (
              <div style={{ background: "var(--warning-soft)", color: "var(--warning-ink)", padding: 12, borderRadius: 10, fontSize: 12.5, lineHeight: 1.45, marginBottom: 14 }}>
                <strong>Email sending is not live yet (mode: {otpDelivery.mode}).</strong> Random 6-digit OTPs are generated and saved,
                but Render Free blocks SMTP ports 25/465/587. To send directly from your own Gmail over HTTPS (port 443), run{" "}
                <code>python backend/get_gmail_token.py</code> on your PC and add these 4 variables in Render → Environment:
                <div style={{ marginTop: 6, fontFamily: "monospace", fontSize: 12 }}>
                  GMAIL_CLIENT_ID · GMAIL_CLIENT_SECRET · GMAIL_REFRESH_TOKEN · DEFAULT_FROM_EMAIL
                </div>
              </div>
            )}

            <div className="grid-2" style={{ gap: 14, marginBottom: 14 }}>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendOtp(otpSendEmail, otpPurpose);
                }}
                style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}
              >
                <strong style={{ fontSize: 13.5 }}>1. Generate &amp; Send 6-Digit OTP</strong>
                <input
                  className="input"
                  type="email"
                  required
                  placeholder="User email (e.g. student@mnit.ac.in)"
                  value={otpSendEmail}
                  onChange={(e) => setOtpSendEmail(e.target.value)}
                />
                <select
                  className="select"
                  value={otpPurpose}
                  onChange={(e) => setOtpPurpose(e.target.value as "verify_email" | "password_reset")}
                >
                  <option value="verify_email">Email Verification OTP</option>
                  <option value="password_reset">Password Reset OTP</option>
                </select>
                <button type="submit" disabled={otpBusy} className="btn btn-primary btn-sm">
                  {otpBusy ? "Sending..." : "Generate & Send 6-Digit OTP"}
                </button>
              </form>

              <form
                onSubmit={verifyOtp}
                style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}
              >
                <strong style={{ fontSize: 13.5 }}>2. Verify 6-Digit OTP Code</strong>
                <input
                  className="input"
                  type="email"
                  required
                  placeholder="User email"
                  value={otpVerifyEmail}
                  onChange={(e) => setOtpVerifyEmail(e.target.value)}
                />
                <input
                  className="input"
                  required
                  maxLength={6}
                  minLength={6}
                  pattern="[0-9]{6}"
                  placeholder="6-digit OTP code"
                  value={otpVerifyCode}
                  onChange={(e) => setOtpVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                />
                <button type="submit" disabled={otpBusy} className="btn btn-primary btn-sm">
                  {otpBusy ? "Verifying..." : "Verify OTP Code"}
                </button>
              </form>
            </div>

            <strong style={{ fontSize: 13, display: "block", marginBottom: 6 }}>Recent OTP Requests (Codes hidden for security)</strong>
            {otpRows.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>No OTP codes have been requested yet.</p>
            ) : (
              otpRows.map((row) => (
                <div key={row.id} className="row-between muted" style={{ padding: "7px 0", borderTop: "1px solid var(--border)", flexWrap: "wrap", gap: 6, fontSize: 12.5 }}>
                  <span>
                    <strong style={{ color: "var(--ink)" }}>{row.user_email}</strong> · {row.purpose}
                    {" "}
                    <span
                      className="pill"
                      style={{
                        fontSize: 10.5,
                        background: row.status === "active" ? "var(--info-soft)" : row.status === "used" ? "var(--success-soft)" : "var(--neutral-soft)",
                        color: row.status === "active" ? "var(--info-ink)" : row.status === "used" ? "var(--success-ink)" : "var(--neutral-ink)",
                      }}
                    >
                      {row.status}
                    </span>
                  </span>
                  <span>
                    Created {new Date(row.created_at).toLocaleString()} · Expires {new Date(row.expires_at).toLocaleTimeString()}
                  </span>
                </div>
              ))
            )}
          </>
        )}
      </div>

      <div className="card">
        <div className="row" style={{ gap: 8, marginBottom: 10 }}>
          <Megaphone size={18} color="var(--primary)" />
          <strong>Sponsored Ads Manager (Feed, Reels, Chats &amp; Right Rail)</strong>
        </div>

        {!isOwner ? (
          <p className="muted" style={{ margin: 0 }}>
            Only the app owner (<code>admin</code> / superuser) can create or manage sponsored ads.
          </p>
        ) : (
          <>
            <form onSubmit={createAdCampaign} style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
              <div className="grid-2">
                <input className="input" required placeholder="Sponsor / Brand name" value={adForm.sponsor_name} onChange={(e) => setAdForm({ ...adForm, sponsor_name: e.target.value })} />
                <input className="input" required placeholder="Headline (e.g. 20% Off Student Laptop Care)" value={adForm.title} onChange={(e) => setAdForm({ ...adForm, title: e.target.value })} />
              </div>
              <textarea className="textarea" rows={2} placeholder="Short ad description..." value={adForm.body} onChange={(e) => setAdForm({ ...adForm, body: e.target.value })} />
              <div className="grid-3">
                <input className="input" type="url" required placeholder="Target URL (https://...)" value={adForm.target_url} onChange={(e) => setAdForm({ ...adForm, target_url: e.target.value })} />
                <input className="input" type="url" placeholder="Banner Image URL (optional https://...)" value={adForm.image_url} onChange={(e) => setAdForm({ ...adForm, image_url: e.target.value })} />
                <input className="input" placeholder="Button label (Learn More)" value={adForm.cta_label} onChange={(e) => setAdForm({ ...adForm, cta_label: e.target.value })} />
              </div>
              <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
                <select className="select" style={{ width: 240 }} value={adForm.placement} onChange={(e) => setAdForm({ ...adForm, placement: e.target.value })}>
                  <option value="all">All Placements</option>
                  <option value="feed_inline">Campus Feed &amp; Reels Inline</option>
                  <option value="chat_list">Chats List Footer</option>
                  <option value="sidebar_rail">Desktop Right Rail</option>
                  <option value="mobile_banner">Android Banner</option>
                </select>
                <input className="input" type="number" style={{ width: 110 }} placeholder="Priority" value={adForm.priority} onChange={(e) => setAdForm({ ...adForm, priority: e.target.value })} />
                <button type="submit" className="btn btn-primary btn-sm">Publish Ad Campaign</button>
              </div>
            </form>

            {ads.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>No ad campaigns created yet — ad slots stay hidden until you publish one.</p>
            ) : (
              ads.map((ad) => (
                <div key={ad.id} className="row-between" style={{ padding: "10px 0", borderTop: "1px solid var(--border)", flexWrap: "wrap", gap: 8 }}>
                  <div>
                    <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                      <strong>{ad.sponsor_name} — {ad.title}</strong>
                      <span className="pill" style={{ fontSize: 10.5 }}>{ad.placement}</span>
                      <span className="pill" style={{ fontSize: 10.5, background: ad.is_active ? "var(--success-soft)" : "var(--neutral-soft)", color: ad.is_active ? "var(--success-ink)" : "var(--neutral-ink)" }}>
                        {ad.is_active ? "Active" : "Paused"}
                      </span>
                    </div>
                    <div className="muted" style={{ fontSize: 12 }}>
                      Impressions: <strong>{ad.impressions}</strong> · Clicks: <strong>{ad.clicks}</strong> · CTR: <strong>{ad.ctr_percent}%</strong>
                    </div>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <button type="button" className="btn btn-sm" onClick={() => toggleAdActive(ad)}>
                      {ad.is_active ? "Pause" : "Activate"}
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => deleteAd(ad.id)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </>
        )}
      </div>

      <div className="card">
        <div className="row" style={{ gap: 8, marginBottom: 12 }}>
          <ShieldCheck size={18} color="var(--primary)" />
          <strong>Identity &amp; Alumni Verification Queue</strong>
        </div>
        {queue.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>No pending verification requests.</p>
        ) : (
          queue.map((item) => (
            <div key={item.id} className="row-between" style={{ padding: "10px 0", borderTop: "1px solid var(--border)" }}>
              <div>
                <strong>{item.user_email}</strong>
                <div className="muted">{item.verification_type} — {item.note}</div>
              </div>
              <div className="row">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => review(item.id, "approved")}>Approve</button>
                <button type="button" className="btn btn-sm" onClick={() => review(item.id, "rejected")}>Reject</button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="card">
        <div className="row" style={{ gap: 8, marginBottom: 8 }}>
          <Users size={18} color="var(--primary)" />
          <strong>Reports Queue</strong>
        </div>
        {reports.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>No reports in queue.</p>
        ) : (
          reports.map((r) => (
            <div key={r.id} className="row-between" style={{ padding: "8px 0", borderTop: "1px solid var(--border)" }}>
              <span><strong>{r.target_type}</strong>: {r.reason} (<span className="muted">{r.status}</span>)</span>
              {r.status === "open" && (
                <div className="row">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => resolveReport(r.id, "resolved")}>Resolve</button>
                  <button type="button" className="btn btn-sm" onClick={() => resolveReport(r.id, "dismissed")}>Dismiss</button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <div className="card">
        <strong style={{ display: "block", marginBottom: 8 }}>Immutable Audit History</strong>
        {logs.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>No audit entries recorded yet.</p>
        ) : (
          logs.map((l) => (
            <div key={l.id} className="row-between muted" style={{ padding: "6px 0", borderTop: "1px solid var(--border)" }}>
              <span><strong>{l.action}</strong> → {l.target_type} (by {l.actor_email})</span>
              <span>{new Date(l.created_at).toLocaleString()}</span>
            </div>
          ))
        )}
      </div>
    </AppShell>
  );
}
