"use client";

import { useCallback, useEffect, useState } from "react";
import { Bookmark, CheckCircle2, Flag, Heart, MessageCircle, Send, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { SponsoredAdCard } from "@/components/SponsoredAdCard";
import type { AdItem, FeedPost } from "@/lib/types";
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

export default function FeedPage() {
  const { user } = useAuth();
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [ads, setAds] = useState<AdItem[]>([]);
  const [filter, setFilter] = useState("all");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [postType, setPostType] = useState<FeedPost["post_type"]>("update");
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [openCommentsId, setOpenCommentsId] = useState<string | null>(null);
  const [comments, setComments] = useState<Record<string, PostComment[]>>({});
  const [commentDraft, setCommentDraft] = useState("");

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(""), 2600);
  }

  const loadPosts = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");
    try {
      const qs = filter === "saved" ? "?bookmarked=true" : filter !== "all" ? `?post_type=${filter}` : "";
      const [data, adList] = await Promise.all([
        apiRequest<FeedPost[] | { results: FeedPost[] }>(`/posts/${qs}`),
        apiRequest<AdItem[]>("/ads/?placement=feed_inline").catch(() => []),
      ]);
      setPosts(unwrapList(data));
      setAds(Array.isArray(adList) ? adList : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load feed.");
    } finally {
      setLoading(false);
    }
  }, [user, filter]);

  useEffect(() => { loadPosts(); }, [loadPosts]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    try {
      const tags = tagsText.split(",").map((t) => t.trim().replace(/^#/, "")).filter(Boolean);
      const created = await apiRequest<FeedPost>("/posts/", {
        method: "POST",
        body: JSON.stringify({ post_type: postType, title: title.trim(), body: body.trim(), tags }),
      });
      setPosts((prev) => [created, ...prev]);
      setTitle(""); setBody(""); setTagsText("");
      notify("Post published.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish post.");
    }
  }

  async function toggleLike(id: string) {
    try {
      const res = await apiRequest<{ liked: boolean; likes_count: number }>(`/posts/${id}/like/`, { method: "POST" });
      setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, is_liked: res.liked, likes_count: res.likes_count } : p)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update like.");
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
          <h2>AlmaLink MNIT Community Feed</h2>
          <p>Ask seniors, share opportunities, announce campus projects, and preserve searchable answers.</p>
        </div>
      </div>

      <form onSubmit={handleCreate} className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="row-between">
          <strong>Create a Post</strong>
          <select className="select" style={{ width: 155, padding: "5px 9px" }} value={postType} onChange={(e) => setPostType(e.target.value as FeedPost["post_type"])}>
            <option value="update">Campus Update</option>
            <option value="question">Question</option>
            <option value="project">Project Highlight</option>
            <option value="story">Alumni Story</option>
          </select>
        </div>
        <input className="input" placeholder="Short headline (optional)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea className="textarea" rows={2} placeholder="Share an update, ask a question, or start a discussion..." value={body} onChange={(e) => setBody(e.target.value)} required />
        <div className="row-between">
          <input className="input" style={{ maxWidth: 260, padding: "6px 10px" }} placeholder="Tags (comma-separated, e.g. VLTC, DSA)" value={tagsText} onChange={(e) => setTagsText(e.target.value)} />
          <button type="submit" className="btn btn-primary btn-sm"><Send size={14} /> Publish</button>
        </div>
      </form>

      {toast && <div className="pill verified" style={{ alignSelf: "flex-start" }}>{toast}</div>}
      {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}

      <div className="row" style={{ flexWrap: "wrap" }}>
        {FILTER_TYPES.map((f) => (
          <button key={f.id} type="button" onClick={() => setFilter(f.id)} className={`btn btn-sm${filter === f.id ? " btn-primary" : ""}`}>
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="card muted">Loading posts from API...</div>
      ) : posts.length === 0 ? (
        <div className="card muted" style={{ textAlign: "center", padding: 32 }}>
          No posts yet. Publish the first update above to kick off the conversation!
        </div>
      ) : (
        posts.map((p, idx) => (
          <div key={p.id} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <article className="card">
            <div className="row-between" style={{ marginBottom: 10 }}>
              <div className="row">
                <div className="avatar">{(p.author_name || "M").split(" ").map((s) => s[0]).join("").slice(0, 2)}</div>
                <div>
                  <div className="row" style={{ gap: 6 }}>
                    <strong style={{ fontSize: 14 }}>{p.author_name}</strong>
                    {p.author_verification.startsWith("verified") && (
                      <span className="pill verified"><CheckCircle2 size={11} /> {p.author_verification === "verified_alumni" ? "Verified Alumni" : "Verified Student"}</span>
                    )}
                  </div>
                  <div className="muted">{p.author_department || "Member"} · {new Date(p.created_at).toLocaleString()}</div>
                </div>
              </div>
              <span className="pill tag">{p.post_type}</span>
            </div>

            {p.title && <h3 style={{ margin: "0 0 6px", fontSize: 16 }}>{p.title}</h3>}
            <p style={{ margin: "0 0 10px", fontSize: 14, whiteSpace: "pre-wrap" }}>{p.body}</p>
            {(p.tags || []).length > 0 && (
              <div className="row" style={{ flexWrap: "wrap", marginBottom: 12 }}>
                {p.tags.map((t) => <span key={t} className="pill tag">#{t}</span>)}
              </div>
            )}

            <div className="divider" />
            <div className="row-between">
              <div className="row">
                <button type="button" className="btn btn-sm" onClick={() => toggleLike(p.id)}>
                  <Heart size={14} fill={p.is_liked ? "currentColor" : "none"} color={p.is_liked ? "var(--primary)" : "currentColor"} /> {p.likes_count}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => toggleComments(p.id)}>
                  <MessageCircle size={14} /> {p.comments_count}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => toggleBookmark(p.id)}>
                  <Bookmark size={14} fill={p.is_bookmarked ? "currentColor" : "none"} /> {p.is_bookmarked ? "Saved" : "Save"}
                </button>
              </div>
              <div className="row">
                {user?.id === p.author_id && (
                  <button type="button" className="btn btn-sm" onClick={() => deletePost(p.id)}><Trash2 size={13} /> Delete</button>
                )}
                <button type="button" className="btn btn-sm" onClick={() => reportPost(p.id)}><Flag size={13} /> Report</button>
              </div>
            </div>

            {openCommentsId === p.id && (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
                {(comments[p.id] || []).map((c) => (
                  <div key={c.id} style={{ marginBottom: 8, fontSize: 13 }}>
                    <strong>{c.author_name}: </strong><span>{c.body}</span>
                  </div>
                ))}
                <form onSubmit={(e) => submitComment(p.id, e)} className="row" style={{ marginTop: 8 }}>
                  <input className="input" placeholder="Write a comment..." value={commentDraft} onChange={(e) => setCommentDraft(e.target.value)} />
                  <button type="submit" className="btn btn-primary btn-sm">Reply</button>
                </form>
              </div>
            )}
          </article>
            {((idx + 1) % 3 === 0 || (posts.length < 3 && idx === posts.length - 1)) && ads.length > 0 && (
              <SponsoredAdCard placement="feed_inline" ad={ads[Math.floor(idx / 3) % ads.length]} />
            )}
          </div>
        ))
      )}
    </AppShell>
  );
}
