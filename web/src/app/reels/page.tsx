"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Film, Heart, MessageCircle, Plus, Trash2, Upload } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { SponsoredAdCard } from "@/components/SponsoredAdCard";
import type { AdItem, ConversationItem, ReelItem } from "@/lib/types";
import { apiRequest, unwrapList } from "@/services/api";

export default function ReelsPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [reels, setReels] = useState<ReelItem[]>([]);
  const [ads, setAds] = useState<AdItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showUpload, setShowUpload] = useState(false);
  const [caption, setCaption] = useState("");
  const [campusSpot, setCampusSpot] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const loadReels = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [rRes, aRes] = await Promise.all([
        apiRequest<ReelItem[] | { results: ReelItem[] }>("/reels/"),
        apiRequest<AdItem[]>("/ads/?placement=feed_inline").catch(() => []),
      ]);
      setReels(unwrapList(rRes));
      setAds(Array.isArray(aRes) ? aRes : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load reels.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { loadReels(); }, [loadReels]);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!videoFile && !videoUrl.trim()) {
      setError("Choose a video file (.mp4/.webm/.mov) or enter a direct video URL.");
      return;
    }
    setUploading(true);
    setError("");
    setMsg("");
    try {
      let created: ReelItem;
      if (videoFile) {
        const fd = new FormData();
        fd.append("video_file", videoFile);
        fd.append("caption", caption.trim());
        fd.append("campus_spot", campusSpot.trim());
        created = await apiRequest<ReelItem>("/reels/", { method: "POST", body: fd });
      } else {
        created = await apiRequest<ReelItem>("/reels/", {
          method: "POST",
          body: JSON.stringify({
            video_url: videoUrl.trim(),
            caption: caption.trim(),
            campus_spot: campusSpot.trim(),
          }),
        });
      }
      setReels((prev) => [created, ...prev]);
      setCaption("");
      setCampusSpot("");
      setVideoUrl("");
      setVideoFile(null);
      setShowUpload(false);
      setMsg("Reel uploaded!");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload reel.");
    } finally {
      setUploading(false);
    }
  }

  async function toggleLike(id: string) {
    try {
      const res = await apiRequest<{ liked: boolean; likes_count: number }>(`/reels/${id}/like/`, { method: "POST" });
      setReels((prev) => prev.map((r) => (r.id === id ? { ...r, is_liked: res.liked, likes_count: res.likes_count } : r)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update like.");
    }
  }

  async function deleteReel(id: string) {
    try {
      await apiRequest(`/reels/${id}/`, { method: "DELETE" });
      setReels((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete reel.");
    }
  }

  async function chatAuthor(authorId: string) {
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

  return (
    <AppShell>
      <div className="hero-banner">
        <img className="bg-art" src="/assets/01-mobile-app/10-explore-grounds-390x844.svg" alt="MNIT Grounds" />
        <div className="overlay-content row-between" style={{ flexWrap: "wrap", gap: 12 }}>
          <div>
            <span className="pill">Campus Reels · Vertical Video</span>
            <h2>MNIT Reels</h2>
            <p>Upload short campus videos (.mp4, .webm, .mov up to 25 MB) or direct video links.</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setShowUpload((v) => !v)}>
            <Plus size={16} /> {showUpload ? "Close" : "Upload Reel"}
          </button>
        </div>
      </div>

      {msg && <div className="pill verified" style={{ alignSelf: "flex-start" }}>{msg}</div>}
      {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}

      {showUpload && (
        <form onSubmit={handleUpload} className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="row" style={{ gap: 8 }}>
            <Upload size={16} color="var(--primary)" />
            <strong>Upload a New Reel</strong>
          </div>
          <input
            type="file"
            accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
            onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
          />
          <div className="muted" style={{ fontSize: 12 }}>
            Or paste a direct HTTPS video URL (recommended on free hosting so videos persist across server restarts):
          </div>
          <input
            className="input"
            type="url"
            placeholder="https://example.com/my-reel.mp4 (optional if uploading a file)"
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
          />
          <div className="grid-2">
            <input className="input" placeholder="Caption (e.g. Sunset at VLTC)" maxLength={300} value={caption} onChange={(e) => setCaption(e.target.value)} />
            <input className="input" placeholder="Campus spot (e.g. OAT, Prabha Bhawan)" maxLength={80} value={campusSpot} onChange={(e) => setCampusSpot(e.target.value)} />
          </div>
          <button type="submit" disabled={uploading} className="btn btn-primary btn-sm" style={{ alignSelf: "flex-start" }}>
            {uploading ? "Uploading..." : "Publish Reel"}
          </button>
        </form>
      )}

      {loading ? (
        <div className="card muted">Loading reels...</div>
      ) : reels.length === 0 ? (
        <div className="card muted" style={{ textAlign: "center", padding: 36 }}>
          <Film size={28} style={{ marginBottom: 8, opacity: 0.6 }} />
          <div>No reels uploaded yet. Click <strong>Upload Reel</strong> to share the first video!</div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 18 }}>
          {reels.map((r, idx) => (
            <div key={r.id} style={{ width: "100%", maxWidth: 420, display: "flex", flexDirection: "column", gap: 14 }}>
              <article className="card" style={{ padding: 0, overflow: "hidden", background: "#0F172A", color: "#F8FAFC" }}>
                <div style={{ padding: "10px 14px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <strong style={{ fontSize: 13.5 }}>{r.author_name}</strong>
                    <div style={{ fontSize: 11, opacity: 0.72 }}>
                      {r.author_department || "MNIT Jaipur"}{r.campus_spot ? ` · ${r.campus_spot}` : ""}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    {user?.id !== r.author_id && (
                      <button type="button" className="btn btn-sm" onClick={() => chatAuthor(r.author_id)}>
                        <MessageCircle size={13} /> Chat
                      </button>
                    )}
                    {user?.id === r.author_id && (
                      <button type="button" className="btn btn-sm" onClick={() => deleteReel(r.id)}>
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
                <video
                  src={r.playback_url}
                  controls
                  playsInline
                  loop
                  preload="metadata"
                  style={{ width: "100%", aspectRatio: "9 / 16", maxHeight: 560, objectFit: "cover", background: "#000", display: "block" }}
                />
                <div style={{ padding: "10px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <div style={{ fontSize: 13, lineHeight: 1.35 }}>{r.caption || "Campus Reel"}</div>
                  <button type="button" className="btn btn-sm" onClick={() => toggleLike(r.id)}>
                    <Heart size={14} fill={r.is_liked ? "#EF4444" : "none"} color={r.is_liked ? "#EF4444" : "currentColor"} /> {r.likes_count}
                  </button>
                </div>
              </article>

              {(idx + 1) % 3 === 0 && ads.length > 0 && (
                <SponsoredAdCard placement="feed_inline" ad={ads[Math.floor(idx / 3) % ads.length]} />
              )}
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
