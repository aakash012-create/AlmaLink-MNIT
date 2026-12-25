"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import type { ChatMessage, ConversationItem, MemberProfile } from "@/lib/types";
import { apiRequest, unwrapList, wsChatUrl } from "@/services/api";

export default function MessagesPage() {
  const { user } = useAuth();
  const [convs, setConvs] = useState<ConversationItem[]>([]);
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [recipientId, setRecipientId] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [wsLive, setWsLive] = useState(false);
  const [error, setError] = useState("");
  const wsRef = useRef<WebSocket | null>(null);

  const loadConvs = useCallback(async () => {
    if (!user) return;
    try {
      const [cRes, uRes] = await Promise.all([
        apiRequest<ConversationItem[] | { results: ConversationItem[] }>("/conversations/"),
        apiRequest<MemberProfile[] | { results: MemberProfile[] }>("/users/"),
      ]);
      const list = unwrapList(cRes);
      setConvs(list);
      setMembers(unwrapList(uRes).filter((m) => m.user_id !== user.id));
      if (!activeId && list.length > 0) setActiveId(list[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load conversations.");
    }
  }, [user, activeId]);

  useEffect(() => { loadConvs(); }, [loadConvs]);

  useEffect(() => {
    if (!user || !activeId) { setMessages([]); return; }
    let alive = true;
    apiRequest<ChatMessage[]>(`/conversations/${activeId}/messages/`)
      .then((data) => { if (alive) setMessages(data); })
      .catch((err) => { if (alive) setError(err instanceof Error ? err.message : "Could not load messages."); });

    // Open authenticated WebSocket if ASGI server is running
    try {
      const ws = new WebSocket(wsChatUrl(activeId));
      wsRef.current = ws;
      ws.onopen = () => { if (alive) setWsLive(true); };
      ws.onclose = () => { if (alive) setWsLive(false); };
      ws.onerror = () => { if (alive) setWsLive(false); };
      ws.onmessage = (evt) => {
        try {
          const incoming = JSON.parse(evt.data) as ChatMessage;
          setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
        } catch {
          // ignore malformed frame
        }
      };
      return () => {
        alive = false;
        ws.close();
        wsRef.current = null;
      };
    } catch {
      return () => { alive = false; };
    }
  }, [user, activeId]);

  async function startConversation() {
    if (!recipientId) return;
    try {
      const created = await apiRequest<ConversationItem>("/conversations/", {
        method: "POST",
        body: JSON.stringify({ recipient_id: recipientId }),
      });
      setRecipientId("");
      setActiveId(created.id);
      loadConvs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start conversation.");
    }
  }

  async function acceptRequest(convId: string) {
    try {
      await apiRequest(`/conversations/${convId}/accept/`, { method: "POST" });
      loadConvs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept request.");
    }
  }

  async function sendMsg(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId || !draft.trim()) return;
    const text = draft.trim();
    setDraft("");
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ body: text }));
      return;
    }
    try {
      const saved = await apiRequest<ChatMessage>(`/conversations/${activeId}/messages/`, {
        method: "POST",
        body: JSON.stringify({ body: text }),
      });
      setMessages((prev) => [...prev, saved]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send message.");
    }
  }

  return (
    <AppShell>
      <div className="hero-banner">
        <img className="bg-art" src="/assets/01-mobile-app/09-messages-annapurna-courtyard-390x844.svg" alt="Annapurna Courtyard" />
        <div className="overlay-content">
          <span className="pill">{wsLive ? "WebSocket Live" : "REST Connected"} · Anti-IDOR</span>
          <h2>Messages &amp; Requests</h2>
          <p>Private conversations backed by server-verified membership (<code>/ws/chat/&#123;conversation_id&#125;/</code>).</p>
        </div>
      </div>

      <div className="card row">
        <select className="select" value={recipientId} onChange={(e) => setRecipientId(e.target.value)}>
          <option value="">Start new conversation with a member...</option>
          {members.map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name} ({m.department || m.academic_status})</option>)}
        </select>
        <button type="button" className="btn btn-primary btn-sm" onClick={startConversation} disabled={!recipientId}>Start</button>
      </div>

      {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}

      <div className="card grid-2" style={{ gridTemplateColumns: "230px minmax(0, 1fr)", minHeight: 380 }}>
        <div style={{ borderRight: "1px solid var(--border)", paddingRight: 12 }}>
          {convs.length === 0 ? (
            <div className="muted">No conversations yet.</div>
          ) : (
            convs.map((c) => {
              const peer = c.members.find((m) => m.user_id !== user?.id);
              const myMember = c.members.find((m) => m.user_id === user?.id);
              return (
                <div key={c.id} style={{ marginBottom: 6 }}>
                  <button
                    type="button"
                    onClick={() => setActiveId(c.id)}
                    className={`nav-item${activeId === c.id ? " active" : ""}`}
                    style={{ width: "100%", textAlign: "left", border: 0, background: activeId === c.id ? undefined : "transparent", cursor: "pointer", flexDirection: "column", alignItems: "flex-start", gap: 2 }}
                  >
                    <strong style={{ fontSize: 13 }}>{peer?.display_name || "Member"}</strong>
                    {c.is_request && <span className="pill pending">Message Request</span>}
                  </button>
                  {myMember && !myMember.accepted && (
                    <button type="button" className="btn btn-primary btn-sm" style={{ marginTop: 4 }} onClick={() => acceptRequest(c.id)}>Accept</button>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 320, overflowY: "auto" }}>
            {!activeId ? (
              <div className="muted">Select or start a conversation.</div>
            ) : messages.length === 0 ? (
              <div className="muted">No messages yet. Say hello!</div>
            ) : (
              messages.map((m) => {
                const mine = m.sender_id === user?.id;
                return (
                  <div
                    key={m.id}
                    style={{
                      alignSelf: mine ? "flex-end" : "flex-start",
                      maxWidth: "82%", padding: "9px 13px", borderRadius: 12,
                      background: mine ? "var(--primary)" : "var(--bg-soft)",
                      color: mine ? "#fff" : "var(--ink)", fontSize: 13.5,
                    }}
                  >
                    <div>{m.body}</div>
                    <div style={{ fontSize: 10.5, opacity: 0.72, marginTop: 3 }}>{m.sender_name} · {new Date(m.created_at).toLocaleTimeString()}</div>
                  </div>
                );
              })
            )}
          </div>
          <form onSubmit={sendMsg} className="row">
            <input className="input" disabled={!activeId} placeholder="Write a message..." value={draft} onChange={(e) => setDraft(e.target.value)} />
            <button type="submit" disabled={!activeId} className="btn btn-primary"><Send size={14} /></button>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
