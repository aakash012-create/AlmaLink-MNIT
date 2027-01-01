"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Bell, Briefcase, Calendar, Compass, Film, Home, LayoutGrid,
  LogOut, Menu, MessageSquare, Moon, Palette, Search, Settings, ShieldCheck, Sun, User, Users, X,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { Avatar } from "@/components/Avatar";
import { SponsoredAdCard } from "@/components/SponsoredAdCard";
import type { CampusEvent, MemberProfile, OpportunityItem, ThemeMode } from "@/lib/types";
import {
  CHATS_UPDATED_EVENT,
  NOTIF_UPDATED_EVENT,
  isNativeAndroidNotifications,
  registerNotificationServiceWorker,
  showPhoneNotification,
  syncNativeFcmToken,
} from "@/lib/phoneNotifications";
import { writeSwrCache } from "@/lib/swrCache";
import { apiRequest, unwrapList } from "@/services/api";

const NAV_ITEMS = [
  { href: "/messages", label: "Chats", icon: MessageSquare },
  { href: "/reels", label: "Reels", icon: Film },
  { href: "/feed", label: "Campus Feed", icon: Home },
  { href: "/alumni", label: "Alumni", icon: Compass },
  { href: "/network", label: "Students", icon: Users },
  { href: "/opportunities", label: "Opportunities", icon: Briefcase },
  { href: "/events", label: "Events (OAT)", icon: Calendar },
  { href: "/groups", label: "Campus Modules", icon: LayoutGrid },
  { href: "/profile", label: "Profile", icon: User },
  { href: "/settings", label: "Privacy & Settings", icon: Settings },
  { href: "/admin-panel", label: "Owner Dashboard", icon: ShieldCheck, staffOnly: true },
];

const MOBILE_NAV = [
  { href: "/messages", label: "Chats", icon: MessageSquare },
  { href: "/reels", label: "Reels", icon: Film },
  { href: "/alumni", label: "Alumni", icon: Compass },
  { href: "/network", label: "Students", icon: Users },
  { href: "/feed", label: "Feed", icon: Home },
];

export function AppShell({ children, requireAuth = true }: { children: React.ReactNode; requireAuth?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, profile, loading, signOut } = useAuth();
  const [theme, setTheme] = useState<ThemeMode>("rajasthan");
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [suggested, setSuggested] = useState<MemberProfile[]>([]);
  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [opps, setOpps] = useState<OpportunityItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [showRightRail, setShowRightRail] = useState(false);

  useEffect(() => {
    const saved = (localStorage.getItem("almalink_theme") as ThemeMode | null) || "rajasthan";
    setTheme(saved);
    document.documentElement.setAttribute("data-theme", saved === "rajasthan" ? "" : saved);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1121px)");
    setShowRightRail(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setShowRightRail(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!user) {
      setSuggested([]);
      setEvents([]);
      setOpps([]);
      setUnreadCount(0);
      setUnreadChatCount(0);
      return;
    }
    let alive = true;

    interface NotifSummary {
      id: string;
      event_type?: string;
      title?: string;
      body?: string;
      read_at: string | null;
    }

    const notifCacheKey = `almalink_notif_count_${user.id}`;
    const chatUnreadCacheKey = `almalink_chat_unread_${user.id}`;
    const seenKey = `almalink_seen_notifs_${user.id}`;

    const fetchUnreadChats = async () => {
      try {
        const cRes = await apiRequest<{ unread_count: number }>("/conversations/unread-count/");
        if (!alive) return;
        const cnt = typeof cRes?.unread_count === "number" ? cRes.unread_count : 0;
        setUnreadChatCount(cnt);
        try { sessionStorage.setItem(chatUnreadCacheKey, JSON.stringify({ count: cnt, ts: Date.now() })); } catch {}
      } catch {}
    };

    const fetchNotifications = async (allowPopup: boolean) => {
      try {
        const nRes = await apiRequest<NotifSummary[] | { results: NotifSummary[] }>("/notifications/");
        if (!alive) return;
        const rows = unwrapList(nRes);
        writeSwrCache(`almalink_notifs_${user.id}`, rows);
        const unread = rows.filter((n) => !n.read_at);
        const cnt = unread.length;
        setUnreadCount(cnt);
        try { sessionStorage.setItem(notifCacheKey, JSON.stringify({ count: cnt, ts: Date.now() })); } catch {}

        // Track seen notification IDs so first load never spams old notifications.
        let seeded = false;
        let seenSet = new Set<string>();
        try {
          const rawSeen = localStorage.getItem(seenKey);
          if (rawSeen) {
            const arr = JSON.parse(rawSeen) as string[];
            if (Array.isArray(arr)) {
              seenSet = new Set(arr);
              seeded = true;
            }
          }
        } catch {}

        if (allowPopup && seeded) {
          const fresh = unread.filter((n) => !seenSet.has(n.id)).slice(0, 3);
          const inOpenPhoneThread =
            typeof document !== "undefined" &&
            document.visibilityState === "visible" &&
            window.location.pathname === "/messages" &&
            document.body.classList.contains("chat-thread-open");

          for (const n of fresh) {
            const isChat =
              n.event_type === "direct_message" ||
              n.event_type === "group_message" ||
              n.event_type === "broadcast_message";
            if (isChat && inOpenPhoneThread) continue;
            showPhoneNotification(
              n.title || "LinkUp MNIT",
              n.body || "You have a new update.",
              isChat ? "/messages" : "/notifications"
            );
          }
        }

        const nextSeen = Array.from(new Set([...rows.map((r) => r.id), ...Array.from(seenSet)])).slice(0, 80);
        try { localStorage.setItem(seenKey, JSON.stringify(nextSeen)); } catch {}
      } catch {}
    };

    void registerNotificationServiceWorker();

    // Auto-register Android FCM push token so notifications arrive 24/7 even when the app is closed.
    const postFcmToken = (token: string) =>
      apiRequest("/notifications/device-token/", {
        method: "POST",
        body: JSON.stringify({ token, platform: "android" }),
      });
    void syncNativeFcmToken(user.id, postFcmToken);
    window.__onAlmaLinkFcmToken = (token: string) => {
      void syncNativeFcmToken(user.id, postFcmToken, token);
    };

    // Show cached badge instantly while checking live notifications.
    try {
      const raw = sessionStorage.getItem(notifCacheKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { count: number; ts: number };
        if (Date.now() - parsed.ts < 30_000) setUnreadCount(parsed.count);
      }
      const rawChat = sessionStorage.getItem(chatUnreadCacheKey);
      if (rawChat) {
        const parsedChat = JSON.parse(rawChat) as { count: number; ts: number };
        if (Date.now() - parsedChat.ts < 30_000) setUnreadChatCount(parsedChat.count);
      }
    } catch {}
    // Check live immediately on mount (only pops if seenSet was already seeded — never spams on first login).
    void fetchNotifications(true);
    void fetchUnreadChats();

    const onNotifUpdated = () => { void fetchNotifications(false); };
    const onChatsUpdated = () => { void fetchUnreadChats(); };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchNotifications(true);
        void fetchUnreadChats();
      }
    };
    window.addEventListener(NOTIF_UPDATED_EVENT, onNotifUpdated);
    window.addEventListener(CHATS_UPDATED_EVENT, onChatsUpdated);
    document.addEventListener("visibilitychange", onVisibility);

    // Poll every 20s on web (15s inside native Android APK) so backend stays responsive under load.
    const isNativeApp = isNativeAndroidNotifications();
    const pollTimer = window.setInterval(() => {
      if (!isNativeApp && document.visibilityState === "hidden") return;
      void fetchNotifications(true);
      void fetchUnreadChats();
    }, isNativeApp ? 15_000 : 20_000);

    const cleanup = () => {
      alive = false;
      window.__onAlmaLinkFcmToken = undefined;
      window.clearInterval(pollTimer);
      window.removeEventListener(NOTIF_UPDATED_EVENT, onNotifUpdated);
      window.removeEventListener(CHATS_UPDATED_EVENT, onChatsUpdated);
      document.removeEventListener("visibilitychange", onVisibility);
    };

    // Only load desktop right-rail widgets when the rail is actually visible (>1120px).
    if (!showRightRail) return cleanup;

    const railCacheKey = `almalink_rail_${user.id}`;
    try {
      const raw = sessionStorage.getItem(railCacheKey);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          suggested: MemberProfile[]; events: CampusEvent[]; opps: OpportunityItem[]; ts: number;
        };
        if (Date.now() - parsed.ts < 60_000) {
          setSuggested(parsed.suggested);
          setEvents(parsed.events);
          setOpps(parsed.opps);
          return cleanup;
        }
      }
    } catch {}

    Promise.allSettled([
      apiRequest<MemberProfile[] | { results: MemberProfile[] }>("/users/"),
      apiRequest<CampusEvent[] | { results: CampusEvent[] }>("/events/"),
      apiRequest<OpportunityItem[] | { results: OpportunityItem[] }>("/opportunities/"),
    ]).then(([uRes, eRes, oRes]) => {
      if (!alive) return;
      const allEvents = eRes.status === "fulfilled" ? unwrapList(eRes.value) : null;
      const allOpps = oRes.status === "fulfilled" ? unwrapList(oRes.value) : null;
      if (allEvents) writeSwrCache(`almalink_events_${user.id}`, allEvents);
      if (allOpps) writeSwrCache(`almalink_opps_${user.id}_all`, allOpps);
      const nextSuggested = uRes.status === "fulfilled" ? unwrapList(uRes.value).filter((m) => m.user_id !== user.id).slice(0, 3) : [];
      const nextEvents = allEvents ? allEvents.slice(0, 2) : [];
      const nextOpps = allOpps ? allOpps.slice(0, 2) : [];
      setSuggested(nextSuggested);
      setEvents(nextEvents);
      setOpps(nextOpps);
      try {
        sessionStorage.setItem(railCacheKey, JSON.stringify({ suggested: nextSuggested, events: nextEvents, opps: nextOpps, ts: Date.now() }));
      } catch {}
    });
    return cleanup;
  }, [user, showRightRail]);

  function cycleTheme() {
    const next: ThemeMode = theme === "rajasthan" ? "dark" : theme === "dark" ? "blueprint" : "rajasthan";
    setTheme(next);
    localStorage.setItem("almalink_theme", next);
    document.documentElement.setAttribute("data-theme", next === "rajasthan" ? "" : next);
  }

  function onSearch(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim()) router.push(`/network?q=${encodeURIComponent(query.trim())}`);
  }

  async function handleSignOut() {
    await signOut();
    router.push("/login");
  }

  return (
    <>
      <header className="topbar">
        <Link href={user ? "/messages" : "/"} className="brand-link">
          <img src="/almalink-logo-120.png" alt="LinkUp MNIT" className="brand-icon" />
          <span>LinkUp MNIT</span>
        </Link>

        <form onSubmit={onSearch} className="search-box" role="search">
          <Search size={16} color="var(--muted)" />
          <input
            aria-label="Global search"
            placeholder="Search seniors, alumni, skills, opportunities..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </form>

        <div className="topbar-actions">
          <button type="button" onClick={cycleTheme} className="icon-btn" title="Switch theme">
            {theme === "dark" ? <Moon size={15} /> : theme === "blueprint" ? <Palette size={15} /> : <Sun size={15} />}
            <span className="theme-label">{theme === "rajasthan" ? "Rajasthan" : theme === "dark" ? "Indigo" : "Blueprint"}</span>
          </button>
          <Link href="/notifications" className="icon-btn" aria-label="Notifications" style={{ position: "relative" }}>
            <Bell size={15} />
            {unreadCount > 0 && (
              <span
                style={{
                  position: "absolute",
                  top: -4,
                  right: -4,
                  minWidth: 16,
                  height: 16,
                  padding: "0 4px",
                  borderRadius: 999,
                  background: "#DC2626",
                  color: "#FFFFFF",
                  fontSize: 10,
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </Link>
          {user ? (
            <>
              <Link href="/profile" className="icon-btn" style={{ gap: 6 }}>
                <Avatar name={profile?.display_name || user.email} src={profile?.avatar_url} size={20} round />
                <span className="user-label">{profile?.display_name?.split(" ")[0] || user.email.split("@")[0]}</span>
              </Link>
              <button type="button" onClick={handleSignOut} className="icon-btn" aria-label="Sign out" title="Sign out">
                <LogOut size={15} />
              </button>
              <button
                type="button"
                className="icon-btn mobile-menu-btn"
                onClick={() => setMenuOpen(true)}
                aria-label="Open menu"
              >
                <Menu size={16} />
              </button>
            </>
          ) : (
            <Link href="/login" className="btn btn-primary btn-sm">Sign In</Link>
          )}
        </div>
      </header>

      <div className="shell-grid">
        <aside className="sidebar" aria-label="Primary navigation">
          {NAV_ITEMS.filter(
            (item) => !item.staffOnly || user?.role === "admin" || user?.role === "moderator" || user?.is_superuser
          ).map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link key={href} href={href} className={`nav-item${active ? " active" : ""}`}>
                <Icon size={17} />
                <span style={{ flex: 1 }}>{label}</span>
                {href === "/messages" && unreadChatCount > 0 && (
                  <span className="unread-badge">{unreadChatCount > 99 ? "99+" : unreadChatCount}</span>
                )}
              </Link>
            );
          })}
          <div className="sidebar-art">
            <img src="/assets/01-mobile-app/14-footer-original-skyline-390x170.svg" alt="Original Rajasthan heritage skyline" />
            <div className="sidebar-note">
              <strong>LinkUp MNIT</strong><br />
              Independent student-built concept · Not an official MNIT site.
            </div>
          </div>
        </aside>

        <main className="main-col">
          {requireAuth && !loading && !user ? (
            <div className="card" style={{ textAlign: "center", padding: "44px 24px" }}>
              <span className="pill">Authentication Required</span>
              <h2 style={{ margin: "12px 0 6px" }}>Sign in to LinkUp MNIT</h2>
              <p className="muted" style={{ maxWidth: 440, margin: "0 auto 18px" }}>
                Chat with MNIT Jaipur students and alumni, watch campus reels, and share updates. Sign in with your college email or request owner approval.
              </p>
              <div className="row" style={{ justifyContent: "center" }}>
                <Link href="/login" className="btn btn-primary">Sign In</Link>
                <Link href="/register" className="btn">Create Account</Link>
              </div>
            </div>
          ) : (
            children
          )}
        </main>

        <aside className="right-rail" aria-label="Suggestions and highlights">
          {user && showRightRail && <SponsoredAdCard placement="sidebar_rail" compact />}
          <div className="card">
            <div className="row-between" style={{ marginBottom: 8 }}>
              <strong style={{ fontSize: 13.5 }}>Community Members</strong>
              <Link href="/network" className="muted">See all</Link>
            </div>
            {!user ? (
              <div className="muted">Sign in to discover members.</div>
            ) : suggested.length === 0 ? (
              <div className="muted">No other members yet.</div>
            ) : (
              suggested.map((m) => (
                <div key={m.id} className="row" style={{ marginBottom: 10 }}>
                  <Avatar name={m.display_name} src={m.avatar_url} size={36} round />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {m.display_name}
                    </div>
                    <div className="muted" style={{ fontSize: 11.5 }}>{m.department || m.academic_status}</div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="card">
            <div className="row-between" style={{ marginBottom: 8 }}>
              <strong style={{ fontSize: 13.5 }}>Upcoming Events</strong>
              <Link href="/events" className="muted">OAT</Link>
            </div>
            {events.length === 0 ? (
              <div className="muted">No upcoming events posted yet.</div>
            ) : (
              events.map((ev) => (
                <div key={ev.id} style={{ marginBottom: 10 }}>
                  <div style={{ fontWeight: 700, fontSize: 12.5 }}>{ev.title}</div>
                  <div className="muted" style={{ fontSize: 11.5 }}>{ev.venue}</div>
                </div>
              ))
            )}
          </div>

          <div className="card">
            <div className="row-between" style={{ marginBottom: 8 }}>
              <strong style={{ fontSize: 13.5 }}>Open Opportunities</strong>
              <Link href="/opportunities" className="muted">Browse</Link>
            </div>
            {opps.length === 0 ? (
              <div className="muted">No opportunities posted yet.</div>
            ) : (
              opps.map((op) => (
                <div key={op.id} style={{ marginBottom: 10 }}>
                  <div style={{ fontWeight: 700, fontSize: 12.5 }}>{op.title}</div>
                  <div className="muted" style={{ fontSize: 11.5 }}>{op.organization}</div>
                </div>
              ))
            )}
          </div>
        </aside>
      </div>

      <nav className="bottom-nav" aria-label="Mobile navigation">
        {MOBILE_NAV.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link key={href} href={href} className={active ? "active" : ""} aria-label={label} title={label} style={{ position: "relative" }}>
              <Icon size={22} strokeWidth={active ? 2.4 : 1.9} />
              {href === "/messages" && unreadChatCount > 0 && (
                <span className="unread-badge floating">{unreadChatCount > 99 ? "99+" : unreadChatCount}</span>
              )}
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>

      {menuOpen && (
        <div
          style={{
            position: "fixed", inset: 0, zIndex: 60,
            background: "rgba(0,0,0,0.42)", display: "flex", justifyContent: "flex-end",
          }}
          onClick={() => setMenuOpen(false)}
        >
          <div
            style={{
              width: 270, maxWidth: "85vw", height: "100%",
              background: "var(--bg-sidebar)", padding: 16, overflowY: "auto",
              borderLeft: "1px solid var(--border)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row-between" style={{ marginBottom: 12 }}>
              <strong>Menu</strong>
              <button type="button" className="icon-btn" onClick={() => setMenuOpen(false)} aria-label="Close menu">
                <X size={16} />
              </button>
            </div>
            {NAV_ITEMS.filter(
              (item) => !item.staffOnly || user?.role === "admin" || user?.role === "moderator" || user?.is_superuser
            ).map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={`nav-item${pathname === href ? " active" : ""}`}
                onClick={() => setMenuOpen(false)}
              >
                <Icon size={17} />
                <span style={{ flex: 1 }}>{label}</span>
                {href === "/messages" && unreadChatCount > 0 && (
                  <span className="unread-badge">{unreadChatCount > 99 ? "99+" : unreadChatCount}</span>
                )}
              </Link>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
