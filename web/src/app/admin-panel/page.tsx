"use client";

import { useCallback, useEffect, useState } from "react";
import { ShieldCheck, UserCheck, Users } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { apiRequest, unwrapList } from "@/services/api";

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
        const pRes = await apiRequest<PendingUserRow[] | { results: PendingUserRow[] }>(
          `/admin/pending-users/?status=${approvalFilter}`
        );
        setPendingUsers(unwrapList(pRes));
      } else {
        setPendingUsers([]);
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
          <span className="pill" style={{ background: "rgba(217,167,96,0.25)", color: "#F1D39A" }}>Owner &amp; Trust Dashboard</span>
          <h2>Access Approvals, Verification &amp; Audit Logs</h2>
          <p>
            Approve non-college email requests, verify students &amp; alumni, review reports, and inspect immutable audit logs.
          </p>
        </div>
      </div>

      {statusMsg && <div className="card" style={{ background: "#ECFDF5", color: "#065F46", fontWeight: 600 }}>{statusMsg}</div>}
      {error && <div className="card muted" style={{ color: "#B91C1C", fontWeight: 600 }}>{error}</div>}

      {overview && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
            <div className="card">
              <div className="muted" style={{ fontSize: 12 }}>Pending Approvals</div>
              <div style={{ fontSize: 26, fontWeight: 800, color: overview.pending_approvals > 0 ? "#B45309" : "var(--text)" }}>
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
            <span
              className="pill"
              style={
                overview.google_oauth_enabled
                  ? { background: "#ECFDF5", color: "#065F46" }
                  : { background: "#FEF3C7", color: "#92400E" }
              }
            >
              Google Sign-In: {overview.google_oauth_enabled ? "Configured" : "Not configured yet"}
            </span>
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
