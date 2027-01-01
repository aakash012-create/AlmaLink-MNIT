"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, BellRing, Send } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import {
  type PhoneNotifPermission,
  getPhoneNotificationPermission,
  isIosDevice,
  isNativeAndroidNotifications,
  isStandalonePwa,
  notifyBadgeUpdated,
  registerNotificationServiceWorker,
  requestPhoneNotificationPermission,
  showPhoneNotification,
} from "@/lib/phoneNotifications";
import { readSwrCache, writeSwrCache } from "@/lib/swrCache";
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
  const [perm, setPerm] = useState<PhoneNotifPermission>("default");
  const [statusNote, setStatusNote] = useState("");
  const [isNative, setIsNative] = useState(false);
  const [needsIosInstall, setNeedsIosInstall] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    const cacheKey = `almalink_notifs_${user.id}`;
    const cached = readSwrCache<NotifRow[]>(cacheKey, 2 * 60 * 1000);
    if (cached) setItems(cached);
    try {
      const rows = unwrapList(await apiRequest<NotifRow[] | { results: NotifRow[] }>("/notifications/"));
      setItems(rows);
      writeSwrCache(cacheKey, rows);
    } catch (err) {
      if (!cached) setError(err instanceof Error ? err.message : "Could not load notifications.");
    }
  }, [user]);

  useEffect(() => {
    load();
    const native = isNativeAndroidNotifications();
    setIsNative(native);
    setNeedsIosInstall(!native && isIosDevice() && !isStandalonePwa());
    setPerm(getPhoneNotificationPermission());
    void registerNotificationServiceWorker();
  }, [load]);

  async function enablePhoneNotifs() {
    setError("");
    setStatusNote("");
    const result = await requestPhoneNotificationPermission();
    setPerm(result);
    if (result === "granted") {
      setStatusNote("Phone notifications enabled! Tap Send Test to try it.");
    } else if (result === "denied") {
      setError("Notifications are blocked in your phone/browser settings. Allow them for LinkUp MNIT to receive alerts.");
    } else if (result === "unsupported") {
      setError("Your browser does not support system notifications.");
    } else {
      setStatusNote("If Android asked for permission, tap Allow and then tap Refresh / Send Test.");
    }
  }

  function sendTest() {
    setError("");
    const ok = showPhoneNotification(
      "LinkUp MNIT",
      "Phone notifications are working! You will get alerts for new messages & broadcasts.",
      "/messages"
    );
    if (ok) {
      setStatusNote("Test notification sent! Check your phone notification bar.");
      setPerm(getPhoneNotificationPermission());
    } else {
      setError("Could not show notification. Check notification permission on your phone.");
    }
  }

  async function markRead(id: string) {
    try {
      const updated = await apiRequest<NotifRow>(`/notifications/${id}/read/`, { method: "POST" });
      setItems((prev) => prev.map((n) => (n.id === id ? updated : n)));
      notifyBadgeUpdated(user?.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mark read.");
    }
  }

  async function markAllRead() {
    try {
      await apiRequest("/notifications/read-all/", { method: "POST" });
      const now = new Date().toISOString();
      setItems((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: now })));
      notifyBadgeUpdated(user?.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mark all read.");
    }
  }

  const hasUnread = items.some((n) => !n.read_at);

  return (
    <AppShell>
      <div className="card">
        <div className="row-between" style={{ gap: 10 }}>
          <div className="row" style={{ gap: 10 }}>
            <div
              className="avatar"
              style={{
                background: perm === "granted" ? "var(--success-soft)" : "var(--primary-soft)",
                color: perm === "granted" ? "var(--success-ink)" : "var(--primary)",
              }}
            >
              {perm === "granted" ? <BellRing size={18} /> : <Bell size={18} />}
            </div>
            <div>
              <div className="row" style={{ gap: 6 }}>
                <strong style={{ fontSize: 14.5 }}>Phone Notifications</strong>
                <span className={`pill${perm === "granted" ? " verified" : perm === "denied" ? " pending" : " tag"}`}>
                  {perm === "granted" ? "Enabled" : perm === "denied" ? "Blocked" : perm === "unsupported" ? "Unavailable" : "Off"}
                </span>
              </div>
              <div className="muted" style={{ fontSize: 12 }}>
                {isNative
                  ? "Get Android status-bar alerts with sound for new DMs, groups, voice notes, and broadcasts."
                  : "Get phone & browser alerts for new DMs, groups, voice notes, and broadcasts while LinkUp is open."}
              </div>
            </div>
          </div>
          <div className="row" style={{ gap: 6 }}>
            {perm !== "granted" && perm !== "unsupported" && (
              <button type="button" className="btn btn-primary btn-sm" onClick={enablePhoneNotifs}>
                <Bell size={13} /> Enable
              </button>
            )}
            {perm === "granted" && (
              <button type="button" className="btn btn-primary btn-sm" onClick={sendTest}>
                <Send size={13} /> Send Test
              </button>
            )}
          </div>
        </div>
        {statusNote && (
          <div style={{ marginTop: 8, fontSize: 12, color: "var(--success-ink)" }}>{statusNote}</div>
        )}
        {needsIosInstall && (
          <div style={{ marginTop: 8, padding: "8px 10px", borderRadius: 10, background: "var(--info-soft)", color: "var(--info-ink)", fontSize: 12 }}>
            <strong>iPhone / iPad setup:</strong> Tap Safari&apos;s <strong>Share</strong> button → <strong>Add to Home Screen</strong>, open LinkUp from your Home Screen icon, then tap <strong>Enable</strong> here to get iOS notifications.
          </div>
        )}
        {!needsIosInstall && perm === "unsupported" && (
          <div style={{ marginTop: 8, padding: "8px 10px", borderRadius: 10, background: "var(--warning-soft)", color: "var(--warning-ink)", fontSize: 12 }}>
            If you are inside the <strong>LinkUp Android app</strong>, install the latest updated APK to turn on phone notifications (or open LinkUp in Chrome on your phone).
          </div>
        )}
      </div>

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
