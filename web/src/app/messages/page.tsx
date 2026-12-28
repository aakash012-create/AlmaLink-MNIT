"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, MessageSquarePlus, Search, Send, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { SponsoredAdCard } from "@/components/SponsoredAdCard";
import type { ChatMessage, ConversationItem, MemberProfile } from "@/lib/types";
import { apiRequest, unwrapList, wsChatUrl } from "@/services/api";

function ChatsContent() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const initialChatId = searchParams.get("chat");

  const [convs, setConvs] = useState<ConversationItem[]>([]);
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [chatSearch, setChatSearch] = useState("");
  const [showNewChat, setShowNewChat] = useState(false);
  const [contactSearch, setContactSearch] = useState("");
  const [activeId, setActiveId] = useState<string | null>(initialChatId);
  const [mobileShowThread, setMobileShowThread] = useState<boolean>(Boolean(initialChatId));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [wsLive, setWsLive] = useState(false);
  const [error, setError] = useState("");
  const wsRef = useRef<WebSocket | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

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
      setActiveId((prev) => prev || initialChatId || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load chats.");
    }
  }, [user, initialChatId]);

  useEffect(() => { loadConvs(); }, [loadConvs]);

  useEffect(() => {
    if (!user || !activeId) { setMessages([]); return; }
    let alive = true;
    apiRequest<ChatMessage[]>(`/conversations/${activeId}/messages/`)
      .then((data) => { if (alive) setMessages(data); })
      .catch((err) => { if (alive) setError(err instanceof Error ? err.message : "Could not load messages."); });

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

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  // Fallback polling when WebSocket isn't active (keeps chats live on free hosts too).
  useEffect(() => {
    if (!user || wsLive) return;
    const timer = setInterval(() => {
      loadConvs();
      if (activeId) {
        apiRequest<ChatMessage[]>(`/conversations/${activeId}/messages/`)
          .then((data) => setMessages(data))
          .catch(() => {});
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [user, wsLive, activeId, loadConvs]);

  async function startChatWith(recipientId: string) {
    setError("");
    try {
      const created = await apiRequest<ConversationItem>("/conversations/", {
        method: "POST",
        body: JSON.stringify({ recipient_id: recipientId }),
      });
      setShowNewChat(false);
      setActiveId(created.id);
      setMobileShowThread(true);
      loadConvs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start chat.");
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
      loadConvs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send message.");
    }
  }

  const activeConv = convs.find((c) => c.id === activeId) || null;
  const activePeer = activeConv?.members.find((m) => m.user_id !== user?.id) || null;
  const activeMyMember = activeConv?.members.find((m) => m.user_id === user?.id) || null;

  const filteredConvs = convs.filter((c) => {
    if (!chatSearch.trim()) return true;
    const peer = c.members.find((m) => m.user_id !== user?.id);
    const term = chatSearch.toLowerCase();
    return (
      (peer?.display_name || "").toLowerCase().includes(term) ||
      (c.last_message?.body || "").toLowerCase().includes(term)
    );
  });

  const filteredMembers = members.filter((m) => {
    if (!contactSearch.trim()) return true;
    const term = contactSearch.toLowerCase();
    return (
      m.display_name.toLowerCase().includes(term) ||
      (m.department || "").toLowerCase().includes(term) ||
      (m.academic_status || "").toLowerCase().includes(term)
    );
  });

  return (
    <AppShell>
      {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}

      <div className={`card chat-shell${mobileShowThread ? " thread-open" : ""}`}>
        {/* Left WhatsApp-style Chats & Contacts Pane */}
        <div className="chat-list-pane">
          <div style={{ padding: "14px 14px 10px", background: "var(--bg-elev)", borderBottom: "1px solid var(--border)" }}>
            <div className="row-between" style={{ marginBottom: 10 }}>
              <div>
                <strong style={{ fontSize: 17 }}>MNIT Chats</strong>
                <div className="muted" style={{ fontSize: 11 }}>Students &amp; Alumni · {wsLive ? "Live" : "Connected"}</div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setShowNewChat((v) => !v)}
                title="Start a new chat"
              >
                <MessageSquarePlus size={14} /> {showNewChat ? "Back" : "New"}
              </button>
            </div>
            <div className="row" style={{ gap: 6, background: "var(--bg-soft)", padding: "6px 10px", borderRadius: 999 }}>
              <Search size={14} color="var(--muted)" />
              <input
                style={{ border: 0, background: "transparent", outline: "none", width: "100%", fontSize: 12.5, color: "var(--ink)" }}
                placeholder={showNewChat ? "Search students or alumni..." : "Search chats..."}
                value={showNewChat ? contactSearch : chatSearch}
                onChange={(e) => (showNewChat ? setContactSearch(e.target.value) : setChatSearch(e.target.value))}
              />
              {(showNewChat ? contactSearch : chatSearch) && (
                <button
                  type="button"
                  onClick={() => (showNewChat ? setContactSearch("") : setChatSearch(""))}
                  style={{ border: 0, background: "transparent", cursor: "pointer", padding: 0, display: "inline-flex" }}
                  aria-label="Clear search"
                >
                  <X size={13} color="var(--muted)" />
                </button>
              )}
            </div>
          </div>

          <div style={{ flex: 1, overflowY: "auto", padding: 8 }}>
            {showNewChat ? (
              filteredMembers.length === 0 ? (
                <div className="muted" style={{ padding: 14, textAlign: "center" }}>No students or alumni found yet.</div>
              ) : (
                filteredMembers.map((m) => (
                  <button
                    key={m.user_id}
                    type="button"
                    onClick={() => startChatWith(m.user_id)}
                    style={{
                      width: "100%", textAlign: "left", border: 0, background: "transparent",
                      padding: "9px 10px", borderRadius: 10, cursor: "pointer", display: "flex", gap: 10, alignItems: "center",
                    }}
                  >
                    <div className="avatar">{(m.display_name || "M").slice(0, 2).toUpperCase()}</div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 13.5, color: "var(--ink)" }}>{m.display_name}</div>
                      <div className="muted" style={{ fontSize: 11.5 }}>{m.department || "MNIT Jaipur"} · {m.role}</div>
                    </div>
                  </button>
                ))
              )
            ) : filteredConvs.length === 0 ? (
              <div className="muted" style={{ padding: 16, textAlign: "center", fontSize: 13 }}>
                No chats yet. Click <strong>New</strong> above to message any MNIT student or alumni.
              </div>
            ) : (
              filteredConvs.map((c) => {
                const peer = c.members.find((m) => m.user_id !== user?.id);
                const myMember = c.members.find((m) => m.user_id === user?.id);
                const active = activeId === c.id;
                return (
                  <div key={c.id} style={{ marginBottom: 4 }}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveId(c.id);
                        setMobileShowThread(true);
                      }}
                      style={{
                        width: "100%", textAlign: "left", border: 0, cursor: "pointer",
                        padding: "10px", borderRadius: 10, display: "flex", gap: 10, alignItems: "center",
                        background: active ? "rgba(184,92,67,0.14)" : "transparent",
                      }}
                    >
                      <div className="avatar">{(peer?.display_name || "M").slice(0, 2).toUpperCase()}</div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="row-between">
                          <strong style={{ fontSize: 13.5, color: "var(--ink)" }}>{peer?.display_name || "Member"}</strong>
                          {c.last_message && (
                            <span className="muted" style={{ fontSize: 10 }}>
                              {new Date(c.last_message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            </span>
                          )}
                        </div>
                        <div className="muted" style={{ fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {c.last_message?.body || (c.is_request ? "Message request" : "Start chatting...")}
                        </div>
                      </div>
                    </button>
                    {myMember && !myMember.accepted && (
                      <button type="button" className="btn btn-primary btn-sm" style={{ margin: "2px 0 6px 52px" }} onClick={() => acceptRequest(c.id)}>
                        Accept Chat
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div style={{ padding: 8, borderTop: "1px solid var(--border)" }}>
            <SponsoredAdCard placement="chat_list" compact />
          </div>
        </div>

        {/* Right WhatsApp-style Conversation Window */}
        <div className="chat-thread-pane">
          <div style={{ padding: "12px 14px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, background: "var(--bg-elev)" }}>
            <div className="row" style={{ gap: 8, minWidth: 0, flex: 1 }}>
              <button
                type="button"
                className="icon-btn chat-back-btn"
                onClick={() => setMobileShowThread(false)}
                aria-label="Back to chats"
              >
                <ArrowLeft size={16} />
              </button>
              {activePeer ? (
                <div className="row" style={{ gap: 10, minWidth: 0 }}>
                  <div className="avatar">{(activePeer.display_name || "M").slice(0, 2).toUpperCase()}</div>
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: 15, display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {activePeer.display_name}
                    </strong>
                    <div className="muted" style={{ fontSize: 11.5 }}>
                      {activeConv?.is_request ? "Pending chat request" : wsLive ? "Real-time chat live" : "MNIT Jaipur Chat"}
                    </div>
                  </div>
                </div>
              ) : (
                <strong className="muted">Select a chat or click New to start</strong>
              )}
            </div>
            {activeMyMember && !activeMyMember.accepted && activeConv && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => acceptRequest(activeConv.id)}>
                Accept
              </button>
            )}
          </div>

          <div
            style={{
              flex: 1,
              overflowY: "auto",
              padding: 16,
              display: "flex",
              flexDirection: "column",
              gap: 8,
              backgroundImage: "linear-gradient(rgba(250,243,234,0.88), rgba(250,243,234,0.92)), url('/assets/01-mobile-app/09-messages-annapurna-courtyard-390x844.svg')",
              backgroundSize: "cover",
              backgroundPosition: "center",
            }}
          >
            {!activeId ? (
              <div className="muted" style={{ margin: "auto", textAlign: "center", maxWidth: 320 }}>
                <strong style={{ display: "block", marginBottom: 6, color: "var(--ink)", fontSize: 16 }}>Welcome to AlmaLink MNIT Chats</strong>
                Talk directly with MNIT students and verified alumni in real time.
              </div>
            ) : messages.length === 0 ? (
              <div className="muted" style={{ margin: "auto" }}>No messages yet. Say hello!</div>
            ) : (
              messages.map((m) => {
                const mine = m.sender_id === user?.id;
                return (
                  <div
                    key={m.id}
                    className="chat-bubble"
                    style={{
                      alignSelf: mine ? "flex-end" : "flex-start",
                      borderRadius: mine ? "14px 14px 4px 14px" : "14px 14px 14px 4px",
                      background: mine ? "var(--primary)" : "#FFFFFF",
                      color: mine ? "#FFFFFF" : "#1F2937",
                      border: mine ? "none" : "1px solid var(--border)",
                    }}
                  >
                    <div>{m.body}</div>
                    <div style={{ fontSize: 10, opacity: 0.72, marginTop: 3, textAlign: "right" }}>
                      {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          <form onSubmit={sendMsg} className="row" style={{ padding: "10px 14px", borderTop: "1px solid var(--border)", background: "var(--bg-elev)" }}>
            <input
              className="input"
              disabled={!activeId}
              placeholder={activeId ? "Type a message..." : "Choose a chat first..."}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button type="submit" disabled={!activeId || !draft.trim()} className="btn btn-primary" aria-label="Send message">
              <Send size={15} />
            </button>
          </form>
        </div>
      </div>
    </AppShell>
  );
}

export default function MessagesPage() {
  return (
    <Suspense fallback={<AppShell><div className="card muted">Loading chats...</div></AppShell>}>
      <ChatsContent />
    </Suspense>
  );
}
