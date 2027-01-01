"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen, Car, Check, Clock, Coffee, Dumbbell, MapPin, MessageSquare,
  Plus, Sparkles, Trash2, X,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { useAuth } from "@/components/AuthContext";
import type { CampusPingItem, ConversationItem, PingCategory } from "@/lib/types";
import { apiRequest } from "@/services/api";

const CATEGORIES: { id: PingCategory | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "hangout", label: "Hangout" },
  { id: "ride", label: "Ride-Share" },
  { id: "study", label: "Study" },
  { id: "sports", label: "Sports" },
  { id: "canteen", label: "Canteen" },
];

function CategoryBadge({ category }: { category: PingCategory }) {
  const meta: Record<PingCategory, { label: string; icon: React.ReactNode }> = {
    hangout: { label: "Hangout", icon: <Sparkles size={11} /> },
    ride: { label: "Ride-Share", icon: <Car size={11} /> },
    study: { label: "Study", icon: <BookOpen size={11} /> },
    sports: { label: "Sports", icon: <Dumbbell size={11} /> },
    canteen: { label: "Canteen", icon: <Coffee size={11} /> },
  };
  const m = meta[category] || meta.hangout;
  return (
    <span className="pill tag" style={{ fontSize: 10.5, gap: 4, display: "inline-flex", alignItems: "center" }}>
      {m.icon} {m.label}
    </span>
  );
}

export function CampusPingsBar({
  onToast,
  refreshSignal = 0,
  onOpenCreate,
}: {
  onToast?: (msg: string) => void;
  refreshSignal?: number;
  onOpenCreate: () => void;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const [pings, setPings] = useState<CampusPingItem[]>([]);
  const [cat, setCat] = useState<PingCategory | "all">("all");

  const loadPings = useCallback(async () => {
    if (!user) return;
    try {
      const qs = cat !== "all" ? `?category=${cat}` : "";
      const data = await apiRequest<CampusPingItem[]>(`/pings/${qs}`);
      setPings(Array.isArray(data) ? data : []);
    } catch {}
  }, [user, cat]);

  useEffect(() => {
    loadPings();
  }, [loadPings, refreshSignal]);

  async function toggleJoin(ping: CampusPingItem) {
    const prev = ping;
    const optimisticJoin = !ping.is_joined;
    setPings((list) =>
      list.map((p) =>
        p.id === ping.id
          ? {
              ...p,
              is_joined: optimisticJoin,
              joined_count: Math.max(0, p.joined_count + (optimisticJoin ? 1 : -1)),
            }
          : p
      )
    );
    try {
      const updated = await apiRequest<CampusPingItem>(`/pings/${ping.id}/join/`, { method: "POST" });
      setPings((list) => list.map((p) => (p.id === updated.id ? updated : p)));
      onToast?.(updated.is_joined ? "You're in! Host notified." : "Left ping.");
    } catch (err) {
      setPings((list) => list.map((p) => (p.id === prev.id ? prev : p)));
      onToast?.(err instanceof Error ? err.message : "Could not update ping.");
    }
  }

  async function messageHost(authorId: string) {
    try {
      const conv = await apiRequest<ConversationItem>("/conversations/", {
        method: "POST",
        body: JSON.stringify({ recipient_id: authorId }),
      });
      router.push(`/messages?chat=${conv.id}`);
    } catch {}
  }

  async function deletePing(id: string) {
    try {
      await apiRequest(`/pings/${id}/`, { method: "DELETE" });
      setPings((list) => list.filter((p) => p.id !== id));
      onToast?.("Ping removed.");
    } catch {}
  }

  return (
    <div className="card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
        <div className="row" style={{ gap: 6 }}>
          <Sparkles size={15} color="var(--primary)" />
          <strong style={{ fontSize: 13.5 }}>Live Campus Pings & Ride-Share</strong>
        </div>
        <button type="button" className="btn btn-sm" onClick={onOpenCreate}>
          <Plus size={13} /> Ping
        </button>
      </div>

      {pings.length > 0 && (
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCat(c.id)}
              className={`btn btn-sm${cat === c.id ? " btn-primary" : ""}`}
              style={{ fontSize: 11.5, padding: "4px 9px" }}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}

      {pings.length === 0 ? (
        <div className="muted" style={{ fontSize: 12.5 }}>
          No active hangout or ride-share pings yet. Start one — e.g. <em>&ldquo;Cab to Airport 5 PM&rdquo;</em> or <em>&ldquo;Chai at Canteen&rdquo;</em>!
        </div>
      ) : (
        <div className="pings-strip">
          {pings.map((p) => {
            const isHost = p.author_id === user?.id;
            const spotsLeft = p.max_people ? Math.max(0, p.max_people - p.joined_count) : null;
            return (
              <div key={p.id} className="ping-card">
                <div className="row-between" style={{ gap: 6 }}>
                  <CategoryBadge category={p.category} />
                  {isHost && (
                    <button
                      type="button"
                      onClick={() => deletePing(p.id)}
                      aria-label="Delete ping"
                      style={{ border: 0, background: "transparent", color: "var(--muted)", cursor: "pointer", padding: 2 }}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>

                <strong style={{ fontSize: 14, lineHeight: 1.28 }}>{p.title}</strong>

                <div className="muted" style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 3 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <MapPin size={11} /> {p.location}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <Clock size={11} /> {p.when_label}
                    {spotsLeft !== null && ` · ${spotsLeft === 0 ? "Full" : `${spotsLeft} left`}`}
                  </span>
                </div>

                {p.note && <div style={{ fontSize: 12, color: "var(--ink)", opacity: 0.88 }}>{p.note}</div>}

                <div className="row-between" style={{ gap: 6, marginTop: "auto", paddingTop: 4 }}>
                  <div className="row" style={{ gap: 6, minWidth: 0 }}>
                    <div className="avatar-stack">
                      <Avatar name={p.author_name} src={p.author_avatar_url} size={22} round />
                      {p.participants.slice(0, 3).map((pt) => (
                        <Avatar key={pt.user_id} name={pt.display_name} src={pt.avatar_url} size={22} round />
                      ))}
                    </div>
                    <span className="muted" style={{ fontSize: 11.5 }}>{p.joined_count} in</span>
                  </div>

                  <div className="row" style={{ gap: 4 }}>
                    {!isHost && (
                      <>
                        <button
                          type="button"
                          className={`btn btn-sm${p.is_joined ? " btn-primary" : ""}`}
                          disabled={!p.is_joined && p.is_full}
                          onClick={() => toggleJoin(p)}
                          style={{ padding: "4px 9px", fontSize: 11.5 }}
                        >
                          {p.is_joined ? <><Check size={12} /> In</> : p.is_full ? "Full" : "I'm In"}
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => messageHost(p.author_id)}
                          aria-label="Message host"
                          title="Message host"
                          style={{ padding: "4px 6px" }}
                        >
                          <MessageSquare size={13} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function CreatePingModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (ping: CampusPingItem) => void;
}) {
  const [category, setCategory] = useState<PingCategory>("hangout");
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [whenLabel, setWhenLabel] = useState("In 15 mins");
  const [maxPeople, setMaxPeople] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !location.trim()) {
      setError("Title and location/route are required.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const created = await apiRequest<CampusPingItem>("/pings/", {
        method: "POST",
        body: JSON.stringify({
          category,
          title: title.trim(),
          location: location.trim(),
          when_label: whenLabel.trim() || "Right now",
          max_people: maxPeople ? Number(maxPeople) : null,
          note: note.trim(),
        }),
      });
      onCreated(created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create ping.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="ig-modal-backdrop" onClick={onClose}>
      <form className="ig-modal-card" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="ig-modal-header">
          <strong>Drop a Campus Ping</strong>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={15} />
          </button>
        </div>
        <div className="ig-modal-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            {CATEGORIES.filter((c) => c.id !== "all").map((c) => (
              <button
                key={c.id}
                type="button"
                className={`btn btn-sm${category === c.id ? " btn-primary" : ""}`}
                onClick={() => setCategory(c.id as PingCategory)}
              >
                {c.label}
              </button>
            ))}
          </div>
          <input
            className="input"
            placeholder={category === "ride" ? "e.g. Cab to Airport (2 seats)" : "e.g. Evening badminton / Chai break"}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            autoFocus
          />
          <input
            className="input"
            placeholder={category === "ride" ? "Route (e.g. Main Gate → Airport T2)" : "Spot (e.g. OAT, Canteen, VLTC)"}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            maxLength={120}
          />
          <div className="grid-2">
            <input
              className="input"
              placeholder="When (e.g. Today 5:30 PM)"
              value={whenLabel}
              onChange={(e) => setWhenLabel(e.target.value)}
              maxLength={80}
            />
            <input
              className="input"
              type="number"
              min={1}
              max={50}
              placeholder="Max spots (optional)"
              value={maxPeople}
              onChange={(e) => setMaxPeople(e.target.value)}
            />
          </div>
          <input
            className="input"
            placeholder="Quick note (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={280}
          />
          {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "Posting..." : "Post Live Ping"}
          </button>
        </div>
      </form>
    </div>
  );
}
