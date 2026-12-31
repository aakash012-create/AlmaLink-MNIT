"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Sparkles } from "lucide-react";
import type { AdItem } from "@/lib/types";
import { optimizeImageUrl } from "@/lib/mediaUrl";
import { apiRequest } from "@/services/api";

export type AdVariant = "feed" | "rail" | "chat" | "reel";

interface Props {
  placement: "feed_inline" | "chat_list" | "sidebar_rail";
  compact?: boolean;
  variant?: AdVariant;
  ad?: AdItem;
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

export function SponsoredAdCard({ placement, compact = false, variant, ad: propAd }: Props) {
  const mode: AdVariant = variant || (compact ? (placement === "chat_list" ? "chat" : "rail") : "feed");
  const [ad, setAd] = useState<AdItem | null>(propAd || null);
  const [imgFailed, setImgFailed] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const trackedRef = useRef<string | null>(null);

  useEffect(() => {
    setImgFailed(false);
    if (propAd) {
      setAd(propAd);
      return;
    }
    let alive = true;
    apiRequest<AdItem[]>(`/ads/?placement=${placement}`)
      .then((list) => {
        if (alive && Array.isArray(list) && list.length > 0) {
          setAd(list[0]);
        }
      })
      .catch(() => {
        // Silently omit ad slot if unreachable
      });
    return () => { alive = false; };
  }, [placement, propAd]);

  // Viewability-based impression tracking (fires once ad is actually visible in viewport)
  useEffect(() => {
    const el = cardRef.current;
    if (!ad || !el || trackedRef.current === ad.id) return;
    if (typeof IntersectionObserver === "undefined") {
      trackedRef.current = ad.id;
      apiRequest(`/ads/${ad.id}/impression/`, { method: "POST" }).catch(() => {});
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && trackedRef.current !== ad.id) {
          trackedRef.current = ad.id;
          apiRequest(`/ads/${ad.id}/impression/`, { method: "POST" }).catch(() => {});
          io.disconnect();
        }
      },
      { threshold: 0.4 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ad]);

  if (!ad) return null;

  const domain = getDomain(ad.target_url);
  const imageUrl = optimizeImageUrl(ad.image_url, 1080);
  const hasImage = Boolean(imageUrl && !imgFailed);
  const cta = ad.cta_label || "Learn More";

  async function handleClick() {
    if (!ad) return;
    try {
      await apiRequest(`/ads/${ad.id}/click/`, { method: "POST" });
    } catch {
      // still navigate
    }
    window.open(ad.target_url, "_blank", "noopener,noreferrer");
  }

  // 1. Full-screen Instagram Reels native ad slide
  if (mode === "reel") {
    return (
      <section ref={cardRef} className="ad-reel-slide" aria-label={`Sponsored: ${ad.sponsor_name}`}>
        {hasImage && (
          <>
            <img src={imageUrl} alt="" aria-hidden="true" className="ad-reel-bg-blur" />
            <div className="ad-reel-media-frame" onClick={handleClick}>
              <img
                src={imageUrl}
                alt={ad.title}
                onError={() => setImgFailed(true)}
                className="ad-reel-media"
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
          <button type="button" onClick={handleClick} className="ad-reel-cta">
            <span>{cta}</span>
            <ArrowUpRight size={17} />
          </button>
        </div>
      </section>
    );
  }

  // 2. Slim WhatsApp-style horizontal chat list ad banner
  if (mode === "chat") {
    return (
      <section ref={cardRef} className="ad-chat-bar" onClick={handleClick} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && handleClick()}>
        {hasImage ? (
          <img
            src={imageUrl}
            alt={ad.title}
            onError={() => setImgFailed(true)}
            className="ad-chat-thumb"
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
            void handleClick();
          }}
        >
          {cta} <ArrowUpRight size={12} />
        </button>
      </section>
    );
  }

  // 3. Desktop Right Rail compact card
  if (mode === "rail") {
    return (
      <article ref={cardRef} className="ad-rail-card">
        {hasImage && (
          <div className="ad-rail-media-wrap" onClick={handleClick}>
            <img
              src={imageUrl}
              alt={ad.title}
              onError={() => setImgFailed(true)}
              className="ad-rail-media"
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
          <button type="button" onClick={handleClick} className="btn btn-primary btn-sm" style={{ width: "100%", justifyContent: "center" }}>
            {cta} <ArrowUpRight size={13} />
          </button>
        </div>
      </article>
    );
  }

  // 4. Native Instagram / Facebook-style Campus Feed sponsored post
  return (
    <article ref={cardRef} className="ad-feed-card">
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
        <div className="ad-feed-media-wrap" onClick={handleClick}>
          <img
            src={imageUrl}
            alt={ad.title}
            onError={() => setImgFailed(true)}
            className="ad-feed-media"
            loading="lazy"
          />
        </div>
      )}

      <div className="ad-feed-cta-strip" onClick={handleClick}>
        <div style={{ minWidth: 0, flex: 1 }}>
          {domain && <div className="muted" style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.04em" }}>{domain}</div>}
          <div style={{ fontWeight: 700, fontSize: 15, color: "var(--ink)", lineHeight: 1.28 }}>{ad.title}</div>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={(e) => {
            e.stopPropagation();
            void handleClick();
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
}
