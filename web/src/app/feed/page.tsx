"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bookmark, CheckCircle2, Flag, Heart, ImagePlus,
  MessageCircle, MessageSquare, Plus, Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { CreateMediaModal } from "@/components/CreateMediaModal";
import { SponsoredAdCard } from "@/components/SponsoredAdCard";
import type { AdItem, ConversationItem, FeedPost } from "@/lib/types";
import { optimizeImageUrl, optimizeVideoUrl } from "@/lib/mediaUrl";
import { apiRequest, unwrapList } from "@/services/api";

interface PostComment {
  id: string;
  author_id: string;
  author_name: string;
  body: string;
  created_at: string;
}

const FILTER_TYPES = [
  { id: "all", label: "All" },
  { id: "update", label: "Updates" },
  { id: "question", label: "Questions" },
  { id: "story", label: "Stories" },
  { id: "project", label: "Projects" },
  { id: "saved", label: "Saved" },
];

function FeedPostCard({
  post,
  isMine,
  commentsOpen,
  postComments,
  commentDraft,
  onLike,
  onMessageAuthor,
  onBookmark,
  onToggleComments,
  onDraftChange,
  onSubmitComment,
  onDelete,
  onReport,
}: {
  post: FeedPost;
  isMine: boolean;
  commentsOpen: boolean;
  postComments: PostComment[];
  commentDraft: string;
  onLike: () => void;
  onMessageAuthor: () => void;
  onBookmark: () => void;
  onToggleComments: () => void;
  onDraftChange: (v: string) => void;
  onSubmitComment: (e: React.FormEvent) => void;
  onDelete: () => void;
  onReport: () => void;
}) {
  const [heartBurst, setHeartBurst] = useState(false);
  const lastTapRef = useRef(0);
  const mediaList = (post.media || []).filter((m) => Boolean(m.playback_url));

  function handleMediaTap() {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      if (!post.is_liked) onLike();
      setHeartBurst(true);
      setTimeout(() => setHeartBurst(false), 650);
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;
  }

  return (
    <article className="ig-post-card">
      <div className="ig-post-header">
        <div className="row" style={{ minWidth: 0 }}>
          <div className="avatar" style={{ borderRadius: "50%" }}>
            {(post.author_name || "M").split(" ").map((s) => s[0]).join("").slice(0, 2)}
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="row" style={{ gap: 5, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 14 }}>{post.author_name}</strong>
              {post.author_verification.startsWith("verified") && (
                <CheckCircle2 size={14} color="#16A34A" aria-label="Verified" />
              )}
            </div>
            <div className="muted" style={{ fontSize: 11.5 }}>
              {post.author_department || "MNIT Jaipur"} · {new Date(post.created_at).toLocaleDateString()}
            </div>
          </div>
        </div>
        <span className="pill tag">{post.post_type}</span>
      </div>

      {mediaList.map((m) => (
        <div key={m.id} className="ig-media-wrap" onClick={handleMediaTap}>
          {m.media_type === "video" ? (
            <video
              src={optimizeVideoUrl(m.playback_url)}
              controls
              playsInline
              preload="metadata"
              className="ig-media-item"
            />
          ) : (
            <img
              src={optimizeImageUrl(m.playback_url)}
              alt={post.title || post.body || "Campus post"}
              className="ig-media-item"
              loading="lazy"
            />
          )}
          {heartBurst && (
            <div className="reel-heart-burst" aria-hidden="true">
              <Heart size={80} fill="#EF4444" color="#FFFFFF" />
            </div>
          )}
        </div>
      ))}

      <div className="ig-post-actions">
        <div className="row" style={{ gap: 6 }}>
          <button type="button" className="ig-icon-action" onClick={onLike} aria-label="Like">
            <Heart
              size={22}
              fill={post.is_liked ? "#EF4444" : "none"}
              color={post.is_liked ? "#EF4444" : "currentColor"}
            />
          </button>
          <button type="button" className="ig-icon-action" onClick={onToggleComments} aria-label="Comment">
            <MessageCircle size={22} />
            {post.comments_count > 0 && <span>{post.comments_count}</span>}
          </button>
          {!isMine && (
            <button type="button" className="ig-icon-action" onClick={onMessageAuthor} aria-label="Message author">
              <MessageSquare size={20} />
              <span>Message</span>
            </button>
          )}
        </div>
        <div className="row" style={{ gap: 4 }}>
          {isMine && (
            <button type="button" className="ig-icon-action" onClick={onDelete} aria-label="Delete post">
              <Trash2 size={17} />
            </button>
          )}
          <button type="button" className="ig-icon-action" onClick={onReport} aria-label="Report post">
            <Flag size={16} />
          </button>
          <button type="button" className="ig-icon-action" onClick={onBookmark} aria-label="Save post">
            <Bookmark size={21} fill={post.is_bookmarked ? "currentColor" : "none"} />
          </button>
        </div>
      </div>

      <div className="ig-post-content">
        <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 4 }}>
          {post.likes_count} {post.likes_count === 1 ? "like" : "likes"}
        </div>
        {post.title && <h3 style={{ margin: "0 0 4px", fontSize: 15.5 }}>{post.title}</h3>}
        {post.body && (
          <p style={{ margin: "0 0 6px", fontSize: 13.8, whiteSpace: "pre-wrap", lineHeight: 1.42 }}>
            <strong style={{ marginRight: 6 }}>{post.author_name}</strong>
            {post.body}
          </p>
        )}
        {(post.tags || []).length > 0 && (
          <div className="row" style={{ flexWrap: "wrap", gap: 6, marginTop: 4 }}>
            {post.tags.map((t) => (
              <span key={t} className="pill tag" style={{ fontSize: 11.5 }}>#{t}</span>
            ))}
          </div>
        )}

        {commentsOpen && (
          <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
            {postComments.length === 0 ? (
              <div className="muted" style={{ fontSize: 12.5, marginBottom: 6 }}>No comments yet.</div>
            ) : (
              postComments.map((c) => (
                <div key={c.id} style={{ marginBottom: 6, fontSize: 13 }}>
                  <strong>{c.author_name}: </strong><span>{c.body}</span>
                </div>
              ))
            )}
            <form onSubmit={onSubmitComment} className="row" style={{ marginTop: 8 }}>
              <input
                className="input"
                placeholder="Add a comment..."
                value={commentDraft}
                onChange={(e) => onDraftChange(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-sm">Post</button>
            </form>
          </div>
        )}
      </div>
    </article>
  );
}

export default function FeedPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [ads, setAds] = useState<AdItem[]>([]);
  const [filter, setFilter] = useState("all");
  const [showCreate, setShowCreate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [openCommentsId, setOpenCommentsId] = useState<string | null>(null);
  const [comments, setComments] = useState<Record<string, PostComment[]>>({});
  const [commentDraft, setCommentDraft] = useState("");

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(""), 2800);
  }

  const loadPosts = useCallback(async () => {
    if (!user) return;
    const cacheKey = `almalink_feed_${user.id}_${filter}`;
    let hadCache = false;
    try {
      const raw = sessionStorage.getItem(cacheKey);
      if (raw) {
        const cached = JSON.parse(raw) as { posts: FeedPost[]; ads: AdItem[] };
        if (Array.isArray(cached.posts) && cached.posts.length > 0) {
          setPosts(cached.posts);
          setAds(Array.isArray(cached.ads) ? cached.ads : []);
          setLoading(false);
          hadCache = true;
        }
      }
    } catch {}
    if (!hadCache) setLoading(true);
    setError("");
    try {
      const qs = filter === "saved" ? "?bookmarked=true" : filter !== "all" ? `?post_type=${filter}` : "";
      const [data, adList] = await Promise.all([
        apiRequest<FeedPost[] | { results: FeedPost[] }>(`/posts/${qs}`),
        apiRequest<AdItem[]>("/ads/?placement=feed_inline").catch(() => []),
      ]);
      const nextPosts = unwrapList(data);
      const nextAds = Array.isArray(adList) ? adList : [];
      setPosts(nextPosts);
      setAds(nextAds);
      try { sessionStorage.setItem(cacheKey, JSON.stringify({ posts: nextPosts, ads: nextAds })); } catch {}
    } catch (err) {
      if (!hadCache) setError(err instanceof Error ? err.message : "Failed to load feed.");
    } finally {
      setLoading(false);
    }
  }, [user, filter]);

  useEffect(() => { loadPosts(); }, [loadPosts]);

  async function toggleLike(id: string) {
    // Optimistic heart toggle for instant feedback (reverted if request fails)
    const prevPost = posts.find((p) => p.id === id);
    setPosts((prev) =>
      prev.map((p) =>
        p.id === id
          ? { ...p, is_liked: !p.is_liked, likes_count: Math.max(0, p.likes_count + (p.is_liked ? -1 : 1)) }
          : p
      )
    );
    try {
      const res = await apiRequest<{ liked: boolean; likes_count: number }>(`/posts/${id}/like/`, { method: "POST" });
      setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, is_liked: res.liked, likes_count: res.likes_count } : p)));
    } catch (err) {
      if (prevPost) {
        setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, is_liked: prevPost.is_liked, likes_count: prevPost.likes_count } : p)));
      }
      setError(err instanceof Error ? err.message : "Could not update like.");
    }
  }

  async function messageAuthor(authorId: string) {
    try {
      const conv = await apiRequest<ConversationItem>("/conversations/", {
        method: "POST",
        body: JSON.stringify({ recipient_id: authorId }),
      });
      router.push(`/messages?chat=${conv.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open chat.");
    }
  }

  async function toggleBookmark(id: string) {
    try {
      const res = await apiRequest<{ bookmarked: boolean }>(`/posts/${id}/bookmark/`, { method: "POST" });
      setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, is_bookmarked: res.bookmarked } : p)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update bookmark.");
    }
  }

  async function deletePost(id: string) {
    try {
      await apiRequest(`/posts/${id}/`, { method: "DELETE" });
      setPosts((prev) => prev.filter((p) => p.id !== id));
      notify("Post deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete post.");
    }
  }

  async function toggleComments(id: string) {
    if (openCommentsId === id) { setOpenCommentsId(null); return; }
    setOpenCommentsId(id);
    try {
      const data = await apiRequest<PostComment[] | { results: PostComment[] }>(`/posts/${id}/comments/`);
      setComments((prev) => ({ ...prev, [id]: unwrapList(data) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load comments.");
    }
  }

  async function submitComment(postId: string, e: React.FormEvent) {
    e.preventDefault();
    if (!commentDraft.trim()) return;
    try {
      const c = await apiRequest<PostComment>(`/posts/${postId}/comments/`, {
        method: "POST",
        body: JSON.stringify({ body: commentDraft.trim() }),
      });
      setComments((prev) => ({ ...prev, [postId]: [...(prev[postId] || []), c] }));
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, comments_count: p.comments_count + 1 } : p)));
      setCommentDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post comment.");
    }
  }

  async function reportPost(id: string) {
    try {
      await apiRequest("/reports/", {
        method: "POST",
        body: JSON.stringify({ target_type: "post", target_id: id, reason: "Flagged from feed", details: "" }),
      });
      notify("Report submitted to moderation queue.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit report.");
    }
  }

  return (
    <AppShell>
      <div className="hero-banner">
        <img className="bg-art" src="/assets/01-mobile-app/04-core-home-feed-vltc-390x844.svg" alt="MNIT VLTC" />
        <div className="overlay-content">
          <span className="pill">Core Feed · VLTC</span>
          <h2>LinkUp MNIT Campus Feed</h2>
          <p>Share campus photos, updates, and message students & alumni directly.</p>
        </div>
      </div>

      {/* Clean Post & Message Bar */}
      <div className="card" style={{ padding: "12px 14px" }}>
        <div className="row" style={{ gap: 10 }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1, justifyContent: "center" }}
            onClick={() => setShowCreate(true)}
          >
            <ImagePlus size={16} /> Post
          </button>
          <Link
            href="/messages"
            className="btn"
            style={{ flex: 1, justifyContent: "center" }}
          >
            <MessageSquare size={16} /> Message
          </Link>
        </div>
      </div>

      {toast && <div className="pill verified" style={{ alignSelf: "flex-start" }}>{toast}</div>}
      {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}

      <div className="row" style={{ flexWrap: "wrap" }}>
        {FILTER_TYPES.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`btn btn-sm${filter === f.id ? " btn-primary" : ""}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="card muted">Loading posts...</div>
      ) : posts.length === 0 ? (
        <div className="card muted" style={{ textAlign: "center", padding: 36 }}>
          <ImagePlus size={28} style={{ opacity: 0.6, marginBottom: 8 }} />
          <div>No posts yet. Tap <strong>Post</strong> to share the first photo, video, or update!</div>
        </div>
      ) : (
        posts.map((p, idx) => (
          <div key={p.id} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <FeedPostCard
              post={p}
              isMine={user?.id === p.author_id}
              commentsOpen={openCommentsId === p.id}
              postComments={comments[p.id] || []}
              commentDraft={commentDraft}
              onLike={() => toggleLike(p.id)}
              onMessageAuthor={() => messageAuthor(p.author_id)}
              onBookmark={() => toggleBookmark(p.id)}
              onToggleComments={() => toggleComments(p.id)}
              onDraftChange={setCommentDraft}
              onSubmitComment={(e) => submitComment(p.id, e)}
              onDelete={() => deletePost(p.id)}
              onReport={() => reportPost(p.id)}
            />
            {((idx + 1) % 3 === 0 || (posts.length < 3 && idx === posts.length - 1)) && ads.length > 0 && (
              <SponsoredAdCard placement="feed_inline" ad={ads[Math.floor(idx / 3) % ads.length]} />
            )}
          </div>
        ))
      )}

      {user && (
        <button
          type="button"
          className="fab-create"
          onClick={() => setShowCreate(true)}
          aria-label="Create post"
          title="Create post"
        >
          <Plus size={26} strokeWidth={2.6} />
        </button>
      )}

      {showCreate && (
        <CreateMediaModal
          initialMode="post"
          showModeTabs={false}
          onClose={() => setShowCreate(false)}
          onPostCreated={(created) => {
            setPosts((prev) => [created, ...prev]);
            notify("Post published!");
          }}
        />
      )}
    </AppShell>
  );
}
