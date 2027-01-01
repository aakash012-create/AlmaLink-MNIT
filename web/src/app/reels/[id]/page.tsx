"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft, Bookmark, Heart, MapPin, MessageCircle, MessageSquare,
  Share2, Trash2, Volume2, VolumeX, X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Avatar } from "@/components/Avatar";
import { useAuth } from "@/components/AuthContext";
import type { ConversationItem, ReelCommentItem, ReelItem } from "@/lib/types";
import { optimizeVideoUrl } from "@/lib/mediaUrl";
import { apiRequest } from "@/services/api";

export default function ReelDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [reel, setReel] = useState<ReelItem | null>(null);
  const [comments, setComments] = useState<ReelCommentItem[]>([]);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [muted, setMuted] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const likeSeqRef = useRef(0);
  const bmSeqRef = useRef(0);

  useEffect(() => {
    if (!user || !id) return;
    let alive = true;
    setLoading(true);
    setError("");
    Promise.all([
      apiRequest<ReelItem>(`/reels/${id}/`),
      apiRequest<ReelCommentItem[]>(`/reels/${id}/comments/`).catch(() => []),
    ])
      .then(([r, c]) => {
        if (!alive) return;
        setReel(r);
        setComments(Array.isArray(c) ? c : []);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : "Reel not found.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [user, id]);

  async function toggleLike() {
    if (!reel) return;
    const prev = reel;
    const seq = likeSeqRef.current + 1;
    likeSeqRef.current = seq;
    setReel({ ...reel, is_liked: !reel.is_liked, likes_count: Math.max(0, reel.likes_count + (reel.is_liked ? -1 : 1)) });
    try {
      const res = await apiRequest<{ liked: boolean; likes_count: number }>(`/reels/${reel.id}/like/`, { method: "POST" });
      if (likeSeqRef.current === seq) {
        setReel((cur) => (cur ? { ...cur, is_liked: res.liked, likes_count: res.likes_count } : cur));
      }
    } catch {
      if (likeSeqRef.current === seq) setReel(prev);
    }
  }

  async function toggleBookmark() {
    if (!reel) return;
    const prev = reel;
    const seq = bmSeqRef.current + 1;
    bmSeqRef.current = seq;
    setReel({ ...reel, is_bookmarked: !reel.is_bookmarked });
    try {
      const res = await apiRequest<{ bookmarked: boolean }>(`/reels/${reel.id}/bookmark/`, { method: "POST" });
      if (bmSeqRef.current === seq) {
        setReel((cur) => (cur ? { ...cur, is_bookmarked: res.bookmarked } : cur));
      }
    } catch {
      if (bmSeqRef.current === seq) setReel(prev);
    }
  }

  async function share() {
    if (!reel) return;
    const shareUrl = `${window.location.origin}/reels/${reel.id}`;
    const shareText = reel.caption || `Watch ${reel.author_name}'s reel on LinkUp MNIT`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "LinkUp MNIT Reel", text: shareText, url: shareUrl });
        return;
      }
      await navigator.clipboard.writeText(shareUrl);
      setToast("Reel link copied!");
      setTimeout(() => setToast(""), 2000);
    } catch {}
  }

  async function chatAuthor() {
    if (!reel) return;
    try {
      const conv = await apiRequest<ConversationItem>("/conversations/", {
        method: "POST",
        body: JSON.stringify({ recipient_id: reel.author_id }),
      });
      router.push(`/messages?chat=${conv.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open chat.");
    }
  }

  async function postComment(e: React.FormEvent) {
    e.preventDefault();
    if (!reel || !draft.trim()) return;
    try {
      const c = await apiRequest<ReelCommentItem>(`/reels/${reel.id}/comments/`, {
        method: "POST",
        body: JSON.stringify({ body: draft.trim() }),
      });
      setComments((prev) => [...prev, c]);
      setReel((cur) => (cur ? { ...cur, comments_count: (cur.comments_count ?? 0) + 1 } : cur));
      setDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post comment.");
    }
  }

  async function deleteComment(commentId: string) {
    if (!reel) return;
    try {
      await apiRequest(`/reels/comments/${commentId}/`, { method: "DELETE" });
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      setReel((cur) => (cur ? { ...cur, comments_count: Math.max(0, (cur.comments_count ?? 0) - 1) } : cur));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete comment.");
    }
  }

  const isMine = Boolean(reel && user?.id === reel.author_id);

  return (
    <AppShell>
      <div className="row-between">
        <Link href="/reels" className="btn btn-sm">
          <ArrowLeft size={14} /> All Reels
        </Link>
        {toast && <span className="pill verified">{toast}</span>}
      </div>

      {loading ? (
        <div className="card muted">Loading reel...</div>
      ) : error || !reel ? (
        <div className="card muted" style={{ textAlign: "center", padding: 36 }}>
          {error || "Reel not found."}
        </div>
      ) : (
        <div className="reels-stage" style={{ height: "min(78vh, 680px)", position: "relative", borderRadius: 18, overflow: "hidden", margin: "0 auto", width: "100%", maxWidth: 420 }}>
          <div className="reel-slide" style={{ height: "100%" }}>
            <video
              src={optimizeVideoUrl(reel.playback_url)}
              playsInline
              loop
              autoPlay
              muted={muted}
              onClick={(e) => {
                const v = e.currentTarget;
                if (v.paused) v.play().catch(() => {});
                else v.pause();
              }}
              className="reel-video"
            />
            <div className="reel-actions">
              <button type="button" className="reel-action-btn" onClick={toggleLike} aria-label="Like">
                <Heart size={28} fill={reel.is_liked ? "#EF4444" : "none"} color={reel.is_liked ? "#EF4444" : "#fff"} />
                <span>{reel.likes_count}</span>
              </button>
              <button type="button" className="reel-action-btn" onClick={() => setCommentsOpen(true)} aria-label="Comments">
                <MessageCircle size={27} color="#fff" />
                <span>{reel.comments_count ?? comments.length}</span>
              </button>
              <button type="button" className="reel-action-btn" onClick={toggleBookmark} aria-label="Save reel">
                <Bookmark size={26} fill={reel.is_bookmarked ? "#fff" : "none"} color="#fff" />
                <span>{reel.is_bookmarked ? "Saved" : "Save"}</span>
              </button>
              <button type="button" className="reel-action-btn" onClick={share} aria-label="Share reel">
                <Share2 size={24} color="#fff" />
              </button>
              {!isMine && (
                <button type="button" className="reel-action-btn" onClick={chatAuthor} aria-label="Message creator">
                  <MessageSquare size={24} color="#fff" />
                </button>
              )}
              <button type="button" className="reel-action-btn" onClick={() => setMuted((m) => !m)} aria-label={muted ? "Unmute" : "Mute"}>
                {muted ? <VolumeX size={24} color="#fff" /> : <Volume2 size={24} color="#fff" />}
              </button>
            </div>
            <div className="reel-overlay-bottom">
              <div className="row" style={{ gap: 9, marginBottom: 6 }}>
                <Avatar name={reel.author_name} src={reel.author_avatar_url} size={34} round style={{ border: "1.5px solid rgba(255,255,255,0.85)" }} />
                <div>
                  <strong style={{ fontSize: 14.5, color: "#fff" }}>{reel.author_name}</strong>
                  <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.85)", display: "flex", alignItems: "center", gap: 4 }}>
                    <span>{reel.author_department || "MNIT Jaipur"}</span>
                    {reel.campus_spot && <><span>·</span><MapPin size={10} /><span>{reel.campus_spot}</span></>}
                  </div>
                </div>
              </div>
              {reel.caption && <p style={{ margin: 0, fontSize: 13.5, color: "#fff" }}>{reel.caption}</p>}
            </div>
          </div>

          {commentsOpen && (
            <div className="reel-comments-sheet">
              <div className="row-between" style={{ padding: "12px 14px", borderBottom: "1px solid var(--border)" }}>
                <strong>Comments ({comments.length})</strong>
                <button type="button" className="icon-btn" onClick={() => setCommentsOpen(false)} aria-label="Close comments">
                  <X size={15} />
                </button>
              </div>
              <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "10px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
                {comments.length === 0 ? (
                  <div className="muted" style={{ margin: "auto" }}>No comments yet.</div>
                ) : (
                  comments.map((c) => (
                    <div key={c.id} className="row-between" style={{ alignItems: "flex-start", gap: 8 }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong style={{ fontSize: 12.5 }}>{c.author_name}</strong>
                        <div style={{ fontSize: 13 }}>{c.body}</div>
                      </div>
                      {(c.author_id === user?.id || isMine) && (
                        <button type="button" onClick={() => deleteComment(c.id)} aria-label="Delete comment" style={{ border: 0, background: "transparent", color: "var(--muted)", cursor: "pointer", padding: 4 }}>
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={postComment} className="row" style={{ padding: "10px 14px", borderTop: "1px solid var(--border)", gap: 8 }}>
                <input className="input" placeholder="Add a comment..." value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={500} />
                <button type="submit" className="btn btn-primary btn-sm" disabled={!draft.trim()}>Post</button>
              </form>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
