"use client";

import { useCallback, useEffect, useState } from "react";
import { Calendar, MapPin } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { readSwrCache, writeSwrCache } from "@/lib/swrCache";
import type { CampusEvent } from "@/lib/types";
import { apiRequest, unwrapList } from "@/services/api";

export default function EventsPage() {
  const { user } = useAuth();
  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", venue: "OAT, MNIT Jaipur", starts_at: "", capacity: "" });
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    const cacheKey = `almalink_events_${user.id}`;
    const cached = readSwrCache<CampusEvent[]>(cacheKey);
    if (cached) {
      setEvents(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const data = await apiRequest<CampusEvent[] | { results: CampusEvent[] }>("/events/");
      const rows = unwrapList(data);
      setEvents(rows);
      writeSwrCache(cacheKey, rows);
    } catch (err) {
      if (!cached) setError(err instanceof Error ? err.message : "Could not load events.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { load(); }, [load]);

  async function createEvent(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest("/events/", {
        method: "POST",
        body: JSON.stringify({
          title: form.title, description: form.description, venue: form.venue,
          starts_at: new Date(form.starts_at).toISOString(),
          capacity: form.capacity ? Number(form.capacity) : null,
        }),
      });
      setForm({ title: "", description: "", venue: "MNIT Jaipur", starts_at: "", capacity: "" });
      setShowForm(false);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create event.");
    }
  }

  async function rsvp(id: string) {
    try {
      const res = await apiRequest<{ registrations_count: number }>(`/events/${id}/register/`, { method: "POST" });
      setEvents((p) => p.map((x) => (x.id === id ? { ...x, is_registered: true, registrations_count: res.registrations_count } : x)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "RSVP failed.");
    }
  }

  return (
    <AppShell>
      <div className="hero-banner" style={{ minHeight: 174 }}>
        <img className="bg-art" src="/assets/03-web-modules/02-events-oat-banner-1200x320.svg" alt="MNIT Open Air Theatre" />
        <div className="overlay-content">
          <span className="pill">Phase 2 · MNIT Open Air Theatre</span>
          <h2>Campus Events &amp; Reunions</h2>
          <p>Discover and organize chapter meetups, tech circles, inter-hostel sports evenings, and alumni homecomings.</p>
        </div>
      </div>

      <div className="row-between">
        <strong />
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowForm(!showForm)}>
          {showForm ? "Cancel" : "+ Create Event"}
        </button>
      </div>

      {showForm && (
        <form onSubmit={createEvent} className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <input className="input" required placeholder="Event Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <div className="grid-3">
            <input className="input" required placeholder="Venue" value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} />
            <input className="input" required type="datetime-local" value={form.starts_at} onChange={(e) => setForm({ ...form, starts_at: e.target.value })} />
            <input className="input" type="number" min={1} placeholder="Capacity (optional)" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
          </div>
          <textarea className="textarea" rows={2} required placeholder="Event description..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <button type="submit" className="btn btn-primary btn-sm" style={{ alignSelf: "flex-start" }}>Publish Event</button>
        </form>
      )}

      {error && <div className="pill pending" style={{ alignSelf: "flex-start" }}>{error}</div>}

      {loading ? (
        <div className="card muted">Loading events...</div>
      ) : events.length === 0 ? (
        <div className="card muted" style={{ textAlign: "center", padding: 30 }}>No events scheduled yet.</div>
      ) : (
        <div className="grid-2">
          {events.map((ev) => (
            <div key={ev.id} className="card">
              <h3 style={{ margin: "0 0 6px" }}>{ev.title}</h3>
              <div className="row muted" style={{ gap: 6, marginBottom: 4 }}><Calendar size={13} /> {new Date(ev.starts_at).toLocaleString()}</div>
              <div className="row muted" style={{ gap: 6, marginBottom: 8 }}><MapPin size={13} /> {ev.venue}</div>
              <p className="muted" style={{ margin: "0 0 12px" }}>{ev.description}</p>
              <div className="row-between">
                <span className="muted">{ev.registrations_count} registered</span>
                <button type="button" className={`btn btn-sm${ev.is_registered ? "" : " btn-primary"}`} onClick={() => rsvp(ev.id)}>
                  {ev.is_registered ? "Registered ✓" : "RSVP Now"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
