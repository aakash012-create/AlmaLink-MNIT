"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BarChart2, Bookmark, CheckCircle2, Flag, Heart, ImagePlus, Maximize2,
  MessageCircle, MessageSquare, Pencil, Plus, Search, Share2, Sparkles, Trash2, X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar } from "@/components/Avatar";
import { CampusPingsBar, CreatePingModal } from "@/components/CampusPingsBar";
import { CreateMediaModal } from "@/components/CreateMediaModal";
import { CreatePollModal, PollCard } from "@/components/PollCard";
import { SponsoredAdCard } from "@/components/SponsoredAdCard";
import { StoriesBar } from "@/components/StoriesBar";
import type { AdItem, ConversationItem, FeedPost, PollItem } from "@/lib/types";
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
  currentUserId,
  isMine,
  priority = false,
  commentsOpen,
  postComments,
  commentDraft,
  onLike,
  onMessageAuthor,
  onShare,
  onEdit,
  onOpenLightbox,
  onBookmark,
  onToggleComments,
  onDraftChange,
  onSubmitComment,
  onDeleteComment,
  onSelectTag,
  onDelete,
  onReport,
}: {
  post: FeedPost;
  currentUserId?: string;
  isMine: boolean;
  priority?: boolean;
  commentsOpen: boolean;
  postComments: PostComment[];
  commentDraft: string;
  onLike: () => void;
  onMessageAuthor: () => void;
  onShare: () => void;
  onEdit: () => void;
  onOpenLightbox: (url: string) => void;
  onBookmark: () => void;
  onToggleComments: () => void;
  onDraftChange: (v: string) => void;
  onSubmitComment: (e: React.FormEvent) => void;
  onDeleteComment: (commentId: string) => void;
  onSelectTag?: (tag: string) => void;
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
          <Avatar name={post.author_name} src={post.author_avatar_url} size={38} round />
          <div style={{ minWidth: 0 }}>
            <div className="row" style={{ gap: 5, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 14 }}>{post.author_name}</strong>
              {post.author_verification.startsWith("verified") && (
                <CheckCircle2 size={14} color="#16A34A" aria-label="Verified" />
              )}
            </div>
            <div className="muted" style={{ fontSize: 11.5 }}>
              {post.author_department || "MNIT Jaipur"} ·{" "}
              <Link href={`/feed/${post.id}`} style={{ color: "inherit", textDecoration: "none" }}>
                {new Date(post.created_at).toLocaleDateString()}
              </Link>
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
            <>
              <img
                src={optimizeImageUrl(m.playback_url)}
                alt={post.title || post.body || "Campus post"}
                className="ig-media-item"
                loading={priority ? "eager" : "lazy"}
                decoding="async"
                fetchPriority={priority ? "high" : "auto"}
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenLightbox(optimizeImageUrl(m.playback_url, 1600));
                }}
                aria-label="View full image"
                style={{
                  position: "absolute", right: 10, bottom: 10,
                  width: 30, height: 30, borderRadius: "50%", border: 0,
                  background: "rgba(0,0,0,0.52)", color: "#fff",
                  display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer",
                }}
              >
                <Maximize2 size={14} />
              </button>
            </>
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
          <button type="button" className="ig-icon-action" onClick={onShare} aria-label="Share post" title="Share post">
            <Share2 size={19} />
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
            <>
              <button type="button" className="ig-icon-action" onClick={onEdit} aria-label="Edit post" title="Edit post">
                <Pencil size={16} />
              </button>
              <button type="button" className="ig-icon-action" onClick={onDelete} aria-label="Delete post" title="Delete post">
                <Trash2 size={17} />
              </button>
            </>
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
              <button
                key={t}
                type="button"
                className="pill tag"
                onClick={() => onSelectTag?.(t)}
                style={{ fontSize: 11.5, border: 0, cursor: onSelectTag ? "pointer" : "default" }}
                title={`Filter by #${t}`}
              >
                #{t}
              </button>
            ))}
          </div>
        )}

        {commentsOpen && (
          <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
            {postComments.length === 0 ? (
              <div className="muted" style={{ fontSize: 12.5, marginBottom: 6 }}>No comments yet.</div>
            ) : (
              postComments.map((c) => (
                <div key={c.id} className="row-between" style={{ marginBottom: 6, fontSize: 13, alignItems: "flex-start" }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong>{c.author_name}: </strong><span>{c.body}</span>
                  </div>
                  {(c.author_id === currentUserId || isMine) && (
                    <button
                      type="button"
                      onClick={() => onDeleteComment(c.id)}
                      aria-label="Delete comment"
                      style={{ border: 0, background: "transparent", color: "var(--muted)", cursor: "pointer", padding: 2 }}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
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
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [activeTag, setActiveTag] = useState("");
  const [editingPost, setEditingPost] = useState<FeedPost | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editTags, setEditTags] = useState("");
  const [lightboxUrl, setLightboxUrl] = useState("");
  const [polls, setPolls] = useState<PollItem[]>([]);
  const [showPollModal, setShowPollModal] = useState(false);
  const [showPingModal, setShowPingModal] = useState(false);
  const [pingsRefresh, setPingsRefresh] = useState(0);
  const likeSeqRef = useRef<Record<string, number>>({});
  const pendingLikesRef = useRef<Set<string>>(new Set());
  const bookmarkSeqRef = useRef<Record<string, number>>({});
  const pendingBookmarksRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchQuery.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  function syncFeedCache(nextPosts: FeedPost[], adsOverride?: AdItem[]) {
    if (!user || debouncedSearch || activeTag) return;
    const cacheKey = `almalink_feed_${user.id}_${filter}`;
    try {
      sessionStorage.setItem(cacheKey, JSON.stringify({ posts: nextPosts, ads: adsOverride ?? ads }));
    } catch {}
  }

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(""), 2800);
  }

  const loadPosts = useCallback(async () => {
    if (!user) return;
    const cacheKey = `almalink_feed_${user.id}_${filter}`;
    const isFiltered = Boolean(debouncedSearch || activeTag);
    let hadCache = false;
    if (!isFiltered) {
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
    }
    if (!hadCache) setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter === "saved") params.set("bookmarked", "true");
      else if (filter !== "all") params.set("post_type", filter);
      if (debouncedSearch) params.set("q", debouncedSearch);
      if (activeTag) params.set("tag", activeTag);
      const qs = params.toString() ? `?${params.toString()}` : "";
      const [data, adList] = await Promise.all([
        apiRequest<FeedPost[] | { results: FeedPost[] }>(`/posts/${qs}`),
        apiRequest<AdItem[]>("/ads/?placement=feed_inline").catch(() => []),
      ]);
      const nextPosts = unwrapList(data);
      const nextAds = Array.isArray(adList) ? adList : [];
      setPosts((prev) => {
        const merged =
          pendingLikesRef.current.size === 0 && pendingBookmarksRef.current.size === 0
            ? nextPosts
            : nextPosts.map((np) => {
                const keepLike = pendingLikesRef.current.has(np.id);
                const keepBookmark = pendingBookmarksRef.current.has(np.id);
                if (!keepLike && !keepBookmark) return np;
                const local = prev.find((p) => p.id === np.id);
                if (!local) return np;
                return {
                  ...np,
                  ...(keepLike ? { is_liked: local.is_liked, likes_count: local.likes_count } : {}),
                  ...(keepBookmark ? { is_bookmarked: local.is_bookmarked } : {}),
                };
              });
        if (!isFiltered) {
          try { sessionStorage.setItem(cacheKey, JSON.stringify({ posts: merged, ads: nextAds })); } catch {}
        }
        return merged;
      });
      setAds(nextAds);
    } catch (err) {
      if (!hadCache) setError(err instanceof Error ? err.message : "Failed to load feed.");
    } finally {
      setLoading(false);
    }
  }, [user, filter, debouncedSearch, activeTag]);

  useEffect(() => { loadPosts(); }, [loadPosts]);

  useEffect(() => {
    if (!user) return;
    apiRequest<PollItem[]>("/polls/")
      .then((list) => setPolls(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, [user]);

  async function toggleLike(id: string) {
    // Optimistic heart toggle for instant feedback (guarded against rapid taps & stale refreshes)
    const prevPost = posts.find((p) => p.id === id);
    if (!prevPost) return;
    const seq = (likeSeqRef.current[id] || 0) + 1;
    likeSeqRef.current[id] = seq;
    pendingLikesRef.current.add(id);
    setPosts((prev) => {
      const next = prev.map((p) =>
        p.id === id
          ? { ...p, is_liked: !p.is_liked, likes_count: Math.max(0, p.likes_count + (p.is_liked ? -1 : 1)) }
          : p
      );
      syncFeedCache(next);
      return next;
    });
    try {
      const res = await apiRequest<{ liked: boolean; likes_count: number }>(`/posts/${id}/like/`, { method: "POST" });
      if (likeSeqRef.current[id] === seq) {
        setPosts((prev) => {
          const next = prev.map((p) => (p.id === id ? { ...p, is_liked: res.liked, likes_count: res.likes_count } : p));
          syncFeedCache(next);
          return next;
        });
      }
    } catch (err) {
      if (likeSeqRef.current[id] === seq) {
        setPosts((prev) => {
          const next = prev.map((p) =>
            p.id === id ? { ...p, is_liked: prevPost.is_liked, likes_count: prevPost.likes_count } : p
          );
          syncFeedCache(next);
          return next;
        });
        setError(err instanceof Error ? err.message : "Could not update like.");
      }
    } finally {
      if (likeSeqRef.current[id] === seq) {
        pendingLikesRef.current.delete(id);
      }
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
    const prevPost = posts.find((p) => p.id === id);
    if (!prevPost) return;
    const seq = (bookmarkSeqRef.current[id] || 0) + 1;
    bookmarkSeqRef.current[id] = seq;
    pendingBookmarksRef.current.add(id);
    setPosts((prev) => {
      const next = prev.map((p) => (p.id === id ? { ...p, is_bookmarked: !p.is_bookmarked } : p));
      syncFeedCache(next);
      return next;
    });
    try {
      const res = await apiRequest<{ bookmarked: boolean }>(`/posts/${id}/bookmark/`, { method: "POST" });
      if (bookmarkSeqRef.current[id] === seq) {
        setPosts((prev) => {
          const next = prev.map((p) => (p.id === id ? { ...p, is_bookmarked: res.bookmarked } : p));
          syncFeedCache(next);
          return next;
        });
      }
    } catch (err) {
      if (bookmarkSeqRef.current[id] === seq) {
        setPosts((prev) => {
          const next = prev.map((p) => (p.id === id ? { ...p, is_bookmarked: prevPost.is_bookmarked } : p));
          syncFeedCache(next);
          return next;
        });
        setError(err instanceof Error ? err.message : "Could not update bookmark.");
      }
    } finally {
      if (bookmarkSeqRef.current[id] === seq) {
        pendingBookmarksRef.current.delete(id);
      }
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

  async function sharePost(p: FeedPost) {
    const shareUrl = `${window.location.origin}/feed/${p.id}`;
    const shareText = `${p.title ? `${p.title} — ` : ""}${p.body || "Check out this post on LinkUp MNIT"}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "LinkUp MNIT Post", text: shareText, url: shareUrl });
        return;
      }
      await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
      notify("Post link copied!");
    } catch {}
  }

  function openEditPost(p: FeedPost) {
    setEditingPost(p);
    setEditTitle(p.title || "");
    setEditBody(p.body || "");
    setEditTags((p.tags || []).join(", "));
  }

  async function saveEditPost(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPost) return;
    try {
      const tags = editTags
        .split(",")
        .map((t) => t.trim().replace(/^#/, ""))
        .filter(Boolean)
        .slice(0, 12);
      const updated = await apiRequest<FeedPost>(`/posts/${editingPost.id}/`, {
        method: "PATCH",
        body: JSON.stringify({ title: editTitle.trim(), body: editBody.trim(), tags }),
      });
      setPosts((prev) => prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)));
      setEditingPost(null);
      notify("Post updated!");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update post.");
    }
  }

  async function deleteComment(postId: string, commentId: string) {
    try {
      await apiRequest(`/comments/${commentId}/`, { method: "DELETE" });
      setComments((prev) => ({
        ...prev,
        [postId]: (prev[postId] || []).filter((c) => c.id !== commentId),
      }));
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, comments_count: Math.max(0, p.comments_count - 1) } : p))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete comment.");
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

      {/* 24-Hour Campus Stories Ring Bar */}
      <StoriesBar onToast={notify} />

      {/* Quick Actions: Post, Poll, Ping, Message */}
      <div className="card" style={{ padding: "12px 14px" }}>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1, minWidth: 92, justifyContent: "center" }}
            onClick={() => setShowCreate(true)}
          >
            <ImagePlus size={15} /> Post
          </button>
          <button
            type="button"
            className="btn"
            style={{ flex: 1, minWidth: 84, justifyContent: "center" }}
            onClick={() => setShowPollModal(true)}
          >
            <BarChart2 size={15} /> Poll
          </button>
          <button
            type="button"
            className="btn"
            style={{ flex: 1, minWidth: 84, justifyContent: "center" }}
            onClick={() => setShowPingModal(true)}
          >
            <Sparkles size={15} /> Ping
          </button>
          <Link
            href="/messages"
            className="btn"
            style={{ flex: 1, minWidth: 92, justifyContent: "center" }}
          >
            <MessageSquare size={15} /> Chat
          </Link>
        </div>
      </div>

      {/* Live Campus Hangout / Ride-Share Pings */}
      <CampusPingsBar
        onToast={notify}
        refreshSignal={pingsRefresh}
        onOpenCreate={() => setShowPingModal(true)}
      />

      {/* Live Campus Polls */}
      {polls.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {polls.slice(0, 3).map((poll) => (
            <PollCard
              key={poll.id}
              poll={poll}
              currentUserId={user?.id}
              onVoteUpdated={(updated) =>
                setPolls((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
              }
              onDeleted={(pid) => {
                setPolls((prev) => prev.filter((p) => p.id !== pid));
                notify("Poll deleted.");
              }}
            />
          ))}
        </div>
      )}

      {toast && <div className="pill verified" style={{ alignSelf: "flex-start" }}>{toast}</div>}
      {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}

      <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
        <div className="row" style={{ gap: 6, flexWrap: "wrap", flex: 1 }}>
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
        <div className="row" style={{ gap: 6, background: "var(--bg-elev)", border: "1px solid var(--border)", padding: "5px 10px", borderRadius: 999, minWidth: 180 }}>
          <Search size={14} color="var(--muted)" />
          <input
            style={{ border: 0, background: "transparent", outline: "none", fontSize: 12.5, color: "var(--ink)", width: "100%" }}
            placeholder="Search posts..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button type="button" onClick={() => setSearchQuery("")} style={{ border: 0, background: "transparent", cursor: "pointer", padding: 0 }} aria-label="Clear search">
              <X size={13} color="var(--muted)" />
            </button>
          )}
        </div>
      </div>

      {activeTag && (
        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className="pill verified"
            style={{ border: 0, cursor: "pointer", gap: 6 }}
            onClick={() => setActiveTag("")}
            aria-label={`Clear tag filter #${activeTag}`}
          >
            <span>#{activeTag}</span>
            <X size={12} />
          </button>
          <span className="muted" style={{ fontSize: 12 }}>Filtering by tag</span>
        </div>
      )}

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
              currentUserId={user?.id}
              isMine={user?.id === p.author_id}
              priority={idx < 2}
              commentsOpen={openCommentsId === p.id}
              postComments={comments[p.id] || []}
              commentDraft={commentDraft}
              onLike={() => toggleLike(p.id)}
              onMessageAuthor={() => messageAuthor(p.author_id)}
              onShare={() => sharePost(p)}
              onEdit={() => openEditPost(p)}
              onOpenLightbox={(url) => setLightboxUrl(url)}
              onBookmark={() => toggleBookmark(p.id)}
              onToggleComments={() => toggleComments(p.id)}
              onDraftChange={setCommentDraft}
              onSubmitComment={(e) => submitComment(p.id, e)}
              onDeleteComment={(cid) => deleteComment(p.id, cid)}
              onSelectTag={(t) => setActiveTag((cur) => (cur.toLowerCase() === t.toLowerCase() ? "" : t))}
              onDelete={() => deletePost(p.id)}
              onReport={() => reportPost(p.id)}
            />
            {((idx + 1) % 3 === 0 || (posts.length < 3 && idx === posts.length - 1)) && ads.length > 0 && (
              <SponsoredAdCard
                placement="feed_inline"
                ads={ads}
                initialIndex={Math.floor(idx / 3) % ads.length}
              />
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

      {showPollModal && (
        <CreatePollModal
          onClose={() => setShowPollModal(false)}
          onCreated={(poll) => {
            setPolls((prev) => [poll, ...prev]);
            notify("Live poll published!");
          }}
        />
      )}

      {showPingModal && (
        <CreatePingModal
          onClose={() => setShowPingModal(false)}
          onCreated={() => {
            setPingsRefresh((n) => n + 1);
            notify("Campus ping posted!");
          }}
        />
      )}

      {editingPost && (
        <div className="ig-modal-backdrop" onClick={() => setEditingPost(null)}>
          <form className="ig-modal-card" onClick={(e) => e.stopPropagation()} onSubmit={saveEditPost}>
            <div className="ig-modal-header">
              <strong>Edit Post</strong>
              <button type="button" className="icon-btn" onClick={() => setEditingPost(null)} aria-label="Close">
                <X size={15} />
              </button>
            </div>
            <div className="ig-modal-body">
              <input className="input" placeholder="Title (optional)" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} maxLength={180} />
              <textarea className="textarea" rows={4} placeholder="Caption..." value={editBody} onChange={(e) => setEditBody(e.target.value)} />
              <input className="input" placeholder="Tags (comma-separated, e.g. VLTC, OAT)" value={editTags} onChange={(e) => setEditTags(e.target.value)} />
              <button type="submit" className="btn btn-primary">Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {lightboxUrl && (
        <div className="lightbox-backdrop" onClick={() => setLightboxUrl("")}>
          <button
            type="button"
            className="reels-top-btn"
            style={{ position: "fixed", top: 16, right: 16 }}
            onClick={() => setLightboxUrl("")}
            aria-label="Close preview"
          >
            <X size={20} />
          </button>
          <img
            src={lightboxUrl}
            alt="Full preview"
            style={{ maxWidth: "96vw", maxHeight: "88vh", borderRadius: 12, objectFit: "contain" }}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </AppShell>
  );
}
