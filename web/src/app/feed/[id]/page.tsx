"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft, Bookmark, CheckCircle2, Heart, MessageCircle,
  MessageSquare, Share2, Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Avatar } from "@/components/Avatar";
import { useAuth } from "@/components/AuthContext";
import type { ConversationItem, FeedPost } from "@/lib/types";
import { optimizeImageUrl, optimizeVideoUrl } from "@/lib/mediaUrl";
import { apiRequest, unwrapList } from "@/services/api";

interface PostComment {
  id: string;
  author_id: string;
  author_name: string;
  body: string;
  created_at: string;
}

export default function PostDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [post, setPost] = useState<FeedPost | null>(null);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [draft, setDraft] = useState("");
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
      apiRequest<FeedPost>(`/posts/${id}/`),
      apiRequest<PostComment[] | { results: PostComment[] }>(`/posts/${id}/comments/`).catch(() => []),
    ])
      .then(([p, c]) => {
        if (!alive) return;
        setPost(p);
        setComments(unwrapList(c));
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : "Post not found.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [user, id]);

  async function toggleLike() {
    if (!post) return;
    const prev = post;
    const seq = likeSeqRef.current + 1;
    likeSeqRef.current = seq;
    setPost({ ...post, is_liked: !post.is_liked, likes_count: Math.max(0, post.likes_count + (post.is_liked ? -1 : 1)) });
    try {
      const res = await apiRequest<{ liked: boolean; likes_count: number }>(`/posts/${post.id}/like/`, { method: "POST" });
      if (likeSeqRef.current === seq) {
        setPost((cur) => (cur ? { ...cur, is_liked: res.liked, likes_count: res.likes_count } : cur));
      }
    } catch {
      if (likeSeqRef.current === seq) setPost(prev);
    }
  }

  async function toggleBookmark() {
    if (!post) return;
    const prev = post;
    const seq = bmSeqRef.current + 1;
    bmSeqRef.current = seq;
    setPost({ ...post, is_bookmarked: !post.is_bookmarked });
    try {
      const res = await apiRequest<{ bookmarked: boolean }>(`/posts/${post.id}/bookmark/`, { method: "POST" });
      if (bmSeqRef.current === seq) {
        setPost((cur) => (cur ? { ...cur, is_bookmarked: res.bookmarked } : cur));
      }
    } catch {
      if (bmSeqRef.current === seq) setPost(prev);
    }
  }

  async function share() {
    if (!post) return;
    const shareUrl = `${window.location.origin}/feed/${post.id}`;
    const shareText = `${post.title ? `${post.title} — ` : ""}${post.body || "Check out this post on LinkUp MNIT"}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "LinkUp MNIT Post", text: shareText, url: shareUrl });
        return;
      }
      await navigator.clipboard.writeText(shareUrl);
      setToast("Link copied!");
      setTimeout(() => setToast(""), 2000);
    } catch {}
  }

  async function messageAuthor() {
    if (!post) return;
    try {
      const conv = await apiRequest<ConversationItem>("/conversations/", {
        method: "POST",
        body: JSON.stringify({ recipient_id: post.author_id }),
      });
      router.push(`/messages?chat=${conv.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open chat.");
    }
  }

  async function submitComment(e: React.FormEvent) {
    e.preventDefault();
    if (!post || !draft.trim()) return;
    try {
      const c = await apiRequest<PostComment>(`/posts/${post.id}/comments/`, {
        method: "POST",
        body: JSON.stringify({ body: draft.trim() }),
      });
      setComments((prev) => [...prev, c]);
      setPost((cur) => (cur ? { ...cur, comments_count: cur.comments_count + 1 } : cur));
      setDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post comment.");
    }
  }

  async function deleteComment(commentId: string) {
    if (!post) return;
    try {
      await apiRequest(`/comments/${commentId}/`, { method: "DELETE" });
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      setPost((cur) => (cur ? { ...cur, comments_count: Math.max(0, cur.comments_count - 1) } : cur));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete comment.");
    }
  }

  const isMine = Boolean(post && user?.id === post.author_id);

  return (
    <AppShell>
      <div className="row-between">
        <Link href="/feed" className="btn btn-sm">
          <ArrowLeft size={14} /> Back to Feed
        </Link>
        {toast && <span className="pill verified">{toast}</span>}
      </div>

      {loading ? (
        <div className="card muted">Loading post...</div>
      ) : error || !post ? (
        <div className="card muted" style={{ textAlign: "center", padding: 36 }}>
          {error || "Post not found."}
        </div>
      ) : (
        <article className="ig-post-card">
          <div className="ig-post-header">
            <div className="row" style={{ minWidth: 0 }}>
              <Avatar name={post.author_name} src={post.author_avatar_url} size={40} round />
              <div style={{ minWidth: 0 }}>
                <div className="row" style={{ gap: 5 }}>
                  <strong style={{ fontSize: 14.5 }}>{post.author_name}</strong>
                  {post.author_verification.startsWith("verified") && (
                    <CheckCircle2 size={14} color="#16A34A" aria-label="Verified" />
                  )}
                </div>
                <div className="muted" style={{ fontSize: 12 }}>
                  {post.author_department || "MNIT Jaipur"} · {new Date(post.created_at).toLocaleString()}
                </div>
              </div>
            </div>
            <span className="pill tag">{post.post_type}</span>
          </div>

          {(post.media || []).filter((m) => Boolean(m.playback_url)).map((m) => (
            <div key={m.id} className="ig-media-wrap">
              {m.media_type === "video" ? (
                <video src={optimizeVideoUrl(m.playback_url)} controls playsInline className="ig-media-item" />
              ) : (
                <img src={optimizeImageUrl(m.playback_url, 1200)} alt={post.title || post.body || "Post"} className="ig-media-item" />
              )}
            </div>
          ))}

          <div className="ig-post-actions">
            <div className="row" style={{ gap: 6 }}>
              <button type="button" className="ig-icon-action" onClick={toggleLike} aria-label="Like">
                <Heart size={22} fill={post.is_liked ? "#EF4444" : "none"} color={post.is_liked ? "#EF4444" : "currentColor"} />
              </button>
              <span className="ig-icon-action" aria-label="Comments count">
                <MessageCircle size={22} />
                <span>{post.comments_count}</span>
              </span>
              <button type="button" className="ig-icon-action" onClick={share} aria-label="Share post">
                <Share2 size={19} />
              </button>
              {!isMine && (
                <button type="button" className="ig-icon-action" onClick={messageAuthor} aria-label="Message author">
                  <MessageSquare size={20} />
                  <span>Message</span>
                </button>
              )}
            </div>
            <button type="button" className="ig-icon-action" onClick={toggleBookmark} aria-label="Save post">
              <Bookmark size={21} fill={post.is_bookmarked ? "currentColor" : "none"} />
            </button>
          </div>

          <div className="ig-post-content">
            <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 6 }}>
              {post.likes_count} {post.likes_count === 1 ? "like" : "likes"}
            </div>
            {post.title && <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>{post.title}</h2>}
            {post.body && <p style={{ margin: "0 0 8px", fontSize: 14.5, whiteSpace: "pre-wrap", lineHeight: 1.48 }}>{post.body}</p>}
            {(post.tags || []).length > 0 && (
              <div className="row" style={{ flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                {post.tags.map((t) => (
                  <span key={t} className="pill tag" style={{ fontSize: 11.5 }}>#{t}</span>
                ))}
              </div>
            )}

            <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
              <strong style={{ display: "block", fontSize: 13, marginBottom: 8 }}>Comments ({comments.length})</strong>
              {comments.length === 0 ? (
                <div className="muted" style={{ fontSize: 13, marginBottom: 8 }}>No comments yet.</div>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="row-between" style={{ marginBottom: 8, fontSize: 13.5, alignItems: "flex-start" }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong>{c.author_name}: </strong><span>{c.body}</span>
                    </div>
                    {(c.author_id === user?.id || isMine) && (
                      <button
                        type="button"
                        onClick={() => deleteComment(c.id)}
                        aria-label="Delete comment"
                        style={{ border: 0, background: "transparent", color: "var(--muted)", cursor: "pointer", padding: 3 }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                ))
              )}
              <form onSubmit={submitComment} className="row" style={{ marginTop: 10 }}>
                <input
                  className="input"
                  placeholder="Add a comment..."
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <button type="submit" className="btn btn-primary btn-sm">Post</button>
              </form>
            </div>
          </div>
        </article>
      )}
    </AppShell>
  );
}
