"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, CheckCircle2, MessageCircle, UserPlus } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { readSwrCache, writeSwrCache } from "@/lib/swrCache";
import type { ConversationItem, MemberProfile } from "@/lib/types";
import { apiRequest, unwrapList } from "@/services/api";

interface ConnRow {
  id: string;
  sender: string;
  sender_name: string;
  receiver: string;
  receiver_name: string;
  status: string;
}

export default function NetworkPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [connections, setConnections] = useState<ConnRow[]>([]);
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [debouncedDept, setDebouncedDept] = useState("");
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQ(q.trim());
      setDebouncedDept(dept.trim());
    }, 250);
    return () => window.clearTimeout(t);
  }, [q, dept]);

  const loadData = useCallback(async () => {
    if (!user) return;
    const cacheKey = `almalink_network_${user.id}`;
    const isFiltered = Boolean(debouncedQ || debouncedDept);
    let hadCache = false;
    if (!isFiltered) {
      const cached = readSwrCache<{ members: MemberProfile[]; connections: ConnRow[] }>(cacheKey);
      if (cached) {
        setMembers(cached.members);
        setConnections(cached.connections);
        setLoading(false);
        hadCache = true;
      }
    }
    if (!hadCache) setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (debouncedQ) params.set("q", debouncedQ);
      if (debouncedDept) params.set("department", debouncedDept);
      const [uRes, cRes] = await Promise.all([
        apiRequest<MemberProfile[] | { results: MemberProfile[] }>(`/users/?${params.toString()}`),
        apiRequest<ConnRow[] | { results: ConnRow[] }>("/connections/"),
      ]);
      const nextMembers = unwrapList(uRes).filter((m) => m.user_id !== user.id);
      const nextConns = unwrapList(cRes);
      setMembers(nextMembers);
      setConnections(nextConns);
      if (!isFiltered) writeSwrCache(cacheKey, { members: nextMembers, connections: nextConns });
    } catch (err) {
      if (!hadCache) setError(err instanceof Error ? err.message : "Failed to load directory.");
    } finally {
      setLoading(false);
    }
  }, [user, debouncedQ, debouncedDept]);

  useEffect(() => { loadData(); }, [loadData]);

  async function sendConnect(receiverId: string) {
    setError("");
    try {
      await apiRequest("/connections/", { method: "POST", body: JSON.stringify({ receiver: receiverId }) });
      setMsg("Connection request sent.");
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send request.");
    }
  }

  async function respondConn(id: string, action: "accept" | "decline" | "withdraw") {
    try {
      await apiRequest(`/connections/${id}/respond/`, { method: "POST", body: JSON.stringify({ action }) });
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    }
  }

  async function messageMember(userId: string) {
    try {
      const conv = await apiRequest<ConversationItem>("/conversations/", {
        method: "POST",
        body: JSON.stringify({ recipient_id: userId }),
      });
      router.push(`/messages?chat=${conv.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open chat.");
    }
  }

  async function blockUser(userId: string) {
    try {
      await apiRequest("/blocks/", { method: "POST", body: JSON.stringify({ blocked: userId }) });
      setMsg("User blocked and hidden from your network.");
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not block user.");
    }
  }

  return (
    <AppShell>
      <div className="hero-banner">
        <img className="bg-art" src="/assets/01-mobile-app/06-network-hostels-390x844.svg" alt="MNIT Hostels" />
        <div className="overlay-content">
          <span className="pill">Network · MNIT Hostels &amp; Directory</span>
          <h2>Student &amp; Scholar Directory</h2>
          <p>Search verified students, seniors, and postgraduate scholars by branch, year, hostel, or skills.</p>
        </div>
      </div>

      <div className="card grid-2">
        <input className="input" placeholder="Search name, department, or bio..." value={q} onChange={(e) => setQ(e.target.value)} />
        <input className="input" placeholder="Filter by department (e.g., CSE, ECE, Civil)" value={dept} onChange={(e) => setDept(e.target.value)} />
      </div>

      {msg && <div className="pill verified" style={{ alignSelf: "flex-start" }}>{msg}</div>}
      {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}

      {connections.length > 0 && (
        <div className="card">
          <strong style={{ display: "block", marginBottom: 8 }}>Connection Requests &amp; Links</strong>
          {connections.map((c) => {
            const incoming = c.receiver === user?.id;
            return (
              <div key={c.id} className="row-between" style={{ padding: "8px 0", borderTop: "1px solid var(--border)" }}>
                <span><strong>{incoming ? c.sender_name : c.receiver_name}</strong> · <span className="muted">{c.status}</span></span>
                {c.status === "pending" && (
                  <div className="row">
                    {incoming ? (
                      <>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => respondConn(c.id, "accept")}>Accept</button>
                        <button type="button" className="btn btn-sm" onClick={() => respondConn(c.id, "decline")}>Decline</button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-sm" onClick={() => respondConn(c.id, "withdraw")}>Withdraw</button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {loading ? (
        <div className="card muted">Loading members...</div>
      ) : members.length === 0 ? (
        <div className="card muted" style={{ textAlign: "center", padding: 32 }}>
          No matching members found yet. Invite classmates to register to grow the directory!
        </div>
      ) : (
        <div className="grid-2">
          {members.map((m) => (
            <div key={m.id} className="card">
              <div className="row" style={{ marginBottom: 8 }}>
                <div className="avatar">{(m.display_name || "M").split(" ").map((s) => s[0]).join("").slice(0, 2)}</div>
                <div>
                  <strong style={{ fontSize: 15 }}>{m.display_name}</strong>
                  <div className="muted">{m.department || "MNIT Jaipur"}{m.hostel ? ` · ${m.hostel}` : ""}</div>
                </div>
              </div>
              {m.verification_status.startsWith("verified") && (
                <div style={{ marginBottom: 8 }}>
                  <span className="pill verified"><CheckCircle2 size={11} /> {m.verification_status === "verified_alumni" ? "Verified Alumni" : "Verified Student"}</span>
                </div>
              )}
              {m.headline && <p className="muted" style={{ margin: "0 0 10px" }}>{m.headline}</p>}
              {(m.skills || []).length > 0 && (
                <div className="row" style={{ flexWrap: "wrap", marginBottom: 12 }}>
                  {m.skills.map((s) => <span key={s} className="pill tag">{s}</span>)}
                </div>
              )}
              <div className="row-between" style={{ flexWrap: "wrap", gap: 6 }}>
                <div className="row" style={{ gap: 6 }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => messageMember(m.user_id)}>
                    <MessageCircle size={13} /> Message
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => sendConnect(m.user_id)}>
                    <UserPlus size={14} /> Connect
                  </button>
                </div>
                <button type="button" className="btn btn-sm" onClick={() => blockUser(m.user_id)}>
                  <Ban size={13} /> Block
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
