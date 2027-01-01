"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowDown, ArrowLeft, BarChart2, Bell, BellOff, Check, CheckCheck, Copy, CornerUpLeft,
  Download, FileText, Film, Forward, ImagePlus, LogOut, Megaphone, MessageSquarePlus,
  Mic, Paperclip, Pause, Pencil, Pin, Play, Search, Send, Smile, Trash2, UserPlus, Users, X,
} from "lucide-react";

const REACTION_EMOJIS = ["❤️", "👍", "😂", "😮", "😢", "🙏", "🔥", "🎉"];
const COMPOSER_EMOJIS = [
  "😀", "😂", "🤣", "😊", "😍", "🥰", "😎", "🤩",
  "🙏", "👍", "👏", "🔥", "💯", "🎉", "❤️", "✨",
  "😭", "😮", "🤔", "😅", "🤝", "✌️", "👌", "🎓",
  "📚", "💻", "☕", "🍕", "🏏", "🚀", "🌟", "📌",
];

function formatDateLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(d, now)) return "Today";
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (sameDay(d, yest)) return "Yesterday";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar } from "@/components/Avatar";
import { CreatePollModal, PollCard } from "@/components/PollCard";
import { SponsoredAdCard } from "@/components/SponsoredAdCard";
import type { ChatMessage, ConversationItem, MemberProfile, PollItem } from "@/lib/types";
import { optimizeImageUrl, optimizeVideoUrl } from "@/lib/mediaUrl";
import { notifyChatsUpdated } from "@/lib/phoneNotifications";
import { apiRequest, unwrapList, wsChatUrl } from "@/services/api";

function formatBytes(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const whole = Math.floor(sec);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function VoiceMessagePlayer({ url, mine }: { url: string; mine: boolean }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
      el.play().catch(() => {});
    }
  }

  function onSeek(e: React.ChangeEvent<HTMLInputElement>) {
    const el = audioRef.current;
    if (!el || !Number.isFinite(duration) || duration <= 0) return;
    const next = Number(e.target.value);
    el.currentTime = next;
    setCurrent(next);
  }

  const maxDur = Number.isFinite(duration) && duration > 0 ? duration : 0;

  return (
    <div className={`voice-player${mine ? " mine" : ""}`}>
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrent(0);
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          setCurrent(e.currentTarget.currentTime || 0);
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
      />
      <button
        type="button"
        className="voice-play-btn"
        onClick={togglePlay}
        aria-label={playing ? "Pause voice message" : "Play voice message"}
      >
        {playing ? <Pause size={15} /> : <Play size={15} style={{ marginLeft: 1 }} />}
      </button>
      <div className="voice-track-wrap">
        <input
          type="range"
          min={0}
          max={maxDur || 1}
          step={0.05}
          value={maxDur ? Math.min(current, maxDur) : 0}
          onChange={onSeek}
          disabled={!maxDur}
          className="voice-range"
          aria-label="Voice message progress"
        />
        <div className="voice-time">
          {playing || current > 0 ? formatDuration(current) : maxDur ? formatDuration(maxDur) : "Voice"}
        </div>
      </div>
    </div>
  );
}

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

  // Attachments, Reply, Edit state
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingFilePreview, setPendingFilePreview] = useState("");
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [sending, setSending] = useState(false);

  // Voice recording (hold mic icon) state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordCancelling, setRecordCancelling] = useState(false);
  const [uploadingVoice, setUploadingVoice] = useState(false);
  const [voiceHint, setVoiceHint] = useState("");

  const wsRef = useRef<WebSocket | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const voiceHintTimerRef = useRef<number | null>(null);
  const recordStartXRef = useRef<number>(0);
  const recordStartTimeRef = useRef<number>(0);
  const recordCancelledRef = useRef<boolean>(false);
  const isHoldingRef = useRef<boolean>(false);
  const activePointerIdRef = useRef<number | null>(null);
  const activeIdRef = useRef<string | null>(activeId);
  const replyingToRef = useRef<ChatMessage | null>(replyingTo);
  const msgScrollRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const lastTypingSentRef = useRef<number>(0);

  // Extra WhatsApp-style features state
  const [showInChatSearch, setShowInChatSearch] = useState(false);
  const [inChatQuery, setInChatQuery] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [reactPickerMsgId, setReactPickerMsgId] = useState<string | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<ChatMessage | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState("");
  const [typingUser, setTypingUser] = useState("");
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [chatToast, setChatToast] = useState("");
  const [convPolls, setConvPolls] = useState<PollItem[]>([]);
  const [showPollsDrawer, setShowPollsDrawer] = useState(false);
  const [showCreatePoll, setShowCreatePoll] = useState(false);

  const flashToast = useCallback((msg: string) => {
    setChatToast(msg);
    window.setTimeout(() => setChatToast(""), 2000);
  }, []);

  useEffect(() => { activeIdRef.current = activeId; }, [activeId]);
  useEffect(() => { replyingToRef.current = replyingTo; }, [replyingTo]);

  // Hide mobile bottom nav bar & topbar when a chat thread is open on phone (WhatsApp-style).
  useEffect(() => {
    const active = Boolean(mobileShowThread && activeId);
    document.body.classList.toggle("chat-thread-open", active);
    return () => {
      document.body.classList.remove("chat-thread-open");
    };
  }, [mobileShowThread, activeId]);

  const showTempVoiceHint = useCallback((msg: string) => {
    setVoiceHint(msg);
    if (voiceHintTimerRef.current) window.clearTimeout(voiceHintTimerRef.current);
    voiceHintTimerRef.current = window.setTimeout(() => setVoiceHint(""), 2200);
  }, []);

  const stopStreamTracks = useCallback(() => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const cancelVoiceRecording = useCallback(() => {
    isHoldingRef.current = false;
    activePointerIdRef.current = null;
    recordCancelledRef.current = true;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      try { rec.stop(); } catch {}
    } else {
      stopStreamTracks();
    }
    setIsRecording(false);
    setRecordCancelling(false);
    setRecordSeconds(0);
  }, [stopStreamTracks]);

  useEffect(() => {
    return () => {
      isHoldingRef.current = false;
      recordCancelledRef.current = true;
      const rec = mediaRecorderRef.current;
      if (rec && rec.state !== "inactive") {
        try { rec.stop(); } catch {}
      }
      stopStreamTracks();
      if (voiceHintTimerRef.current) window.clearTimeout(voiceHintTimerRef.current);
    };
  }, [stopStreamTracks]);

  const clearPendingFile = useCallback(() => {
    setPendingFilePreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return "";
    });
    setPendingFile(null);
    if (photoInputRef.current) photoInputRef.current.value = "";
    if (videoInputRef.current) videoInputRef.current.value = "";
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  useEffect(() => {
    return () => {
      if (pendingFilePreview) URL.revokeObjectURL(pendingFilePreview);
    };
  }, [pendingFilePreview]);

  const loadConvs = useCallback(async () => {
    if (!user) return;
    try {
      const cRes = await apiRequest<ConversationItem[] | { results: ConversationItem[] }>("/conversations/");
      const list = unwrapList(cRes);
      setConvs(list);
      setActiveId((prev) => prev || initialChatId || null);
      try {
        sessionStorage.setItem(`almalink_convs_${user.id}`, JSON.stringify(list));
      } catch {}
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load chats.");
    }
  }, [user, initialChatId]);

  const loadMembers = useCallback(async () => {
    if (!user) return;
    try {
      const uRes = await apiRequest<MemberProfile[] | { results: MemberProfile[] }>("/users/");
      setMembers(unwrapList(uRes).filter((m) => m.user_id !== user.id));
    } catch {}
  }, [user]);

  useEffect(() => {
    if (!user) return;
    // Show cached chat list immediately on open/reopen while refreshing in background.
    try {
      const cached = sessionStorage.getItem(`almalink_convs_${user.id}`);
      if (cached) {
        const list = JSON.parse(cached) as ConversationItem[];
        if (Array.isArray(list)) setConvs((prev) => (prev.length ? prev : list));
      }
    } catch {}
    loadConvs();
    loadMembers();
  }, [user, loadConvs, loadMembers]);

  useEffect(() => {
    setShowGroupInfo(false);
    setAddMemberIds([]);
    setReplyingTo(null);
    setEditingMsg(null);
    setShowAttachMenu(false);
    clearPendingFile();
    cancelVoiceRecording();
    if (!user || !activeId) { setMessages([]); return; }
    let alive = true;
    const msgCacheKey = `almalink_msgs_${user.id}_${activeId}`;
    // Paint cached thread messages immediately when switching chats.
    try {
      const cachedMsgs = sessionStorage.getItem(msgCacheKey);
      if (cachedMsgs) {
        const parsed = JSON.parse(cachedMsgs) as ChatMessage[];
        if (Array.isArray(parsed)) setMessages(parsed);
      } else {
        setMessages([]);
      }
    } catch {
      setMessages([]);
    }
    apiRequest<ChatMessage[]>(`/conversations/${activeId}/messages/`)
      .then((data) => {
        if (!alive) return;
        setMessages(data);
        try { sessionStorage.setItem(msgCacheKey, JSON.stringify(data.slice(-120))); } catch {}
        void apiRequest(`/conversations/${activeId}/read/`, { method: "POST" })
          .then(() => {
            setConvs((prev) => prev.map((c) => (c.id === activeId ? { ...c, unread_count: 0 } : c)));
            notifyChatsUpdated(user.id);
          })
          .catch(() => {});
      })
      .catch((err) => { if (alive) setError(err instanceof Error ? err.message : "Could not load messages."); });

    setShowInChatSearch(false);
    setInChatQuery("");
    setShowEmojiPicker(false);
    setReactPickerMsgId(null);
    setTypingUser("");
    setShowPollsDrawer(false);

    apiRequest<PollItem[]>(`/polls/?conversation=${activeId}`)
      .then((list) => {
        if (!alive) return;
        const rows = Array.isArray(list) ? list : [];
        setConvPolls(rows);
        if (rows.length > 0) setShowPollsDrawer(true);
      })
      .catch(() => { if (alive) setConvPolls([]); });

    try {
      const ws = new WebSocket(wsChatUrl(activeId));
      wsRef.current = ws;
      ws.onopen = () => { if (alive) setWsLive(true); };
      ws.onclose = () => { if (alive) setWsLive(false); };
      ws.onerror = () => { if (alive) setWsLive(false); };
      ws.onmessage = (evt) => {
        try {
          const incoming = JSON.parse(evt.data) as {
            event?: string;
            message?: ChatMessage;
            message_id?: string;
            poll?: Omit<PollItem, "my_option_id"> & { my_option_id?: string | null };
            poll_id?: string;
            actor_id?: string;
            actor_emoji?: string | null;
            reactions?: { emoji: string; count: number }[];
            user_id?: string;
            sender_name?: string;
            last_read_at?: string;
            conversation_id?: string;
            pinned_message?: ConversationItem["pinned_message"];
          } & ChatMessage;

          if (incoming.event === "typing") {
            if (incoming.user_id && incoming.user_id !== user.id) {
              setTypingUser(incoming.sender_name || "Someone");
              if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
              typingTimerRef.current = window.setTimeout(() => setTypingUser(""), 2600);
            }
            return;
          }
          if (incoming.event === "read" && incoming.user_id && incoming.last_read_at) {
            setConvs((prev) =>
              prev.map((c) =>
                c.id === activeId
                  ? {
                      ...c,
                      members: c.members.map((m) =>
                        m.user_id === incoming.user_id ? { ...m, last_read_at: incoming.last_read_at } : m
                      ),
                    }
                  : c
              )
            );
            return;
          }
          if (incoming.event === "pinned" && incoming.conversation_id) {
            setConvs((prev) =>
              prev.map((c) =>
                c.id === incoming.conversation_id ? { ...c, pinned_message: incoming.pinned_message ?? null } : c
              )
            );
            return;
          }
          if (incoming.event === "poll_created" && incoming.poll) {
            const np = { ...incoming.poll, my_option_id: incoming.poll.my_option_id ?? null } as PollItem;
            setConvPolls((prev) => (prev.some((p) => p.id === np.id) ? prev : [np, ...prev]));
            setShowPollsDrawer(true);
            return;
          }
          if (incoming.event === "poll_updated" && incoming.poll) {
            const up = incoming.poll;
            setConvPolls((prev) =>
              prev.map((p) => (p.id === up.id ? { ...up, my_option_id: p.my_option_id } : p))
            );
            return;
          }
          if (incoming.event === "poll_deleted" && incoming.poll_id) {
            setConvPolls((prev) => prev.filter((p) => p.id !== incoming.poll_id));
            return;
          }
          if (incoming.event === "reaction") {
            const targetId = incoming.message_id || incoming.message?.id;
            const rawReactions = incoming.reactions ?? incoming.message?.reactions;
            if (!targetId || !rawReactions) return;
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== targetId) return m;
                const prevMineEmoji = m.reactions?.find((r) => r.mine)?.emoji;
                const nextMineEmoji =
                  incoming.actor_id === user.id ? incoming.actor_emoji ?? null : prevMineEmoji ?? null;
                return {
                  ...m,
                  reactions: rawReactions.map((r) => ({
                    emoji: r.emoji,
                    count: r.count,
                    mine: Boolean(nextMineEmoji && r.emoji === nextMineEmoji),
                  })),
                };
              })
            );
            return;
          }
          if (incoming.event === "updated" || incoming.event === "deleted") {
            const target = incoming.message;
            if (!target) return;
            setMessages((prev) => prev.map((m) => (m.id === target.id ? target : m)));
            loadConvs();
            return;
          }
          setTypingUser("");
          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            // Replace matching optimistic temp bubble cleanly when WebSocket echoes the saved message.
            const tempIdx = prev.findIndex(
              (m) => m.id.startsWith("temp-") && m.sender_id === incoming.sender_id && m.body === incoming.body
            );
            if (tempIdx !== -1) {
              const next = [...prev];
              next[tempIdx] = incoming;
              return next;
            }
            return [...prev, incoming];
          });
          if (incoming.sender_id !== user.id) {
            void apiRequest(`/conversations/${activeId}/read/`, { method: "POST" })
              .then(() => {
                setConvs((prev) => prev.map((c) => (c.id === activeId ? { ...c, unread_count: 0 } : c)));
                notifyChatsUpdated(user.id);
              })
              .catch(() => {});
          }
          loadConvs();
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
  }, [user, activeId, clearPendingFile, cancelVoiceRecording, loadConvs]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  useEffect(() => {
    if (!user || wsLive) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      loadConvs();
      if (activeId) {
        apiRequest<ChatMessage[]>(`/conversations/${activeId}/messages/`)
          .then((data) => {
            setMessages(data);
            try { sessionStorage.setItem(`almalink_msgs_${user.id}_${activeId}`, JSON.stringify(data.slice(-120))); } catch {}
          })
          .catch(() => {});
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [user, wsLive, activeId, loadConvs]);

  function onFileSelected(file: File | null) {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setError("File size must be 25 MB or less.");
      return;
    }
    setError("");
    setEditingMsg(null);
    setShowAttachMenu(false);
    if (pendingFilePreview) URL.revokeObjectURL(pendingFilePreview);
    setPendingFile(file);
    if (file.type.startsWith("image/") || file.type.startsWith("video/")) {
      setPendingFilePreview(URL.createObjectURL(file));
    } else {
      setPendingFilePreview("");
    }
  }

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
    if (!activeId || sending) return;
    setError("");

    // Edit existing message
    if (editingMsg) {
      const text = draft.trim();
      if (!text && !(editingMsg.attachments || []).length) return;
      setSending(true);
      try {
        const updated = await apiRequest<ChatMessage>(
          `/conversations/${activeId}/messages/${editingMsg.id}/`,
          { method: "PATCH", body: JSON.stringify({ body: text }) }
        );
        setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        setEditingMsg(null);
        setDraft("");
        loadConvs();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not edit message.");
      } finally {
        setSending(false);
      }
      return;
    }

    // Upload photo / video / file
    if (pendingFile) {
      setSending(true);
      try {
        const fd = new FormData();
        fd.append("file", pendingFile);
        if (draft.trim()) fd.append("body", draft.trim());
        if (replyingTo) fd.append("reply_to", replyingTo.id);
        const saved = await apiRequest<ChatMessage>(`/conversations/${activeId}/messages/`, {
          method: "POST",
          body: fd,
        });
        setMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
        setDraft("");
        setReplyingTo(null);
        clearPendingFile();
        loadConvs();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not upload attachment.");
      } finally {
        setSending(false);
      }
      return;
    }

    if (!draft.trim()) return;
    const text = draft.trim();
    const replySnapshot = replyingTo;
    const replyId = replySnapshot?.id || null;
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const optimistic: ChatMessage = {
      id: tempId,
      sender_id: user?.id || "",
      sender_name: user?.email?.split("@")[0] || "You",
      body: text,
      reply_to: replyId,
      reply_preview: replySnapshot
        ? {
            id: replySnapshot.id,
            sender_name: replySnapshot.sender_name,
            body: replySnapshot.body || "Attachment",
            kind: replySnapshot.attachments?.[0]?.kind || null,
            is_deleted: Boolean(replySnapshot.is_deleted),
          }
        : null,
      attachments: [],
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setDraft("");
    setReplyingTo(null);

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ body: text, reply_to: replyId }));
      return;
    }
    try {
      const saved = await apiRequest<ChatMessage>(`/conversations/${activeId}/messages/`, {
        method: "POST",
        body: JSON.stringify({ body: text, reply_to: replyId }),
      });
      setMessages((prev) => {
        if (prev.some((m) => m.id === saved.id)) {
          return prev.filter((m) => m.id !== tempId);
        }
        return prev.map((m) => (m.id === tempId ? saved : m));
      });
      loadConvs();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setDraft(text);
      setReplyingTo(replySnapshot);
      setError(err instanceof Error ? err.message : "Could not send message.");
    }
  }

  async function deleteMessage(msgId: string) {
    if (!activeId) return;
    setError("");
    try {
      const updated = await apiRequest<ChatMessage>(
        `/conversations/${activeId}/messages/${msgId}/`,
        { method: "DELETE" }
      );
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      if (editingMsg?.id === msgId) {
        setEditingMsg(null);
        setDraft("");
      }
      if (replyingTo?.id === msgId) setReplyingTo(null);
      loadConvs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete message.");
    }
  }

  async function uploadVoiceBlob(blob: Blob, mimeType: string) {
    const targetChatId = activeIdRef.current;
    if (!targetChatId || blob.size === 0) return;
    const ext = mimeType.includes("mp4") ? "m4a" : mimeType.includes("ogg") ? "ogg" : "webm";
    const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: mimeType || "audio/webm" });
    setUploadingVoice(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", "audio");
      const currentReply = replyingToRef.current;
      if (currentReply) fd.append("reply_to", currentReply.id);
      const saved = await apiRequest<ChatMessage>(`/conversations/${targetChatId}/messages/`, {
        method: "POST",
        body: fd,
      });
      setMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
      setReplyingTo(null);
      loadConvs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send voice message.");
    } finally {
      setUploadingVoice(false);
    }
  }

  async function onMicPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    if (!activeId || uploadingVoice || isRecording || sending) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    setError("");
    setShowAttachMenu(false);
    setVoiceHint("");

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Voice recording is not supported on this browser.");
      return;
    }

    isHoldingRef.current = true;
    recordCancelledRef.current = false;
    recordStartXRef.current = e.clientX;
    activePointerIdRef.current = e.pointerId;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      isHoldingRef.current = false;
      activePointerIdRef.current = null;
      setError("Microphone permission denied. Allow microphone access to send voice messages.");
      return;
    }

    // User released before microphone permission dialog resolved.
    if (!isHoldingRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      showTempVoiceHint("Hold mic to record a voice message");
      return;
    }

    const mimeCandidates = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4",
      "audio/ogg;codecs=opus",
      "audio/ogg",
    ];
    const pickedMime = mimeCandidates.find((m) => {
      try { return MediaRecorder.isTypeSupported(m); } catch { return false; }
    }) || "";

    let recorder: MediaRecorder;
    try {
      recorder = pickedMime ? new MediaRecorder(stream, { mimeType: pickedMime }) : new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      isHoldingRef.current = false;
      activePointerIdRef.current = null;
      setError("Could not start audio recorder on this device.");
      return;
    }

    mediaStreamRef.current = stream;
    mediaRecorderRef.current = recorder;
    audioChunksRef.current = [];
    recordStartTimeRef.current = Date.now();
    setRecordSeconds(0);
    setRecordCancelling(false);
    setIsRecording(true);

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
    };

    recorder.onstop = () => {
      const elapsed = Date.now() - recordStartTimeRef.current;
      const cancelled = recordCancelledRef.current;
      const chunks = audioChunksRef.current;
      const finalMime = recorder.mimeType || pickedMime || "audio/webm";
      audioChunksRef.current = [];
      mediaRecorderRef.current = null;
      stopStreamTracks();
      setIsRecording(false);
      setRecordCancelling(false);
      setRecordSeconds(0);

      if (cancelled) {
        showTempVoiceHint("Recording cancelled");
        return;
      }
      if (elapsed < 450) {
        showTempVoiceHint("Hold mic to record a voice message");
        return;
      }
      const blob = new Blob(chunks, { type: finalMime });
      if (blob.size > 0) {
        void uploadVoiceBlob(blob, finalMime);
      }
    };

    recorder.start(100);
    recordTimerRef.current = window.setInterval(() => {
      setRecordSeconds(Math.floor((Date.now() - recordStartTimeRef.current) / 1000));
    }, 250);
  }

  function onMicPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (!isHoldingRef.current || activePointerIdRef.current !== e.pointerId) return;
    const dx = e.clientX - recordStartXRef.current;
    const cancelling = dx < -75;
    recordCancelledRef.current = cancelling;
    setRecordCancelling(cancelling);
  }

  function onMicPointerEnd(e: React.PointerEvent<HTMLButtonElement>) {
    if (activePointerIdRef.current !== e.pointerId && !isHoldingRef.current) return;
    isHoldingRef.current = false;
    activePointerIdRef.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      try { rec.stop(); } catch {}
    }
  }

  function startEdit(msg: ChatMessage) {
    clearPendingFile();
    setReplyingTo(null);
    setShowAttachMenu(false);
    setEditingMsg(msg);
    setDraft(msg.body || "");
  }

  function startReply(msg: ChatMessage) {
    setEditingMsg(null);
    setReplyingTo(msg);
  }

  async function toggleMute(convId: string) {
    setError("");
    try {
      const updated = await apiRequest<ConversationItem>(`/conversations/${convId}/mute/`, {
        method: "POST",
      });
      setConvs((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update mute setting.");
    }
  }

  function openBroadcast() {
    const bc = convs.find((c) => c.is_broadcast);
    if (!bc) return;
    setShowNewChat(false);
    setActiveId(bc.id);
    setMobileShowThread(true);
  }

  function toggleSelection(id: string, list: string[], setter: (v: string[]) => void) {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  const broadcastConv = convs.find((c) => c.is_broadcast) || null;
  const activeConv = convs.find((c) => c.id === activeId) || null;
  const isBroadcast = Boolean(activeConv?.is_broadcast);
  const isGroup = Boolean(activeConv?.is_group && !isBroadcast);
  const activePeer = !isGroup && !isBroadcast ? activeConv?.members.find((m) => m.user_id !== user?.id) || null : null;
  const activeMyMember = activeConv?.members.find((m) => m.user_id === user?.id) || null;
  const isMuted = Boolean(activeMyMember?.is_muted);
  const canSendInActive = true;
  const isGroupAdmin = Boolean(isGroup && (activeMyMember?.is_admin || activeConv?.created_by === user?.id));
  const peerLastReadMs = activePeer?.last_read_at ? new Date(activePeer.last_read_at).getTime() : 0;

  async function toggleReaction(msgId: string, emoji: string) {
    if (!activeId) return;
    setReactPickerMsgId(null);
    try {
      const updated = await apiRequest<ChatMessage>(
        `/conversations/${activeId}/messages/${msgId}/react/`,
        { method: "POST", body: JSON.stringify({ emoji }) }
      );
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add reaction.");
    }
  }

  async function togglePinMessage(msgId: string | null) {
    if (!activeId) return;
    try {
      const updated = await apiRequest<ConversationItem>(
        `/conversations/${activeId}/pin/`,
        { method: "POST", body: JSON.stringify({ message_id: msgId }) }
      );
      setConvs((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      flashToast(updated.pinned_message ? "Message pinned" : "Unpinned");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not pin message.");
    }
  }

  async function copyMessageText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      flashToast("Copied!");
    } catch {}
  }

  async function forwardMessageTo(targetConvId: string) {
    if (!forwardingMsg) return;
    const msg = forwardingMsg;
    setForwardingMsg(null);
    try {
      const firstAtt = msg.attachments?.[0];
      const payload: Record<string, string> = {};
      if (msg.body) payload.body = msg.body;
      if (firstAtt?.url) {
        payload.file_url = firstAtt.url;
        payload.kind = firstAtt.kind;
      }
      if (!payload.body && !payload.file_url) return;
      await apiRequest(`/conversations/${targetConvId}/messages/`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      flashToast("Message forwarded!");
      loadConvs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not forward message.");
    }
  }

  function emitTyping() {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current < 1800) return;
    lastTypingSentRef.current = now;
    try { wsRef.current.send(JSON.stringify({ type: "typing" })); } catch {}
  }

  function jumpToMessage(messageId: string) {
    const el = document.getElementById(`msg-${messageId}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  const activeTitle = activeConv
    ? isBroadcast
      ? activeConv.name || "All MNIT Broadcast"
      : isGroup
        ? activeConv.name || "Group Chat"
        : activePeer?.display_name || "Member"
    : "";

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
                {broadcastConv && (
                  <button
                    type="button"
                    className={`btn btn-sm${activeId === broadcastConv.id ? " btn-primary" : ""}`}
                    onClick={openBroadcast}
                    title="Open All MNIT Broadcast channel"
                    style={{ padding: "5px 8px" }}
                  >
                    <Megaphone size={13} /> All
                  </button>
                )}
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

          <div className="chat-list-scroll" style={{ padding: 8 }}>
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
                    <Avatar name={m.display_name} src={m.avatar_url} size={36} round />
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
                const broadcast = Boolean(c.is_broadcast);
                const group = Boolean(c.is_group && !broadcast);
                const peer = !group && !broadcast ? c.members.find((m) => m.user_id !== user?.id) : null;
                const myMember = c.members.find((m) => m.user_id === user?.id);
                const muted = Boolean(myMember?.is_muted);
                const active = activeId === c.id;
                const label = broadcast ? c.name || "All MNIT Broadcast" : group ? c.name || "Group Chat" : peer?.display_name || "Member";
                const preview = c.last_message
                  ? group || broadcast
                    ? `${c.last_message.sender_name}: ${c.last_message.body}`
                    : c.last_message.body
                  : broadcast
                    ? `All registered members (${c.members.length})`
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
                        background: active ? "var(--primary-soft)" : "transparent",
                      }}
                    >
                      {broadcast ? (
                        <div className="avatar" style={{ background: "var(--royal)", color: "#FFFFFF" }}>
                          <Megaphone size={16} />
                        </div>
                      ) : group ? (
                        <div className="avatar" style={{ background: "var(--primary)", color: "var(--primary-ink)" }}>
                          <Users size={17} />
                        </div>
                      ) : (
                        <Avatar name={label} src={peer?.avatar_url} size={38} round style={{ background: "var(--royal)", color: "#FFFFFF" }} />
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="row-between" style={{ flexWrap: "nowrap" }}>
                          <strong style={{ fontSize: 13.5, color: "var(--ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", display: "inline-flex", alignItems: "center", gap: 4 }}>
                            {label}
                            {muted && <BellOff size={12} color="var(--muted)" aria-label="Muted" />}
                          </strong>
                          {c.last_message && (
                            <span className="muted" style={{ fontSize: 10, flexShrink: 0 }}>
                              {new Date(c.last_message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            </span>
                          )}
                        </div>
                        <div className="row-between" style={{ flexWrap: "nowrap", gap: 6 }}>
                          <div className="muted" style={{ fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0, flex: 1 }}>
                            {preview}
                          </div>
                          {!active && (c.unread_count ?? 0) > 0 && (
                            <span className="unread-badge">{(c.unread_count ?? 0) > 99 ? "99+" : c.unread_count}</span>
                          )}
                        </div>
                      </div>
                    </button>
                    {!group && !broadcast && myMember && !myMember.accepted && (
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
          <div className="chat-thread-header" style={{ padding: "12px 14px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, background: "var(--bg-elev)" }}>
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
                  {isBroadcast ? (
                    <div className="avatar" style={{ background: "var(--royal)", color: "#FFFFFF" }}>
                      <Megaphone size={16} />
                    </div>
                  ) : isGroup ? (
                    <div className="avatar" style={{ background: "var(--primary)", color: "var(--primary-ink)" }}>
                      <Users size={17} />
                    </div>
                  ) : (
                    <Avatar name={activeTitle} src={activePeer?.avatar_url} size={38} round style={{ background: "var(--royal)", color: "#FFFFFF" }} />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: 15, display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {activeTitle}
                    </strong>
                    <div className="muted" style={{ fontSize: 11.5 }}>
                      {typingUser
                        ? `${typingUser} is typing...`
                        : isBroadcast
                          ? `All MNIT members (${activeConv.members.length}) · Everyone can post${isMuted ? " · Muted" : ""}`
                          : isGroup
                            ? `${activeConv.members.length} members · ${wsLive ? "Live" : "Group chat"}${isMuted ? " · Muted" : ""}`
                            : activeConv.is_request
                              ? "Pending chat request"
                              : `${wsLive ? "Real-time chat live" : "MNIT Jaipur Chat"}${isMuted ? " · Muted" : ""}`}
                    </div>
                  </div>
                </div>
              ) : (
                <strong className="muted">Select a chat, group, or All broadcast</strong>
              )}
            </div>
            <div className="row" style={{ gap: 4 }}>
              {activeConv && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => { setShowInChatSearch((v) => !v); setInChatQuery(""); }}
                  aria-label="Search in chat"
                  title="Search messages"
                  style={{ padding: "5px 7px" }}
                >
                  <Search size={14} />
                </button>
              )}
              {activeConv && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => toggleMute(activeConv.id)}
                  title={isMuted ? "Unmute notifications" : "Mute notifications"}
                >
                  {isMuted ? <BellOff size={13} /> : <Bell size={13} />}
                  {isMuted ? "Muted" : "Mute"}
                </button>
              )}
              {isGroup && activeConv && (
                <button type="button" className="btn btn-sm" onClick={() => setShowGroupInfo((v) => !v)}>
                  <Users size={13} /> Members
                </button>
              )}
              {!isGroup && !isBroadcast && activeMyMember && !activeMyMember.accepted && activeConv && (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => acceptRequest(activeConv.id)}>
                  Accept
                </button>
              )}
            </div>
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

          {showInChatSearch && activeConv && (
            <div className="row" style={{ padding: "7px 14px", borderBottom: "1px solid var(--border)", background: "var(--bg-soft)", gap: 8 }}>
              <Search size={14} color="var(--muted)" />
              <input
                className="input"
                autoFocus
                style={{ padding: "6px 10px", fontSize: 12.5 }}
                placeholder="Search messages in this chat..."
                value={inChatQuery}
                onChange={(e) => setInChatQuery(e.target.value)}
              />
              <button type="button" className="icon-btn" onClick={() => { setShowInChatSearch(false); setInChatQuery(""); }} aria-label="Close search">
                <X size={13} />
              </button>
            </div>
          )}

          {activeConv?.pinned_message && (
            <div className="chat-pinned-bar">
              <button
                type="button"
                onClick={() => jumpToMessage(activeConv.pinned_message!.id)}
                style={{ border: 0, background: "transparent", color: "var(--ink)", textAlign: "left", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, minWidth: 0, flex: 1, padding: 0 }}
              >
                <Pin size={13} color="var(--primary)" style={{ flexShrink: 0 }} />
                <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  <strong>{activeConv.pinned_message.sender_name}: </strong>
                  {activeConv.pinned_message.body}
                </span>
              </button>
              <button type="button" onClick={() => togglePinMessage(null)} style={{ border: 0, background: "transparent", cursor: "pointer", padding: 2, color: "var(--muted)" }} aria-label="Unpin message">
                <X size={13} />
              </button>
            </div>
          )}

          {activeConv && convPolls.length > 0 && (
            <div style={{ borderBottom: "1px solid var(--border)", background: "var(--bg-soft)" }}>
              <button
                type="button"
                onClick={() => setShowPollsDrawer((v) => !v)}
                className="row-between"
                style={{
                  width: "100%", border: 0, background: "transparent", cursor: "pointer",
                  padding: "6px 14px", fontSize: 12, fontWeight: 700, color: "var(--primary)",
                }}
              >
                <span className="row" style={{ gap: 6 }}>
                  <BarChart2 size={13} />
                  <span>{convPolls.length} live {convPolls.length === 1 ? "poll" : "polls"}</span>
                </span>
                <span>{showPollsDrawer ? "Hide" : "Show"}</span>
              </button>
              {showPollsDrawer && (
                <div style={{ padding: "0 12px 10px", display: "flex", flexDirection: "column", gap: 8, maxHeight: 240, overflowY: "auto" }}>
                  {convPolls.map((poll) => (
                    <PollCard
                      key={poll.id}
                      poll={poll}
                      compact
                      currentUserId={user?.id}
                      onVoteUpdated={(updated) =>
                        setConvPolls((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
                      }
                      onDeleted={(pid) => setConvPolls((prev) => prev.filter((p) => p.id !== pid))}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {chatToast && (
            <div className="pill verified" style={{ position: "absolute", top: 62, left: "50%", transform: "translateX(-50%)", zIndex: 25 }}>
              {chatToast}
            </div>
          )}

          {error && mobileShowThread && (
            <div style={{ padding: "6px 14px", background: "var(--warning-soft)", color: "var(--warning-ink)", fontSize: 12, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span>{error}</span>
              <button type="button" onClick={() => setError("")} style={{ border: 0, background: "transparent", color: "inherit", cursor: "pointer", padding: 0 }} aria-label="Dismiss error">
                <X size={13} />
              </button>
            </div>
          )}

          <div
            ref={msgScrollRef}
            className="chat-messages-scroll"
            onScroll={(e) => {
              const el = e.currentTarget;
              setShowScrollBottom(el.scrollHeight - el.scrollTop - el.clientHeight > 220);
            }}
            style={{
              padding: 16,
              display: "flex",
              flexDirection: "column",
              gap: 10,
              backgroundImage: "linear-gradient(var(--chat-bg-overlay-1), var(--chat-bg-overlay-2)), url('/assets/01-mobile-app/09-messages-annapurna-courtyard-390x844.svg')",
              backgroundSize: "cover",
              backgroundPosition: "center",
            }}
          >
            {!activeId ? (
              <div className="muted" style={{ margin: "auto", textAlign: "center", maxWidth: 320 }}>
                <strong style={{ display: "block", marginBottom: 6, color: "var(--ink)", fontSize: 16 }}>Welcome to LinkUp MNIT Chats</strong>
                Talk 1-to-1 or create a group with MNIT students and alumni.
              </div>
            ) : messages.length === 0 ? (
              <div className="muted" style={{ margin: "auto" }}>No messages yet. Say hello!</div>
            ) : (
              messages.map((m, idx) => {
                const mine = m.sender_id === user?.id;
                const deleted = Boolean(m.is_deleted);
                const atts = (m.attachments || []).filter((a) => Boolean(a.url));
                const prevDate = idx > 0 ? formatDateLabel(messages[idx - 1].created_at) : "";
                const curDate = formatDateLabel(m.created_at);
                const showDateSep = curDate !== prevDate;
                const q = inChatQuery.trim().toLowerCase();
                const matchesSearch = Boolean(q && !deleted && (m.body || "").toLowerCase().includes(q));
                const msgTimeMs = new Date(m.created_at).getTime();
                const isSeen = Boolean(!isGroup && !isBroadcast && mine && !m.id.startsWith("temp-") && peerLastReadMs >= msgTimeMs);
                const reactions = m.reactions || [];
                return (
                  <div
                    key={m.id}
                    id={`msg-${m.id}`}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: mine ? "flex-end" : "flex-start",
                    }}
                  >
                    {showDateSep && <div className="chat-date-sep" style={{ alignSelf: "center" }}>{curDate}</div>}
                    <div
                      className={`chat-bubble${matchesSearch ? " chat-msg-match" : ""}`}
                      style={{
                        borderRadius: mine ? "14px 14px 4px 14px" : "14px 14px 14px 4px",
                        background: mine ? "var(--primary)" : "var(--bg-elev)",
                        color: mine ? "var(--primary-ink)" : "var(--ink)",
                        border: mine ? "none" : "1px solid var(--border)",
                        opacity: deleted ? 0.78 : (q && !matchesSearch ? 0.42 : 1),
                        maxWidth: "82%",
                      }}
                    >
                      {(isGroup || isBroadcast) && !mine && (
                        <div className="row" style={{ gap: 6, marginBottom: 4 }}>
                          <Avatar name={m.sender_name} src={m.sender_avatar_url} size={18} round />
                          <span style={{ fontSize: 11, fontWeight: 700, color: "var(--primary)" }}>
                            {m.sender_name}
                          </span>
                        </div>
                      )}

                      {!deleted && m.reply_preview && (
                        <div className={`chat-reply-quote${mine ? "" : " incoming"}`}>
                          <div style={{ fontWeight: 700 }}>{m.reply_preview.sender_name}</div>
                          <div style={{ opacity: 0.85, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 220 }}>
                            {m.reply_preview.body}
                          </div>
                        </div>
                      )}

                      {deleted ? (
                        <div style={{ fontStyle: "italic", fontSize: 13 }}>This message was deleted</div>
                      ) : (
                        <>
                          {atts.map((a) => (
                            <div key={a.id} style={{ marginBottom: m.body ? 6 : 2 }}>
                              {a.kind === "image" ? (
                                <button
                                  type="button"
                                  onClick={() => setLightboxUrl(optimizeImageUrl(a.url, 1600))}
                                  style={{ border: 0, background: "transparent", padding: 0, cursor: "pointer", display: "block" }}
                                  aria-label="Open photo"
                                >
                                  <img
                                    src={optimizeImageUrl(a.url, 800)}
                                    alt={a.file_name || a.kind}
                                    loading="lazy"
                                    style={{ maxWidth: 240, maxHeight: 280, borderRadius: 10, display: "block", objectFit: "cover" }}
                                  />
                                </button>
                              ) : a.kind === "video" ? (
                                <video
                                  src={optimizeVideoUrl(a.url)}
                                  controls
                                  playsInline
                                  preload="metadata"
                                  style={{ maxWidth: 260, maxHeight: 280, borderRadius: 10, display: "block", background: "#000" }}
                                />
                              ) : a.kind === "audio" ? (
                                <VoiceMessagePlayer url={a.url} mine={mine} />
                              ) : (
                                <a
                                  href={a.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  download={a.file_name}
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 8,
                                    padding: "8px 10px",
                                    borderRadius: 10,
                                    background: mine ? "rgba(0,0,0,0.14)" : "var(--bg-soft)",
                                    color: mine ? "var(--primary-ink)" : "var(--ink)",
                                    textDecoration: "none",
                                  }}
                                >
                                  <FileText size={18} />
                                  <div style={{ minWidth: 0, flex: 1 }}>
                                    <div style={{ fontSize: 12.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 160 }}>
                                      {a.file_name || "Attachment"}
                                    </div>
                                    {a.size_bytes > 0 && (
                                      <div style={{ fontSize: 10.5, opacity: 0.78 }}>{formatBytes(a.size_bytes)}</div>
                                    )}
                                  </div>
                                  <Download size={15} />
                                </a>
                              )}
                            </div>
                          ))}
                          {m.body && <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{m.body}</div>}
                        </>
                      )}

                      <div style={{ fontSize: 10, opacity: 0.78, marginTop: 3, display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 4 }}>
                        {m.id.startsWith("temp-") ? (
                          <span>Sending...</span>
                        ) : (
                          <>
                            <span>
                              {m.edited_at && !deleted ? "edited · " : ""}
                              {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            </span>
                            {mine && !deleted && (
                              isSeen ? (
                                <CheckCheck size={12} color="#60A5FA" aria-label="Seen" />
                              ) : (
                                <Check size={12} aria-label="Sent" />
                              )
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {!deleted && reactions.length > 0 && (
                      <div className="chat-reactions-row">
                        {reactions.map((r) => (
                          <button
                            key={r.emoji}
                            type="button"
                            className={`chat-reaction-pill${r.mine ? " mine" : ""}`}
                            onClick={() => toggleReaction(m.id, r.emoji)}
                            title="Toggle reaction"
                          >
                            <span>{r.emoji}</span>
                            <span>{r.count}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {!deleted && reactPickerMsgId === m.id && (
                      <div className="chat-react-picker">
                        {REACTION_EMOJIS.map((em) => (
                          <button key={em} type="button" className="chat-emoji-btn" onClick={() => toggleReaction(m.id, em)}>
                            {em}
                          </button>
                        ))}
                      </div>
                    )}

                    {!deleted && !m.id.startsWith("temp-") && (
                      <div className="chat-msg-actions" style={{ flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="chat-msg-action-btn"
                          onClick={() => setReactPickerMsgId((id) => (id === m.id ? null : m.id))}
                          title="React"
                        >
                          <Smile size={11} />
                        </button>
                        {canSendInActive && (
                          <button type="button" className="chat-msg-action-btn" onClick={() => startReply(m)} title="Reply">
                            <CornerUpLeft size={11} /> Reply
                          </button>
                        )}
                        {m.body && (
                          <button type="button" className="chat-msg-action-btn" onClick={() => copyMessageText(m.body)} title="Copy">
                            <Copy size={11} />
                          </button>
                        )}
                        <button type="button" className="chat-msg-action-btn" onClick={() => setForwardingMsg(m)} title="Forward">
                          <Forward size={11} />
                        </button>
                        <button type="button" className="chat-msg-action-btn" onClick={() => togglePinMessage(m.id)} title="Pin">
                          <Pin size={11} />
                        </button>
                        {mine && (
                          <>
                            <button type="button" className="chat-msg-action-btn" onClick={() => startEdit(m)} title="Edit">
                              <Pencil size={11} /> Edit
                            </button>
                            <button type="button" className="chat-msg-action-btn" onClick={() => deleteMessage(m.id)} title="Delete">
                              <Trash2 size={11} /> Delete
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          {showScrollBottom && activeId && (
            <button
              type="button"
              className="chat-scroll-fab"
              onClick={() => endRef.current?.scrollIntoView({ behavior: "smooth" })}
              aria-label="Scroll to latest message"
            >
              <ArrowDown size={17} />
            </button>
          )}

          {/* Reply / Edit / Pending Attachment bars */}
          {replyingTo && (
            <div className="row-between" style={{ padding: "6px 14px", background: "var(--bg-soft)", borderTop: "1px solid var(--border)", fontSize: 12 }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <strong>Replying to {replyingTo.sender_name}: </strong>
                <span className="muted">
                  {replyingTo.body || (
                    replyingTo.attachments?.[0]?.kind === "audio"
                      ? "Voice message"
                      : replyingTo.attachments?.[0]?.kind
                        ? replyingTo.attachments[0].kind.toUpperCase()
                        : "Message"
                  )}
                </span>
              </div>
              <button type="button" className="icon-btn" onClick={() => setReplyingTo(null)} aria-label="Cancel reply">
                <X size={13} />
              </button>
            </div>
          )}

          {editingMsg && (
            <div className="row-between" style={{ padding: "6px 14px", background: "var(--primary-soft)", borderTop: "1px solid var(--border)", fontSize: 12 }}>
              <strong>Editing message</strong>
              <button type="button" className="icon-btn" onClick={() => { setEditingMsg(null); setDraft(""); }} aria-label="Cancel edit">
                <X size={13} />
              </button>
            </div>
          )}

          {pendingFile && (
            <div className="row-between" style={{ padding: "8px 14px", background: "var(--bg-soft)", borderTop: "1px solid var(--border)", gap: 10 }}>
              <div className="row" style={{ gap: 8, minWidth: 0, flex: 1 }}>
                {pendingFilePreview && pendingFile.type.startsWith("image/") ? (
                  <img src={pendingFilePreview} alt="Preview" style={{ width: 42, height: 42, borderRadius: 8, objectFit: "cover" }} />
                ) : pendingFilePreview && pendingFile.type.startsWith("video/") ? (
                  <video src={pendingFilePreview} style={{ width: 42, height: 42, borderRadius: 8, objectFit: "cover" }} muted />
                ) : (
                  <FileText size={22} color="var(--primary)" />
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 200 }}>
                    {pendingFile.name}
                  </div>
                  <div className="muted" style={{ fontSize: 11 }}>{formatBytes(pendingFile.size)}</div>
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={clearPendingFile} aria-label="Remove file">
                <X size={14} />
              </button>
            </div>
          )}

          {/* Hidden file pickers */}
          <input
            ref={photoInputRef}
            type="file"
            hidden
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            onChange={(e) => onFileSelected(e.target.files?.[0] || null)}
          />
          <input
            ref={videoInputRef}
            type="file"
            hidden
            accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
            onChange={(e) => onFileSelected(e.target.files?.[0] || null)}
          />
          <input
            ref={fileInputRef}
            type="file"
            hidden
            accept=".pdf,.doc,.docx,.txt,.zip,.ppt,.pptx,.xls,.xlsx,.csv"
            onChange={(e) => onFileSelected(e.target.files?.[0] || null)}
          />

          {voiceHint && (
            <div style={{ padding: "5px 14px", background: "var(--bg-soft)", borderTop: "1px solid var(--border)", fontSize: 12, textAlign: "center" }} className="muted">
              {voiceHint}
            </div>
          )}

          {!canSendInActive ? (
            <div className="chat-composer-bar" style={{ padding: "12px 14px", borderTop: "1px solid var(--border)", background: "var(--bg-elev)", textAlign: "center", fontSize: 12.5 }}>
              <span className="muted">
                Broadcast channel — only admins can send messages &amp; media here. Tap <strong>{isMuted ? "Muted" : "Mute"}</strong> above to control notifications.
              </span>
            </div>
          ) : (
            <form onSubmit={sendMsg} className="row chat-composer-bar" style={{ padding: "10px 14px", borderTop: "1px solid var(--border)", background: "var(--bg-elev)", gap: 8 }}>
              {isRecording ? (
                <div className={`voice-recording-bar${recordCancelling ? " cancelling" : ""}`}>
                  <span className="voice-rec-dot" />
                  <strong style={{ fontVariantNumeric: "tabular-nums", fontSize: 13.5 }}>
                    {formatDuration(recordSeconds)}
                  </strong>
                  <span style={{ fontSize: 12.5, marginLeft: "auto", opacity: 0.9 }}>
                    {recordCancelling ? "Release to cancel" : "◀ Slide left to cancel"}
                  </span>
                </div>
              ) : (
                <>
                  <div style={{ position: "relative" }}>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={!activeId || Boolean(editingMsg) || uploadingVoice}
                      onClick={() => setShowAttachMenu((v) => !v)}
                      aria-label="Attach photo, video, or file"
                      title="Attach photo, video, or file"
                    >
                      <Paperclip size={17} />
                    </button>
                    {showAttachMenu && (
                      <div className="chat-attach-menu">
                        <button type="button" className="chat-attach-item" onClick={() => photoInputRef.current?.click()}>
                          <ImagePlus size={16} color="var(--primary)" /> Photo
                        </button>
                        <button type="button" className="chat-attach-item" onClick={() => videoInputRef.current?.click()}>
                          <Film size={16} color="#2563EB" /> Video
                        </button>
                        <button type="button" className="chat-attach-item" onClick={() => fileInputRef.current?.click()}>
                          <FileText size={16} color="#059669" /> File
                        </button>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={!activeId || uploadingVoice}
                    onClick={() => setShowCreatePoll(true)}
                    aria-label="Create poll"
                    title="Create live poll"
                  >
                    <BarChart2 size={17} />
                  </button>
                  <div style={{ position: "relative" }}>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={!activeId || uploadingVoice}
                      onClick={() => { setShowEmojiPicker((v) => !v); setShowAttachMenu(false); }}
                      aria-label="Emoji picker"
                      title="Add emoji"
                    >
                      <Smile size={17} />
                    </button>
                    {showEmojiPicker && (
                      <div className="chat-emoji-picker">
                        {COMPOSER_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            className="chat-emoji-btn"
                            onClick={() => { setDraft((d) => d + em); setShowEmojiPicker(false); }}
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <input
                    className="input"
                    disabled={!activeId || uploadingVoice}
                    placeholder={
                      !activeId
                        ? "Choose a chat, group, or All broadcast..."
                        : uploadingVoice
                          ? "Sending voice message..."
                          : editingMsg
                            ? "Edit your message..."
                            : pendingFile
                              ? "Add a caption (optional)..."
                              : isBroadcast
                                ? "Send message or media to ALL registered users..."
                                : isGroup
                                  ? `Message ${activeTitle}...`
                                  : "Type a message..."
                    }
                    value={draft}
                    onChange={(e) => { setDraft(e.target.value); emitTyping(); }}
                  />
                </>
              )}

              {activeId && !editingMsg && !draft.trim() && !pendingFile ? (
                <button
                  type="button"
                  disabled={uploadingVoice}
                  className={`btn btn-primary voice-mic-btn${isRecording ? " recording" : ""}${recordCancelling ? " cancelling" : ""}`}
                  aria-label="Hold to record voice message"
                  title="Hold to record voice message"
                  onPointerDown={onMicPointerDown}
                  onPointerMove={onMicPointerMove}
                  onPointerUp={onMicPointerEnd}
                  onPointerCancel={onMicPointerEnd}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  <Mic size={17} />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!activeId || sending || uploadingVoice || (!draft.trim() && !pendingFile)}
                  className="btn btn-primary"
                  aria-label={editingMsg ? "Save edited message" : "Send message"}
                >
                  {editingMsg ? <Check size={16} /> : <Send size={15} />}
                </button>
              )}
            </form>
          )}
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
                        background: checked ? "var(--primary-soft)" : "transparent",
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

      {showCreatePoll && activeId && (
        <CreatePollModal
          conversationId={activeId}
          onClose={() => setShowCreatePoll(false)}
          onCreated={(poll) => {
            setConvPolls((prev) => (prev.some((p) => p.id === poll.id) ? prev : [poll, ...prev]));
            setShowPollsDrawer(true);
            flashToast("Poll posted!");
          }}
        />
      )}

      {forwardingMsg && (
        <div className="ig-modal-backdrop" onClick={() => setForwardingMsg(null)}>
          <div className="ig-modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 380 }}>
            <div className="ig-modal-header">
              <strong>Forward message to...</strong>
              <button type="button" className="icon-btn" onClick={() => setForwardingMsg(null)} aria-label="Close">
                <X size={15} />
              </button>
            </div>
            <div className="ig-modal-body" style={{ maxHeight: 340, overflowY: "auto" }}>
              {convs.map((c) => {
                const label = c.is_broadcast
                  ? c.name || "All MNIT Broadcast"
                  : c.is_group
                    ? c.name || "Group Chat"
                    : c.members.find((m) => m.user_id !== user?.id)?.display_name || "Member";
                return (
                  <button
                    key={c.id}
                    type="button"
                    className="btn"
                    style={{ width: "100%", justifyContent: "space-between" }}
                    onClick={() => forwardMessageTo(c.id)}
                  >
                    <span>{label}</span>
                    <Forward size={14} />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {lightboxUrl && (
        <div className="lightbox-backdrop" onClick={() => setLightboxUrl("")}>
          <div className="row" style={{ position: "fixed", top: 16, right: 16, gap: 8 }}>
            <a href={lightboxUrl} download className="reels-top-btn" onClick={(e) => e.stopPropagation()} aria-label="Download photo">
              <Download size={18} />
            </a>
            <button type="button" className="reels-top-btn" onClick={() => setLightboxUrl("")} aria-label="Close preview">
              <X size={20} />
            </button>
          </div>
          <img
            src={lightboxUrl}
            alt="Full photo"
            style={{ maxWidth: "96vw", maxHeight: "88vh", borderRadius: 12, objectFit: "contain" }}
            onClick={(e) => e.stopPropagation()}
          />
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
