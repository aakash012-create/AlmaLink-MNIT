"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { apiRequest, unwrapList } from "@/services/api";

interface NotifRow {
  id: string;
  event_type: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<NotifRow[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    try {
      setItems(unwrapList(await apiRequest<NotifRow[] | { results: NotifRow[] }>("/notifications/")));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load notifications.");
    }
  }, [user]);

  useEffect(() => { load(); }, [load]);

  async function markRead(id: string) {
    try {
      const updated = await apiRequest<NotifRow>(`/notifications/${id}/read/`, { method: "POST" });
      setItems((prev) => prev.map((n) => (n.id === id ? updated : n)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mark read.");
    }
  }

  async function markAllRead() {
    try {
      await apiRequest("/notifications/read-all/", { method: "POST" });
      const now = new Date().toISOString();
      setItems((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: now })));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mark all read.");
    }
  }

  const hasUnread = items.some((n) => !n.read_at);

  return (
    <AppShell>
      <div className="card">
        <div className="row-between" style={{ marginBottom: 10 }}>
          <h2 style={{ margin: 0 }}>Notifications</h2>
          {hasUnread && (
            <button type="button" className="btn btn-sm" onClick={markAllRead}>Mark all read</button>
          )}
        </div>
        {error && <div className="pill pending" style={{ marginBottom: 10 }}>{error}</div>}
        {items.length === 0 ? (
          <p className="muted">No notifications yet. New DMs, group messages, and All MNIT Broadcasts will appear here.</p>
        ) : (
          items.map((n) => (
            <div key={n.id} className="row-between" style={{ padding: "12px 0", borderTop: "1px solid var(--border)" }}>
              <div className="row">
                {!n.read_at && <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--primary)" }} />}
                <div>
                  <strong style={{ fontSize: 13.5 }}>{n.title}</strong>
                  {n.body && <div className="muted">{n.body}</div>}
                </div>
              </div>
              {!n.read_at && (
                <button type="button" className="btn btn-sm" onClick={() => markRead(n.id)}>Mark read</button>
              )}
            </div>
          ))
        )}
      </div>
    </AppShell>
  );
}
