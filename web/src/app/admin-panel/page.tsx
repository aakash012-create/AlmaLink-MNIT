"use client";

import { useCallback, useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { apiRequest, unwrapList } from "@/services/api";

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
  const [queue, setQueue] = useState<VerificationRow[]>([]);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    setError("");
    try {
      const [vRes, rRes, aRes] = await Promise.all([
        apiRequest<VerificationRow[] | { results: VerificationRow[] }>("/admin/verifications/"),
        apiRequest<ReportRow[] | { results: ReportRow[] }>("/admin/reports/"),
        apiRequest<AuditRow[] | { results: AuditRow[] }>("/admin/audit-logs/"),
      ]);
      setQueue(unwrapList(vRes));
      setReports(unwrapList(rRes));
      setLogs(unwrapList(aRes));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Moderator or Admin role required.");
    }
  }, [user]);

  useEffect(() => { load(); }, [load]);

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
      await apiRequest(`/admin/reports/${id}/action/`, { method: "POST", body: JSON.stringify({ status: statusVal, action_type: statusVal, reason: "Reviewed in panel" }) });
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
          <span className="pill" style={{ background: "rgba(217,167,96,0.25)", color: "#F1D39A" }}>Trust &amp; Administration</span>
          <h2>Verification Review &amp; Audit Logs</h2>
          <p>Server-enforced moderator/admin queues preserving community integrity and complete accountability.</p>
        </div>
      </div>

      {error && <div className="card muted" style={{ color: "#B91C1C", fontWeight: 600 }}>{error}</div>}

      <div className="card">
        <div className="row" style={{ gap: 8, marginBottom: 12 }}>
          <ShieldCheck size={18} color="var(--primary)" />
          <strong>Verification Queue</strong>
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
        <strong style={{ display: "block", marginBottom: 8 }}>Reports Queue</strong>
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
