"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, LogOut, MessageSquarePlus, Search, Send, UserPlus, Users, X } from "lucide-react";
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
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showGroupInfo, setShowGroupInfo] = useState(false);
  const [addMemberIds, setAddMemberIds] = useState<string[]>([]);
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
    setShowGroupInfo(false);
    setAddMemberIds([]);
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

  async function createGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!groupName.trim()) {
      setError("Enter a group name.");
      return;
    }
    setError("");
    try {
      const created = await apiRequest<ConversationItem>("/conversations/", {
        method: "POST",
        body: JSON.stringify({
          is_group: true,
          name: groupName.trim(),
          member_ids: selectedIds,
        }),
      });
      setShowGroupModal(false);
      setGroupName("");
      setSelectedIds([]);
      setActiveId(created.id);
      setMobileShowThread(true);
      loadConvs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create group.");
    }
  }

  async function addMembersToGroup() {
    if (!activeId || addMemberIds.length === 0) return;
    setError("");
    try {
      await apiRequest(`/conversations/${activeId}/members/`, {
        method: "POST",
        body: JSON.stringify({ member_ids: addMemberIds }),
      });
      setAddMemberIds([]);
      loadConvs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add members.");
    }
  }

  async function leaveGroup() {
    if (!activeId) return;
    setError("");
    try {
      await apiRequest(`/conversations/${activeId}/leave/`, { method: "POST" });
      setActiveId(null);
      setMobileShowThread(false);
      setShowGroupInfo(false);
      loadConvs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not leave group.");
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

  function toggleSelection(id: string, list: string[], setter: (v: string[]) => void) {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  const activeConv = convs.find((c) => c.id === activeId) || null;
  const isGroup = Boolean(activeConv?.is_group);
  const activePeer = !isGroup ? activeConv?.members.find((m) => m.user_id !== user?.id) || null : null;
  const activeMyMember = activeConv?.members.find((m) => m.user_id === user?.id) || null;
  const isGroupAdmin = Boolean(isGroup && (activeMyMember?.is_admin || activeConv?.created_by === user?.id));
  const activeTitle = activeConv ? (isGroup ? activeConv.name || "Group Chat" : activePeer?.display_name || "Member") : "";

  const memberIdsInGroup = new Set((activeConv?.members || []).map((m) => m.user_id));
  const candidatesToAdd = members.filter((m) => !memberIdsInGroup.has(m.user_id));

  const filteredConvs = convs.filter((c) => {
    if (!chatSearch.trim()) return true;
    const term = chatSearch.toLowerCase();
    const label = c.is_group
      ? c.name || "Group Chat"
      : c.members.find((m) => m.user_id !== user?.id)?.display_name || "";
    return label.toLowerCase().includes(term) || (c.last_message?.body || "").toLowerCase().includes(term);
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
        {/* Left WhatsApp-style Chats & Groups Pane */}
        <div className="chat-list-pane">
          <div style={{ padding: "14px 12px 10px", background: "var(--bg-elev)", borderBottom: "1px solid var(--border)" }}>
            <div className="row-between" style={{ marginBottom: 10, gap: 6 }}>
              <div>
                <strong style={{ fontSize: 16 }}>MNIT Chats</strong>
                <div className="muted" style={{ fontSize: 11 }}>{wsLive ? "Live" : "Connected"}</div>
              </div>
              <div className="row" style={{ gap: 4 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => { setShowGroupModal(true); setError(""); }}
                  title="Create a group chat"
                  style={{ padding: "5px 8px" }}
                >
                  <Users size={13} /> Group
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setShowNewChat((v) => !v)}
                  title="Start a direct chat"
                  style={{ padding: "5px 8px" }}
                >
                  <MessageSquarePlus size={13} /> {showNewChat ? "Back" : "New"}
                </button>
              </div>
            </div>
            <div className="row" style={{ gap: 6, background: "var(--bg-soft)", padding: "6px 10px", borderRadius: 999 }}>
              <Search size={14} color="var(--muted)" />
              <input
                style={{ border: 0, background: "transparent", outline: "none", width: "100%", fontSize: 12.5, color: "var(--ink)" }}
                placeholder={showNewChat ? "Search students or alumni..." : "Search chats & groups..."}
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
                No chats yet. Click <strong>New</strong> for a DM or <strong>Group</strong> to create a group chat.
              </div>
            ) : (
              filteredConvs.map((c) => {
                const group = Boolean(c.is_group);
                const peer = !group ? c.members.find((m) => m.user_id !== user?.id) : null;
                const myMember = c.members.find((m) => m.user_id === user?.id);
                const active = activeId === c.id;
                const label = group ? c.name || "Group Chat" : peer?.display_name || "Member";
                const preview = c.last_message
                  ? group
                    ? `${c.last_message.sender_name}: ${c.last_message.body}`
                    : c.last_message.body
                  : group
                    ? `${c.members.length} members`
                    : c.is_request
                      ? "Message request"
                      : "Start chatting...";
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
                      <div className="avatar" style={{ background: group ? "var(--primary)" : "var(--royal)" }}>
                        {group ? <Users size={17} /> : label.slice(0, 2).toUpperCase()}
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="row-between" style={{ flexWrap: "nowrap" }}>
                          <strong style={{ fontSize: 13.5, color: "var(--ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {label}
                          </strong>
                          {c.last_message && (
                            <span className="muted" style={{ fontSize: 10, flexShrink: 0 }}>
                              {new Date(c.last_message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            </span>
                          )}
                        </div>
                        <div className="muted" style={{ fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {preview}
                        </div>
                      </div>
                    </button>
                    {!group && myMember && !myMember.accepted && (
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

        {/* Right Conversation / Group Thread Pane */}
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
              {activeConv ? (
                <div className="row" style={{ gap: 10, minWidth: 0 }}>
                  <div className="avatar" style={{ background: isGroup ? "var(--primary)" : "var(--royal)" }}>
                    {isGroup ? <Users size={17} /> : activeTitle.slice(0, 2).toUpperCase()}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: 15, display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {activeTitle}
                    </strong>
                    <div className="muted" style={{ fontSize: 11.5 }}>
                      {isGroup
                        ? `${activeConv.members.length} members · ${wsLive ? "Live" : "Group chat"}`
                        : activeConv.is_request
                          ? "Pending chat request"
                          : wsLive
                            ? "Real-time chat live"
                            : "MNIT Jaipur Chat"}
                    </div>
                  </div>
                </div>
              ) : (
                <strong className="muted">Select a chat or create a group</strong>
              )}
            </div>
            {isGroup && activeConv && (
              <button type="button" className="btn btn-sm" onClick={() => setShowGroupInfo((v) => !v)}>
                <Users size={13} /> Members
              </button>
            )}
            {!isGroup && activeMyMember && !activeMyMember.accepted && activeConv && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => acceptRequest(activeConv.id)}>
                Accept
              </button>
            )}
          </div>

          {isGroup && showGroupInfo && activeConv && (
            <div style={{ padding: 12, borderBottom: "1px solid var(--border)", background: "var(--bg-soft)", display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="row-between">
                <strong style={{ fontSize: 13 }}>Group Members ({activeConv.members.length})</strong>
                <button type="button" className="btn btn-sm" onClick={leaveGroup}>
                  <LogOut size={12} /> Leave Group
                </button>
              </div>
              <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
                {activeConv.members.map((m) => (
                  <span key={m.user_id} className={`pill${m.is_admin ? " verified" : " tag"}`}>
                    {m.display_name || "Member"}{m.is_admin ? " · Admin" : ""}
                  </span>
                ))}
              </div>
              {isGroupAdmin && candidatesToAdd.length > 0 && (
                <div style={{ borderTop: "1px solid var(--border)", paddingTop: 8 }}>
                  <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>Add students or alumni to this group:</div>
                  <div className="row" style={{ flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                    {candidatesToAdd.map((m) => {
                      const picked = addMemberIds.includes(m.user_id);
                      return (
                        <button
                          key={m.user_id}
                          type="button"
                          className={`btn btn-sm${picked ? " btn-primary" : ""}`}
                          onClick={() => toggleSelection(m.user_id, addMemberIds, setAddMemberIds)}
                        >
                          {picked ? "✓ " : "+ "}{m.display_name}
                        </button>
                      );
                    })}
                  </div>
                  <button type="button" className="btn btn-primary btn-sm" disabled={addMemberIds.length === 0} onClick={addMembersToGroup}>
                    <UserPlus size={13} /> Add Selected ({addMemberIds.length})
                  </button>
                </div>
              )}
            </div>
          )}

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
                Talk 1-to-1 or create a group with MNIT students and alumni.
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
                    {isGroup && !mine && (
                      <div style={{ fontSize: 11, fontWeight: 700, color: "var(--primary)", marginBottom: 2 }}>
                        {m.sender_name}
                      </div>
                    )}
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
              placeholder={activeId ? (isGroup ? `Message ${activeTitle}...` : "Type a message...") : "Choose a chat or group first..."}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button type="submit" disabled={!activeId || !draft.trim()} className="btn btn-primary" aria-label="Send message">
              <Send size={15} />
            </button>
          </form>
        </div>
      </div>

      {showGroupModal && (
        <div
          style={{
            position: "fixed", inset: 0, zIndex: 90,
            background: "rgba(19,34,61,0.48)", backdropFilter: "blur(4px)",
            display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
          }}
          onClick={() => setShowGroupModal(false)}
        >
          <form
            onSubmit={createGroup}
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 440, maxHeight: "86vh", overflowY: "auto", display: "flex", flexDirection: "column", gap: 10 }}
          >
            <div className="row-between">
              <div className="row" style={{ gap: 8 }}>
                <Users size={18} color="var(--primary)" />
                <strong>Create Group Chat</strong>
              </div>
              <button type="button" className="icon-btn" onClick={() => setShowGroupModal(false)} aria-label="Close">
                <X size={15} />
              </button>
            </div>
            <input
              className="input"
              required
              maxLength={120}
              placeholder="Group name (e.g. AIDE 2026, Hostel H9)"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
            />
            <div className="muted" style={{ fontSize: 12 }}>
              Select students &amp; alumni to add ({selectedIds.length} selected):
            </div>
            <div style={{ maxHeight: 240, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 10, padding: 6 }}>
              {members.length === 0 ? (
                <div className="muted" style={{ padding: 10 }}>No other members yet — you can add them later!</div>
              ) : (
                members.map((m) => {
                  const checked = selectedIds.includes(m.user_id);
                  return (
                    <label
                      key={m.user_id}
                      className="row"
                      style={{
                        padding: "7px 8px", borderRadius: 8, cursor: "pointer",
                        background: checked ? "rgba(184,92,67,0.10)" : "transparent",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelection(m.user_id, selectedIds, setSelectedIds)}
                      />
                      <div>
                        <strong style={{ fontSize: 13 }}>{m.display_name}</strong>
                        <div className="muted" style={{ fontSize: 11 }}>{m.department || "MNIT Jaipur"} · {m.role}</div>
                      </div>
                    </label>
                  );
                })
              )}
            </div>
            <button type="submit" className="btn btn-primary">
              Create Group ({selectedIds.length + 1} members)
            </button>
          </form>
        </div>
      )}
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
