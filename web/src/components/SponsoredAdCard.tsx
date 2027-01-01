"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import type { AdItem } from "@/lib/types";
import { optimizeImageUrl } from "@/lib/mediaUrl";
import { apiRequest } from "@/services/api";

export type AdVariant = "feed" | "rail" | "chat" | "reel";

interface Props {
  placement: "feed_inline" | "chat_list" | "sidebar_rail";
  compact?: boolean;
  variant?: AdVariant;
  ad?: AdItem;
  ads?: AdItem[];
  initialIndex?: number;
  intervalMs?: number;
}

const AD_CACHE_TTL_MS = 5 * 60 * 1000;
const AD_SOFT_REFRESH_MS = 2 * 60 * 1000;
const memoryCache = new Map<string, { list: AdItem[]; ts: number }>();
const inflightRequests = new Map<string, Promise<AdItem[]>>();

function readCachedAds(placement: string): { list: AdItem[]; ts: number } | null {
  const mem = memoryCache.get(placement);
  if (mem && Date.now() - mem.ts < AD_CACHE_TTL_MS) return mem;
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(`almalink_ads_${placement}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { list?: AdItem[]; ts?: number };
    if (Array.isArray(parsed.list) && typeof parsed.ts === "number" && Date.now() - parsed.ts < AD_CACHE_TTL_MS) {
      const entry = { list: parsed.list, ts: parsed.ts };
      memoryCache.set(placement, entry);
      return entry;
    }
  } catch {}
  return null;
}

function writeCachedAds(placement: string, list: AdItem[]) {
  const entry = { list, ts: Date.now() };
  memoryCache.set(placement, entry);
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(`almalink_ads_${placement}`, JSON.stringify(entry));
  } catch {}
}

function fetchAdsDeduplicated(placement: string): Promise<AdItem[]> {
  const existing = inflightRequests.get(placement);
  if (existing) return existing;
  const req = apiRequest<AdItem[]>(`/ads/?placement=${placement}`)
    .then((list) => {
      const safe = Array.isArray(list) ? list : [];
      writeCachedAds(placement, safe);
      return safe;
    })
    .finally(() => {
      inflightRequests.delete(placement);
    });
  inflightRequests.set(placement, req);
  return req;
}

function getDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function getInitials(name: string): string {
  return (name || "AD")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function SponsoredAdCard({
  placement,
  compact = false,
  variant,
  ad: propAd,
  ads: propAds,
  initialIndex = 0,
  intervalMs = 4500,
}: Props) {
  const mode: AdVariant = variant || (compact ? (placement === "chat_list" ? "chat" : "rail") : "feed");

  const [adList, setAdList] = useState<AdItem[]>(() => {
    if (propAds && propAds.length > 0) return propAds;
    if (propAd) return [propAd];
    return readCachedAds(placement)?.list || [];
  });
  const [activeIdx, setActiveIdx] = useState(() => {
    const len = propAds?.length || (propAd ? 1 : readCachedAds(placement)?.list.length || 0);
    return len > 0 ? ((initialIndex % len) + len) % len : 0;
  });
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(false);
  const [failedImgs, setFailedImgs] = useState<Record<string, boolean>>({});
  const rootRef = useRef<HTMLDivElement | null>(null);
  const trackedIdsRef = useRef<Set<string>>(new Set());
  const touchStartXRef = useRef<number | null>(null);

  // Sync props OR read cache immediately & refresh only when stale
  useEffect(() => {
    if (propAds && propAds.length > 0) {
      setAdList(propAds);
      writeCachedAds(placement, propAds);
      setActiveIdx((cur) => (cur < propAds.length ? cur : 0));
      return;
    }
    if (propAd) {
      setAdList([propAd]);
      setActiveIdx(0);
      return;
    }
    let alive = true;
    const cached = readCachedAds(placement);
    if (cached && cached.list.length > 0) {
      setAdList(cached.list);
      setActiveIdx((cur) => (cur < cached.list.length ? cur : 0));
      if (Date.now() - cached.ts < AD_SOFT_REFRESH_MS) return;
    }
    fetchAdsDeduplicated(placement)
      .then((list) => {
        if (alive && list.length > 0) {
          setAdList(list);
          setActiveIdx((cur) => (cur < list.length ? cur : 0));
        }
      })
      .catch(() => {
        // Silently omit ad slot if unreachable
      });
    return () => { alive = false; };
  }, [placement, propAd, propAds]);

  // Preload all slide images in the background so transitions never flash blank
  useEffect(() => {
    if (typeof window === "undefined" || adList.length === 0) return;
    const maxW = mode === "chat" ? 200 : mode === "rail" ? 640 : 1080;
    adList.forEach((item) => {
      if (!item.image_url) return;
      const src = optimizeImageUrl(item.image_url, maxW);
      const img = new window.Image();
      img.decoding = "async";
      img.src = src;
    });
  }, [adList, mode]);

  // Track viewport visibility for impression accuracy & auto-slide throttling
  useEffect(() => {
    const el = rootRef.current;
    if (!el || adList.length === 0) return;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.35 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [adList.length]);

  const currentAd = adList[activeIdx] || adList[0] || null;

  // Per-slide impression tracking (fires once per ad ID when actually visible on screen)
  useEffect(() => {
    if (!inView || !currentAd || trackedIdsRef.current.has(currentAd.id)) return;
    trackedIdsRef.current.add(currentAd.id);
    apiRequest(`/ads/${currentAd.id}/impression/`, { method: "POST" }).catch(() => {});
  }, [inView, currentAd]);

  // Auto-advance carousel when 2+ ads exist
  const hasMultiple = adList.length > 1;
  useEffect(() => {
    if (!hasMultiple || paused || !inView) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      setActiveIdx((i) => (i + 1) % adList.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [hasMultiple, paused, inView, adList.length, intervalMs]);

  const goPrev = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!hasMultiple) return;
    setActiveIdx((i) => (i - 1 + adList.length) % adList.length);
  }, [hasMultiple, adList.length]);

  const goNext = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!hasMultiple) return;
    setActiveIdx((i) => (i + 1) % adList.length);
  }, [hasMultiple, adList.length]);

  function onTouchStart(e: React.TouchEvent) {
    setPaused(true);
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  }

  function onTouchEnd(e: React.TouchEvent) {
    setPaused(false);
    const startX = touchStartXRef.current;
    touchStartXRef.current = null;
    if (startX === null || !hasMultiple) return;
    const endX = e.changedTouches[0]?.clientX ?? startX;
    const delta = endX - startX;
    if (Math.abs(delta) > 36) {
      if (delta < 0) goNext();
      else goPrev();
    }
  }

  function markImgFailed(id: string) {
    setFailedImgs((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  }

  async function handleAdClick(targetAd: AdItem) {
    try {
      await apiRequest(`/ads/${targetAd.id}/click/`, { method: "POST" });
    } catch {
      // still navigate
    }
    window.open(targetAd.target_url, "_blank", "noopener,noreferrer");
  }

  if (adList.length === 0) return null;

  const imgWidth = mode === "chat" ? 200 : mode === "rail" ? 640 : 1080;

  return (
    <div
      ref={rootRef}
      className={`ad-carousel-shell ad-carousel-${mode}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      aria-roledescription={hasMultiple ? "carousel" : undefined}
      aria-label="Sponsored advertisements"
    >
      <div className="ad-carousel-viewport">
        <div
          className="ad-carousel-track"
          style={{ transform: `translateX(-${activeIdx * 100}%)` }}
        >
          {adList.map((ad, idx) => {
            const domain = getDomain(ad.target_url);
            const imageUrl = optimizeImageUrl(ad.image_url, imgWidth);
            const hasImage = Boolean(imageUrl && !failedImgs[ad.id]);
            const cta = ad.cta_label || "Learn More";
            const imgLoad = idx === activeIdx ? "eager" : "lazy";

            if (mode === "reel") {
              return (
                <section key={ad.id} className="ad-carousel-slide ad-reel-slide" aria-label={`Sponsored: ${ad.sponsor_name}`}>
                  {hasImage && (
                    <>
                      <img src={imageUrl} alt="" aria-hidden="true" className="ad-reel-bg-blur" decoding="async" />
                      <div className="ad-reel-media-frame" onClick={() => handleAdClick(ad)}>
                        <img
                          src={imageUrl}
                          alt={ad.title}
                          onError={() => markImgFailed(ad.id)}
                          className="ad-reel-media"
                          loading={imgLoad}
                          decoding="async"
                        />
                      </div>
                    </>
                  )}
                  <div className="ad-reel-scrim" />
                  <div className="ad-reel-overlay">
                    <div className="row" style={{ gap: 10, marginBottom: 10 }}>
                      <div className="ad-avatar-dark">{getInitials(ad.sponsor_name)}</div>
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ fontSize: 15, color: "#fff", display: "block" }}>{ad.sponsor_name}</strong>
                        <span className="ad-reel-badge">
                          <Sparkles size={10} /> Sponsored{domain ? ` · ${domain}` : ""}
                        </span>
                      </div>
                    </div>
                    <h3 style={{ margin: "0 0 6px", fontSize: 20, lineHeight: 1.25, color: "#fff" }}>{ad.title}</h3>
                    {ad.body && (
                      <p style={{ margin: "0 0 14px", fontSize: 13.5, lineHeight: 1.4, color: "rgba(255,255,255,0.88)" }}>
                        {ad.body}
                      </p>
                    )}
                    <button type="button" onClick={() => handleAdClick(ad)} className="ad-reel-cta">
                      <span>{cta}</span>
                      <ArrowUpRight size={17} />
                    </button>
                  </div>
                </section>
              );
            }

            if (mode === "chat") {
              return (
                <section
                  key={ad.id}
                  className="ad-carousel-slide ad-chat-bar"
                  onClick={() => handleAdClick(ad)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === "Enter" && handleAdClick(ad)}
                >
                  {hasImage ? (
                    <img
                      src={imageUrl}
                      alt={ad.title}
                      onError={() => markImgFailed(ad.id)}
                      className="ad-chat-thumb"
                      loading={imgLoad}
                      decoding="async"
                    />
                  ) : (
                    <div className="ad-chat-thumb ad-chat-thumb-fallback">{getInitials(ad.sponsor_name)}</div>
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="row" style={{ gap: 6, marginBottom: 2 }}>
                      <span className="ad-chip">Ad</span>
                      <span className="muted" style={{ fontSize: 10.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {ad.sponsor_name}
                      </span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 12.5, color: "var(--ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {ad.title}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="ad-mini-cta"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleAdClick(ad);
                    }}
                  >
                    {cta} <ArrowUpRight size={12} />
                  </button>
                </section>
              );
            }

            if (mode === "rail") {
              return (
                <article key={ad.id} className="ad-carousel-slide ad-rail-card">
                  {hasImage && (
                    <div className="ad-rail-media-wrap" onClick={() => handleAdClick(ad)}>
                      <img
                        src={imageUrl}
                        alt={ad.title}
                        onError={() => markImgFailed(ad.id)}
                        className="ad-rail-media"
                        loading={imgLoad}
                        decoding="async"
                      />
                      <span className="ad-media-badge">Sponsored</span>
                    </div>
                  )}
                  <div style={{ padding: 12 }}>
                    <div className="row-between" style={{ marginBottom: 4 }}>
                      <div className="row" style={{ gap: 6, minWidth: 0 }}>
                        <div className="ad-avatar-sm">{getInitials(ad.sponsor_name)}</div>
                        <span style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {ad.sponsor_name}
                        </span>
                      </div>
                      {!hasImage && <span className="ad-chip">Sponsored</span>}
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 13.5, lineHeight: 1.3, marginBottom: 3, color: "var(--ink)" }}>
                      {ad.title}
                    </div>
                    {ad.body && (
                      <p className="muted" style={{ margin: "0 0 9px", fontSize: 11.8, lineHeight: 1.38 }}>
                        {ad.body}
                      </p>
                    )}
                    <button type="button" onClick={() => handleAdClick(ad)} className="btn btn-primary btn-sm" style={{ width: "100%", justifyContent: "center" }}>
                      {cta} <ArrowUpRight size={13} />
                    </button>
                  </div>
                </article>
              );
            }

            return (
              <article key={ad.id} className="ad-carousel-slide ad-feed-card">
                <div className="ig-post-header">
                  <div className="row" style={{ gap: 10, minWidth: 0 }}>
                    <div className="ad-avatar">{getInitials(ad.sponsor_name)}</div>
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: 14, display: "block", color: "var(--ink)" }}>{ad.sponsor_name}</strong>
                      <div className="muted" style={{ fontSize: 11.5 }}>
                        Sponsored{domain ? ` · ${domain}` : ""}
                      </div>
                    </div>
                  </div>
                  <span className="ad-chip">Sponsored</span>
                </div>

                {hasImage && (
                  <div className="ad-feed-media-wrap" onClick={() => handleAdClick(ad)}>
                    <img
                      src={imageUrl}
                      alt={ad.title}
                      onError={() => markImgFailed(ad.id)}
                      className="ad-feed-media"
                      loading={imgLoad}
                      decoding="async"
                    />
                  </div>
                )}

                <div className="ad-feed-cta-strip" onClick={() => handleAdClick(ad)}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    {domain && <div className="muted" style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.04em" }}>{domain}</div>}
                    <div style={{ fontWeight: 700, fontSize: 15, color: "var(--ink)", lineHeight: 1.28 }}>{ad.title}</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleAdClick(ad);
                    }}
                  >
                    {cta} <ArrowUpRight size={14} />
                  </button>
                </div>

                {ad.body && (
                  <p style={{ margin: 0, padding: "10px 14px 14px", fontSize: 13.5, lineHeight: 1.45, color: "var(--ink)" }}>
                    <strong style={{ marginRight: 6 }}>{ad.sponsor_name}</strong>
                    {ad.body}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      </div>

      {hasMultiple && mode !== "chat" && (
        <>
          <button
            type="button"
            className="ad-carousel-arrow prev"
            onClick={goPrev}
            aria-label="Previous ad"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="ad-carousel-arrow next"
            onClick={goNext}
            aria-label="Next ad"
          >
            <ChevronRight size={16} />
          </button>
        </>
      )}

      {hasMultiple && (
        <div className={`ad-carousel-dots${mode === "reel" ? " on-dark" : mode === "chat" ? " slim" : ""}`}>
          {adList.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              className={`ad-carousel-dot${idx === activeIdx ? " active" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                setActiveIdx(idx);
              }}
              aria-label={`Show ad ${idx + 1} of ${adList.length}`}
              aria-current={idx === activeIdx ? "true" : undefined}
            />
          ))}
        </div>
      )}
    </div>
  );
}
