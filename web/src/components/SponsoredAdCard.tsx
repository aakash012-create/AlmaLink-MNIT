"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, Megaphone } from "lucide-react";
import type { AdItem } from "@/lib/types";
import { apiRequest } from "@/services/api";

interface Props {
  placement: "feed_inline" | "chat_list" | "sidebar_rail";
  compact?: boolean;
  ad?: AdItem;
}

export function SponsoredAdCard({ placement, compact = false, ad: propAd }: Props) {
  const [ad, setAd] = useState<AdItem | null>(propAd || null);
  const trackedRef = useRef<string | null>(null);

  useEffect(() => {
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

  useEffect(() => {
    if (!ad || trackedRef.current === ad.id) return;
    trackedRef.current = ad.id;
    apiRequest(`/ads/${ad.id}/impression/`, { method: "POST" }).catch(() => {});
  }, [ad]);

  if (!ad) return null;

  async function handleClick() {
    if (!ad) return;
    try {
      await apiRequest(`/ads/${ad.id}/click/`, { method: "POST" });
    } catch {
      // still navigate
    }
    window.open(ad.target_url, "_blank", "noopener,noreferrer");
  }

  if (compact) {
    return (
      <div
        className="card"
        style={{
          padding: 12,
          border: "1px solid rgba(184,139,74,0.35)",
          background: "linear-gradient(135deg, rgba(250,243,234,0.9), rgba(246,236,224,0.85))",
        }}
      >
        <div className="row-between" style={{ marginBottom: 6 }}>
          <span className="pill" style={{ fontSize: 10, padding: "2px 7px", background: "rgba(184,92,67,0.12)", color: "var(--primary)" }}>
            <Megaphone size={10} /> Sponsored
          </span>
          <span className="muted" style={{ fontSize: 10.5 }}>{ad.sponsor_name}</span>
        </div>
        {ad.image_url && (
          <img
            src={ad.image_url}
            alt={ad.title}
            style={{ width: "100%", height: 112, objectFit: "cover", borderRadius: 8, marginBottom: 8 }}
          />
        )}
        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 3 }}>{ad.title}</div>
        {ad.body && <p className="muted" style={{ margin: "0 0 8px", fontSize: 11.5, lineHeight: 1.35 }}>{ad.body}</p>}
        <button type="button" onClick={handleClick} className="btn btn-primary btn-sm" style={{ width: "100%", justifyContent: "center" }}>
          {ad.cta_label || "Learn More"} <ExternalLink size={11} />
        </button>
      </div>
    );
  }

  return (
    <article
      className="card"
      style={{
        border: "1px solid rgba(184,139,74,0.4)",
        background: "linear-gradient(135deg, rgba(250,243,234,0.95), rgba(246,236,224,0.9))",
      }}
    >
      <div className="row-between" style={{ marginBottom: 10 }}>
        <div className="row">
          <div className="avatar" style={{ background: "rgba(184,92,67,0.14)", color: "var(--primary)" }}>
            <Megaphone size={16} />
          </div>
          <div>
            <strong style={{ fontSize: 14 }}>{ad.sponsor_name}</strong>
            <div className="muted" style={{ fontSize: 11.5 }}>Sponsored · AlmaLink MNIT Ads</div>
          </div>
        </div>
        <span className="pill" style={{ fontSize: 10.5 }}>Ad</span>
      </div>
      {ad.image_url && (
        <img
          src={ad.image_url}
          alt={ad.title}
          style={{ width: "100%", maxHeight: 260, objectFit: "cover", borderRadius: 10, marginBottom: 10 }}
        />
      )}
      <h3 style={{ margin: "0 0 6px", fontSize: 16 }}>{ad.title}</h3>
      {ad.body && <p style={{ margin: "0 0 12px", fontSize: 13.5, lineHeight: 1.45 }}>{ad.body}</p>}
      <button type="button" onClick={handleClick} className="btn btn-primary btn-sm">
        {ad.cta_label || "Learn More"} <ExternalLink size={13} />
      </button>
    </article>
  );
}
