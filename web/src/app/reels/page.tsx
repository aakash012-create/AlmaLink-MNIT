"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Film, Heart, MapPin, MessageCircle, Pause, Play, Plus,
  Trash2, Volume2, VolumeX,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { CreateMediaModal, type CreateMode } from "@/components/CreateMediaModal";
import { SponsoredAdCard } from "@/components/SponsoredAdCard";
import type { AdItem, ConversationItem, ReelItem } from "@/lib/types";
import { apiRequest, unwrapList } from "@/services/api";

function ReelCard({
  reel,
  isMine,
  muted,
  onToggleMute,
  onLike,
  onChat,
  onDelete,
}: {
  reel: ReelItem;
  isMine: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onLike: () => void;
  onChat: () => void;
  onDelete: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [paused, setPaused] = useState(false);
  const [broken, setBroken] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);
  const lastTapRef = useRef<number>(0);

  // Instagram-style auto-play when in view, auto-pause when scrolled away
  useEffect(() => {
    const el = containerRef.current;
    const vid = videoRef.current;
    if (!el || !vid || broken) return;

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
          vid.play().then(() => setPaused(false)).catch(() => setPaused(true));
        } else {
          vid.pause();
          setPaused(true);
        }
      },
      { threshold: [0.2, 0.6, 0.9] }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [broken, reel.playback_url]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted]);

  function handleTap() {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      if (!reel.is_liked) onLike();
      setHeartBurst(true);
      setTimeout(() => setHeartBurst(false), 650);
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;
    const vid = videoRef.current;
    if (!vid || broken) return;
    if (vid.paused) {
      vid.play().then(() => setPaused(false)).catch(() => {});
    } else {
      vid.pause();
      setPaused(true);
    }
  }

  return (
    <div ref={containerRef} className="reel-slide">
      {broken ? (
        <div className="reel-fallback">
          <Film size={36} style={{ opacity: 0.7 }} />
          <strong>Video unavailable</strong>
          <p style={{ margin: 0, fontSize: 12.5, opacity: 0.8, maxWidth: 260 }}>
            Files uploaded directly to Render Free are wiped whenever the server restarts or redeploys.
            Re-upload using a permanent HTTPS video URL (e.g. <code>web/public/reels/</code> or Cloudinary).
          </p>
          {isMine && (
            <button type="button" className="btn btn-sm" onClick={onDelete} style={{ marginTop: 8 }}>
              <Trash2 size={13} /> Delete broken reel
            </button>
          )}
        </div>
      ) : (
        <video
          ref={videoRef}
          src={reel.playback_url}
          playsInline
          loop
          muted={muted}
          preload="metadata"
          onClick={handleTap}
          onError={() => setBroken(true)}
          className="reel-video"
        />
      )}

      {!broken && paused && (
        <button type="button" onClick={handleTap} className="reel-center-play" aria-label="Play video">
          <Play size={34} fill="#fff" color="#fff" />
        </button>
      )}

      {heartBurst && (
        <div className="reel-heart-burst" aria-hidden="true">
          <Heart size={82} fill="#EF4444" color="#FFFFFF" />
        </div>
      )}

      {/* Instagram right-side action rail */}
      <div className="reel-actions">
        <button type="button" className="reel-action-btn" onClick={onLike} aria-label="Like reel">
          <Heart size={26} fill={reel.is_liked ? "#EF4444" : "none"} color={reel.is_liked ? "#EF4444" : "#fff"} />
          <span>{reel.likes_count}</span>
        </button>
        {!isMine && (
          <button type="button" className="reel-action-btn" onClick={onChat} aria-label="Chat with creator">
            <MessageCircle size={25} color="#fff" />
            <span>Chat</span>
          </button>
        )}
        <button type="button" className="reel-action-btn" onClick={onToggleMute} aria-label={muted ? "Unmute" : "Mute"}>
          {muted ? <VolumeX size={23} color="#fff" /> : <Volume2 size={23} color="#fff" />}
          <span>{muted ? "Muted" : "Sound"}</span>
        </button>
        {!broken && (
          <button type="button" className="reel-action-btn" onClick={handleTap} aria-label={paused ? "Play" : "Pause"}>
            {paused ? <Play size={22} color="#fff" /> : <Pause size={22} color="#fff" />}
          </button>
        )}
        {isMine && (
          <button type="button" className="reel-action-btn" onClick={onDelete} aria-label="Delete reel">
            <Trash2 size={21} color="#fff" />
          </button>
        )}
      </div>

      {/* Instagram bottom-left creator & caption overlay */}
      <div className="reel-overlay-bottom">
        <div className="row" style={{ gap: 8, marginBottom: 6 }}>
          <div
            className="avatar"
            style={{ width: 32, height: 32, borderRadius: "50%", background: "#B85C43", fontSize: 12 }}
          >
            {(reel.author_name || "M").slice(0, 1).toUpperCase()}
          </div>
          <div>
            <strong style={{ fontSize: 14, color: "#fff" }}>{reel.author_name}</strong>
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.8)", display: "flex", alignItems: "center", gap: 4 }}>
              <span>{reel.author_department || "MNIT Jaipur"}</span>
              {reel.campus_spot && (
                <>
                  <span>·</span>
                  <MapPin size={10} />
                  <span>{reel.campus_spot}</span>
                </>
              )}
            </div>
          </div>
        </div>
        {reel.caption && (
          <p style={{ margin: 0, fontSize: 13.5, color: "#fff", lineHeight: 1.35, paddingRight: 54 }}>
            {reel.caption}
          </p>
        )}
      </div>
    </div>
  );
}

export default function ReelsPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [reels, setReels] = useState<ReelItem[]>([]);
  const [ads, setAds] = useState<AdItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [muted, setMuted] = useState(true);
  const [createMode, setCreateMode] = useState<CreateMode | null>(null);
  const [msg, setMsg] = useState("");
  const [postCreatedNotice, setPostCreatedNotice] = useState(false);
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
      <div className="row-between" style={{ padding: "2px 4px" }}>
        <div>
          <strong style={{ fontSize: 18 }}>MNIT Reels</strong>
          <div className="muted" style={{ fontSize: 12 }}>Swipe up · Tap to play/pause · Double-tap to like</div>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreateMode("reel")}>
          <Plus size={15} /> Create
        </button>
      </div>

      {msg && <div className="pill verified" style={{ alignSelf: "flex-start" }}>{msg}</div>}
      {postCreatedNotice && (
        <div className="row" style={{ gap: 8 }}>
          <span className="pill verified">Post published to Campus Feed!</span>
          <Link href="/feed" className="btn btn-sm btn-primary">View Feed</Link>
        </div>
      )}
      {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}

      {loading ? (
        <div className="card muted" style={{ textAlign: "center", padding: 36 }}>Loading reels...</div>
      ) : reels.length === 0 ? (
        <div className="card muted" style={{ textAlign: "center", padding: 36 }}>
          <Film size={28} style={{ marginBottom: 8, opacity: 0.6 }} />
          <div>No reels uploaded yet. Tap <strong>+</strong> to share the first video or photo post!</div>
        </div>
      ) : (
        <div className="reels-feed">
          {reels.map((r, idx) => (
            <div key={r.id} className="reel-snap-item">
              <ReelCard
                reel={r}
                isMine={user?.id === r.author_id}
                muted={muted}
                onToggleMute={() => setMuted((m) => !m)}
                onLike={() => toggleLike(r.id)}
                onChat={() => chatAuthor(r.author_id)}
                onDelete={() => deleteReel(r.id)}
              />
              {(idx + 1) % 3 === 0 && ads.length > 0 && (
                <div style={{ marginTop: 14 }}>
                  <SponsoredAdCard placement="feed_inline" ad={ads[Math.floor(idx / 3) % ads.length]} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {user && (
        <button
          type="button"
          className="fab-create"
          onClick={() => setCreateMode("reel")}
          aria-label="Create reel or post"
          title="Create reel or post"
        >
          <Plus size={26} strokeWidth={2.6} />
        </button>
      )}

      {createMode && (
        <CreateMediaModal
          initialMode={createMode}
          onClose={() => setCreateMode(null)}
          onReelCreated={(created) => {
            setReels((prev) => [created, ...prev]);
            setPostCreatedNotice(false);
            setMsg("Reel uploaded!");
            setTimeout(() => setMsg(""), 2800);
          }}
          onPostCreated={() => {
            setPostCreatedNotice(true);
            setMsg("Post published!");
            setTimeout(() => setMsg(""), 2800);
          }}
        />
      )}
    </AppShell>
  );
}
