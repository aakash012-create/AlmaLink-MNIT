"use client";

import { useState } from "react";
import { BarChart2, Check, Plus, Trash2, X } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import type { PollItem } from "@/lib/types";
import { apiRequest } from "@/services/api";

export function PollCard({
  poll,
  currentUserId,
  compact = false,
  onVoteUpdated,
  onDeleted,
}: {
  poll: PollItem;
  currentUserId?: string;
  compact?: boolean;
  onVoteUpdated: (updated: PollItem) => void;
  onDeleted?: (pollId: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  async function vote(optionId: string) {
    if (busy) return;
    // Optimistic count & percentage update
    const prevPoll = poll;
    const prevMy = poll.my_option_id;
    const nextMy = prevMy === optionId ? null : optionId;
    const nextOptions = poll.options.map((opt) => {
      let c = opt.votes_count;
      if (opt.id === prevMy) c = Math.max(0, c - 1);
      if (opt.id === nextMy) c += 1;
      return { ...opt, votes_count: c };
    });
    const nextTotal = nextOptions.reduce((sum, o) => sum + o.votes_count, 0);
    onVoteUpdated({
      ...poll,
      my_option_id: nextMy,
      total_votes: nextTotal,
      options: nextOptions.map((o) => ({
        ...o,
        percentage: nextTotal > 0 ? Math.round((o.votes_count * 100) / nextTotal) : 0,
      })),
    });

    setBusy(true);
    try {
      const serverPoll = await apiRequest<PollItem>(`/polls/${poll.id}/vote/`, {
        method: "POST",
        body: JSON.stringify({ option_id: optionId }),
      });
      onVoteUpdated(serverPoll);
    } catch {
      onVoteUpdated(prevPoll);
    } finally {
      setBusy(false);
    }
  }

  async function removePoll() {
    try {
      await apiRequest(`/polls/${poll.id}/`, { method: "DELETE" });
      onDeleted?.(poll.id);
    } catch {}
  }

  const isMine = Boolean(currentUserId && currentUserId === poll.author_id);

  return (
    <div className={`poll-card${compact ? " compact" : ""}`}>
      <div className="row-between" style={{ gap: 8 }}>
        <div className="row" style={{ gap: 7, minWidth: 0 }}>
          <Avatar name={poll.author_name} src={poll.author_avatar_url} size={compact ? 22 : 28} round />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: compact ? 11.5 : 12.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 4 }}>
              <BarChart2 size={12} color="var(--primary)" />
              <span>{poll.author_name}</span>
            </div>
          </div>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <span className="muted" style={{ fontSize: 11.5 }}>
            {poll.total_votes} {poll.total_votes === 1 ? "vote" : "votes"}
          </span>
          {isMine && onDeleted && (
            <button
              type="button"
              onClick={removePoll}
              aria-label="Delete poll"
              style={{ border: 0, background: "transparent", color: "var(--muted)", cursor: "pointer", padding: 2 }}
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>

      <strong style={{ fontSize: compact ? 13.5 : 15, lineHeight: 1.3 }}>{poll.question}</strong>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {poll.options.map((opt) => {
          const selected = poll.my_option_id === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              className={`poll-option${selected ? " selected" : ""}`}
              onClick={() => vote(opt.id)}
              aria-pressed={selected}
            >
              <div className="poll-option-bar" style={{ width: `${opt.percentage}%` }} />
              <span className="poll-option-content">
                {selected && <Check size={14} color="var(--primary)" />}
                <span>{opt.text}</span>
              </span>
              <span className="poll-option-pct">{opt.percentage}%</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function CreatePollModal({
  conversationId,
  onClose,
  onCreated,
}: {
  conversationId?: string | null;
  onClose: () => void;
  onCreated: (poll: PollItem) => void;
}) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim() || cleaned.length < 2) {
      setError("Enter a question and at least 2 options.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const created = await apiRequest<PollItem>("/polls/", {
        method: "POST",
        body: JSON.stringify({
          question: question.trim(),
          options: cleaned,
          ...(conversationId ? { conversation: conversationId } : {}),
        }),
      });
      onCreated(created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create poll.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="ig-modal-backdrop" onClick={onClose}>
      <form className="ig-modal-card" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="ig-modal-header">
          <strong>{conversationId ? "Create Chat Poll" : "Create Live Campus Poll"}</strong>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={15} />
          </button>
        </div>
        <div className="ig-modal-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <input
            className="input"
            placeholder="Ask MNIT something... (e.g. Meet at OAT at 6 PM?)"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={240}
            autoFocus
          />
          {options.map((opt, idx) => (
            <div key={idx} className="row" style={{ gap: 6 }}>
              <input
                className="input"
                placeholder={`Option ${idx + 1}`}
                value={opt}
                onChange={(e) =>
                  setOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                }
                maxLength={100}
              />
              {options.length > 2 && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label="Remove option"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          ))}
          {options.length < 6 && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ alignSelf: "flex-start" }}
              onClick={() => setOptions((prev) => [...prev, ""])}
            >
              <Plus size={13} /> Add Option
            </button>
          )}
          {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "Publishing..." : "Publish Poll"}
          </button>
        </div>
      </form>
    </div>
  );
}
