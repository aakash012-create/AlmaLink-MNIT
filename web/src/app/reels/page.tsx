"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, ChevronDown, ChevronUp, Film, Heart, MapPin, MessageCircle,
  Play, Plus, Trash2, Volume2, VolumeX,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { CreateMediaModal, type CreateMode } from "@/components/CreateMediaModal";
import { SponsoredAdCard } from "@/components/SponsoredAdCard";
import type { AdItem, ConversationItem, ReelItem } from "@/lib/types";
import { optimizeVideoUrl } from "@/lib/mediaUrl";
import { apiRequest, unwrapList } from "@/services/api";

type SlideItem =
  | { kind: "reel"; key: string; reel: ReelItem }
  | { kind: "ad"; key: string; ad: AdItem };

function ReelCard({
  reel,
  isMine,
  isActive,
  muted,
  onToggleMute,
  onLike,
  onChat,
  onDelete,
}: {
  reel: ReelItem;
  isMine: boolean;
  isActive: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onLike: () => void;
  onChat: () => void;
  onDelete: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [paused, setPaused] = useState(false);
  const [broken, setBroken] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [heartBurst, setHeartBurst] = useState(false);
  const lastTapRef = useRef<number>(0);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || broken) return;
    if (isActive) {
      vid.currentTime = 0;
      vid.play().then(() => setPaused(false)).catch(() => setPaused(true));
    } else {
      vid.pause();
      setPaused(true);
      setProgressPct(0);
    }
  }, [isActive, broken, reel.playback_url]);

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
    <div className="reel-slide">
      {broken ? (
        <div className="reel-fallback">
          <Film size={38} style={{ opacity: 0.72 }} />
          <strong>Video unavailable</strong>
          <p style={{ margin: 0, fontSize: 12.5, opacity: 0.8, maxWidth: 260 }}>
            Upload using Cloudinary or a direct HTTPS video URL (<code>web/public/reels/</code>) so videos never disappear on server restart.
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
          src={optimizeVideoUrl(reel.playback_url)}
          playsInline
          loop
          muted={muted}
          preload="auto"
          onClick={handleTap}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            if (v.duration > 0) setProgressPct((v.currentTime / v.duration) * 100);
          }}
          onError={() => setBroken(true)}
          className="reel-video"
        />
      )}

      {!broken && paused && isActive && (
        <button type="button" onClick={handleTap} className="reel-center-play" aria-label="Play video">
          <Play size={34} fill="#fff" color="#fff" />
        </button>
      )}

      {heartBurst && (
        <div className="reel-heart-burst" aria-hidden="true">
          <Heart size={88} fill="#EF4444" color="#FFFFFF" />
        </div>
      )}

      {/* Clean Instagram-style right action rail */}
      <div className="reel-actions">
        <button type="button" className="reel-action-btn" onClick={onLike} aria-label="Like">
          <Heart size={29} strokeWidth={2} fill={reel.is_liked ? "#EF4444" : "none"} color={reel.is_liked ? "#EF4444" : "#fff"} />
          <span>{reel.likes_count}</span>
        </button>
        {!isMine && (
          <button type="button" className="reel-action-btn" onClick={onChat} aria-label="Message creator">
            <MessageCircle size={28} strokeWidth={2} color="#fff" />
            <span>Chat</span>
          </button>
        )}
        <button type="button" className="reel-action-btn" onClick={onToggleMute} aria-label={muted ? "Unmute" : "Mute"}>
          {muted ? <VolumeX size={26} color="#fff" /> : <Volume2 size={26} color="#fff" />}
        </button>
        {isMine && (
          <button type="button" className="reel-action-btn" onClick={onDelete} aria-label="Delete">
            <Trash2 size={24} color="#fff" />
          </button>
        )}
      </div>

      {/* Bottom-left creator & caption */}
      <div className="reel-overlay-bottom">
        <div className="row" style={{ gap: 9, marginBottom: 6 }}>
          <div
            className="avatar"
            style={{ width: 34, height: 34, borderRadius: "50%", background: "var(--primary)", color: "var(--primary-ink)", fontSize: 13, border: "1.5px solid rgba(255,255,255,0.85)" }}
          >
            {(reel.author_name || "M").slice(0, 1).toUpperCase()}
          </div>
          <div>
            <strong style={{ fontSize: 14.5, color: "#fff", textShadow: "0 1px 6px rgba(0,0,0,0.6)" }}>
              {reel.author_name}
            </strong>
            <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.85)", display: "flex", alignItems: "center", gap: 4 }}>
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
          <p style={{ margin: 0, fontSize: 13.5, color: "#fff", lineHeight: 1.38, textShadow: "0 1px 6px rgba(0,0,0,0.6)" }}>
            {reel.caption}
          </p>
        )}
      </div>

      {!broken && (
        <div className="reel-progress-track">
          <div className="reel-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      )}
    </div>
  );
}

export default function ReelsPage() {
  const { user } = useAuth();
  const router = useRouter();
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [reels, setReels] = useState<ReelItem[]>([]);
  const [ads, setAds] = useState<AdItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [createMode, setCreateMode] = useState<CreateMode | null>(null);
  const [msg, setMsg] = useState("");
  const [postCreatedNotice, setPostCreatedNotice] = useState(false);
  const [error, setError] = useState("");

  // Lock body scroll on mobile while full-screen Reels stage is mounted
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 820px)");
    const syncLock = () => {
      document.body.style.overflow = mq.matches ? "hidden" : "";
    };
    syncLock();
    mq.addEventListener("change", syncLock);
    return () => {
      document.body.style.overflow = "";
      mq.removeEventListener("change", syncLock);
    };
  }, []);

  const loadReels = useCallback(async () => {
    if (!user) return;
    const cacheKey = `almalink_reels_${user.id}`;
    let hadCache = false;
    try {
      const raw = sessionStorage.getItem(cacheKey);
      if (raw) {
        const cached = JSON.parse(raw) as { reels: ReelItem[]; ads: AdItem[] };
        if (Array.isArray(cached.reels) && cached.reels.length > 0) {
          setReels(cached.reels);
          setAds(Array.isArray(cached.ads) ? cached.ads : []);
          setLoading(false);
          hadCache = true;
        }
      }
    } catch {}
    if (!hadCache) setLoading(true);
    try {
      const [rRes, aRes] = await Promise.all([
        apiRequest<ReelItem[] | { results: ReelItem[] }>("/reels/"),
        apiRequest<AdItem[]>("/ads/?placement=feed_inline").catch(() => []),
      ]);
      const nextReels = unwrapList(rRes);
      const nextAds = Array.isArray(aRes) ? aRes : [];
      setReels(nextReels);
      setAds(nextAds);
      try { sessionStorage.setItem(cacheKey, JSON.stringify({ reels: nextReels, ads: nextAds })); } catch {}
    } catch (err) {
      if (!hadCache) setError(err instanceof Error ? err.message : "Could not load reels.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { loadReels(); }, [loadReels]);

  const slides = useMemo<SlideItem[]>(() => {
    const list: SlideItem[] = [];
    reels.forEach((r, idx) => {
      list.push({ kind: "reel", key: `reel-${r.id}`, reel: r });
      if ((idx + 1) % 3 === 0 && ads.length > 0) {
        const ad = ads[Math.floor(idx / 3) % ads.length];
        list.push({ kind: "ad", key: `ad-${r.id}-${ad.id}`, ad });
      }
    });
    return list;
  }, [reels, ads]);

  const goToSlide = useCallback((idx: number) => {
    const scroller = scrollerRef.current;
    if (!scroller || slides.length === 0) return;
    const clamped = Math.max(0, Math.min(slides.length - 1, idx));
    scroller.scrollTo({ top: clamped * scroller.clientHeight, behavior: "smooth" });
  }, [slides.length]);

  // Track active slide accurately via scroll position inside the mandatory snap container
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const h = scroller.clientHeight;
        if (h <= 0) return;
        const idx = Math.round(scroller.scrollTop / h);
        setActiveIndex(Math.max(0, Math.min(slides.length - 1, idx)));
      });
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      scroller.removeEventListener("scroll", onScroll);
    };
  }, [slides.length]);

  // Desktop keyboard navigation (ArrowDown / ArrowUp / M)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (createMode) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowDown" || e.key === "j") {
        e.preventDefault();
        goToSlide(activeIndex + 1);
      } else if (e.key === "ArrowUp" || e.key === "k") {
        e.preventDefault();
        goToSlide(activeIndex - 1);
      } else if (e.key === "m" || e.key === "M") {
        setMuted((m) => !m);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeIndex, createMode, goToSlide]);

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
      <div className="reels-desktop-wrap">
        <div className="reels-stage">
          {/* Minimal floating Instagram-style Reels header */}
          <div className="reels-topbar">
            <div className="row" style={{ gap: 10 }}>
              <Link href="/messages" className="reels-top-btn" aria-label="Back to chats">
                <ArrowLeft size={19} />
              </Link>
              <strong style={{ color: "#fff", fontSize: 18, letterSpacing: "-0.02em", textShadow: "0 2px 8px rgba(0,0,0,0.65)" }}>
                Reels
              </strong>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <button
                type="button"
                className="reels-top-btn"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? "Unmute" : "Mute"}
              >
                {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>
              <button
                type="button"
                className="reels-top-btn"
                onClick={() => setCreateMode("reel")}
                aria-label="Create reel or post"
                title="Create reel or post"
              >
                <Plus size={22} />
              </button>
            </div>
          </div>

          {msg && <div className="pill verified reel-toast">{msg}</div>}
          {postCreatedNotice && (
            <div className="reel-toast row" style={{ gap: 6, top: "calc(102px + env(safe-area-inset-top, 0px))" }}>
              <Link href="/feed" className="btn btn-sm btn-primary">View Post in Feed</Link>
            </div>
          )}
          {error && <div className="pill pending reel-toast">{error}</div>}

          {loading ? (
            <div className="reel-fallback">
              <Film size={32} style={{ opacity: 0.7 }} />
              <span>Loading reels...</span>
            </div>
          ) : slides.length === 0 ? (
            <div className="reel-fallback">
              <Film size={38} style={{ opacity: 0.72 }} />
              <strong>No reels yet</strong>
              <p style={{ margin: 0, fontSize: 13, opacity: 0.8 }}>
                Tap <strong>+</strong> at the top right to upload your first reel.
              </p>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreateMode("reel")} style={{ marginTop: 8 }}>
                <Plus size={15} /> Create Reel
              </button>
            </div>
          ) : (
            <div ref={scrollerRef} className="reels-scroller">
              {slides.map((item, idx) => (
                <div key={item.key} className="reel-snap-item">
                  {item.kind === "reel" ? (
                    <ReelCard
                      reel={item.reel}
                      isMine={user?.id === item.reel.author_id}
                      isActive={idx === activeIndex}
                      muted={muted}
                      onToggleMute={() => setMuted((m) => !m)}
                      onLike={() => toggleLike(item.reel.id)}
                      onChat={() => chatAuthor(item.reel.author_id)}
                      onDelete={() => deleteReel(item.reel.id)}
                    />
                  ) : (
                    <div className="reel-ad-slide">
                      <SponsoredAdCard placement="feed_inline" variant="reel" ad={item.ad} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Desktop Up/Down navigation arrows (like Instagram Web Reels) */}
        {slides.length > 1 && (
          <div className="reels-nav-arrows" aria-label="Reel navigation">
            <button
              type="button"
              className="reels-arrow-btn"
              disabled={activeIndex <= 0}
              onClick={() => goToSlide(activeIndex - 1)}
              aria-label="Previous reel"
            >
              <ChevronUp size={22} />
            </button>
            <button
              type="button"
              className="reels-arrow-btn"
              disabled={activeIndex >= slides.length - 1}
              onClick={() => goToSlide(activeIndex + 1)}
              aria-label="Next reel"
            >
              <ChevronDown size={22} />
            </button>
          </div>
        )}
      </div>

      {createMode && (
        <CreateMediaModal
          initialMode={createMode}
          onClose={() => setCreateMode(null)}
          onReelCreated={(created) => {
            setReels((prev) => [created, ...prev]);
            setActiveIndex(0);
            scrollerRef.current?.scrollTo({ top: 0 });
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
