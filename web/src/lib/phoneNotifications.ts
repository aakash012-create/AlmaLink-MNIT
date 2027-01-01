"use client";

export type PhoneNotifPermission = "granted" | "denied" | "default" | "unsupported";

export interface AlmaLinkNativeBridge {
  signInWithGoogle?: () => void;
  openExternal?: (url: string) => void;
  hasNotificationPermission?: () => boolean;
  requestNotificationPermission?: () => void;
  showNotification?: (title: string, body: string, path: string) => void;
  getFcmToken?: () => string;
}

declare global {
  interface Window {
    AlmaLinkNative?: AlmaLinkNativeBridge;
    __onAlmaLinkFcmToken?: (token: string) => void;
  }
}

export const NOTIF_UPDATED_EVENT = "almalink:notifications-updated";
export const CHATS_UPDATED_EVENT = "almalink:chats-updated";

export function isNativeAndroidNotifications(): boolean {
  return typeof window !== "undefined" && typeof window.AlmaLinkNative?.showNotification === "function";
}

export function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isAppleMobile = /iPad|iPhone|iPod/.test(ua);
  // iPadOS 13+ reports Macintosh with touch points
  const isIpadOs = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return isAppleMobile || isIpadOs;
}

export function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  const iosStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  const displayStandalone = window.matchMedia?.("(display-mode: standalone)").matches ?? false;
  return iosStandalone || displayStandalone;
}

export async function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || isNativeAndroidNotifications()) return null;
  if (!("serviceWorker" in navigator)) return null;
  try {
    return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    return null;
  }
}

export function getPhoneNotificationPermission(): PhoneNotifPermission {
  if (typeof window === "undefined") return "unsupported";
  if (isNativeAndroidNotifications()) {
    try {
      const has = window.AlmaLinkNative?.hasNotificationPermission?.();
      return has ? "granted" : "default";
    } catch {
      return "default";
    }
  }
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

export async function requestPhoneNotificationPermission(): Promise<PhoneNotifPermission> {
  if (typeof window === "undefined") return "unsupported";
  if (isNativeAndroidNotifications()) {
    try {
      window.AlmaLinkNative?.requestNotificationPermission?.();
      // Give Android runtime dialog a brief moment before re-checking on next poll.
      await new Promise((r) => setTimeout(r, 600));
      return getPhoneNotificationPermission();
    } catch {
      return "default";
    }
  }
  if (typeof Notification === "undefined") return "unsupported";
  await registerNotificationServiceWorker();
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function showPhoneNotification(title: string, body: string, path = "/messages"): boolean {
  if (typeof window === "undefined") return false;
  const safePath = path.startsWith("/") && !path.startsWith("//") ? path : "/messages";
  const cleanTitle = (title || "LinkUp MNIT").slice(0, 120);
  const cleanBody = (body || "").slice(0, 240);

  if (isNativeAndroidNotifications()) {
    try {
      window.AlmaLinkNative?.showNotification?.(cleanTitle, cleanBody, safePath);
      return true;
    } catch {
      return false;
    }
  }

  if (typeof Notification === "undefined" || Notification.permission !== "granted") {
    return false;
  }

  // Prefer ServiceWorkerRegistration.showNotification() (required on iOS 16.4+ PWA & Android Chrome).
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .getRegistration("/")
      .then((reg) => {
        if (reg) {
          return reg.showNotification(cleanTitle, {
            body: cleanBody,
            icon: "/almalink-logo-120.png",
            badge: "/almalink-logo-120.png",
            data: { open_path: safePath },
            tag: `almalink-${safePath}-${Date.now()}`,
          });
        }
        const notif = new Notification(cleanTitle, {
          body: cleanBody,
          icon: "/almalink-logo-120.png",
          tag: `almalink-${safePath}-${Date.now()}`,
        });
        notif.onclick = () => {
          window.focus();
          window.location.href = safePath;
          notif.close();
        };
        return undefined;
      })
      .catch(() => {});
    return true;
  }

  try {
    const notif = new Notification(cleanTitle, {
      body: cleanBody,
      icon: "/almalink-logo-120.png",
      tag: `almalink-${safePath}-${Date.now()}`,
    });
    notif.onclick = () => {
      window.focus();
      window.location.href = safePath;
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

export function notifyBadgeUpdated(userId?: string) {
  if (typeof window === "undefined") return;
  if (userId) {
    try { sessionStorage.removeItem(`almalink_notif_count_${userId}`); } catch {}
  }
  window.dispatchEvent(new Event(NOTIF_UPDATED_EVENT));
}

export function notifyChatsUpdated(userId?: string) {
  if (typeof window === "undefined") return;
  if (userId) {
    try { sessionStorage.removeItem(`almalink_chat_unread_${userId}`); } catch {}
  }
  window.dispatchEvent(new Event(CHATS_UPDATED_EVENT));
}

export async function syncNativeFcmToken(
  userId: string,
  postToken: (token: string) => Promise<unknown>,
  explicitToken?: string
): Promise<void> {
  if (typeof window === "undefined" || !userId || !isNativeAndroidNotifications()) return;
  const token = (explicitToken ?? window.AlmaLinkNative?.getFcmToken?.() ?? "").trim();
  if (!token) return;
  const key = `almalink_fcm_synced_${userId}`;
  try {
    if (localStorage.getItem(key) === token) return;
  } catch {}
  try {
    await postToken(token);
    try { localStorage.setItem(key, token); } catch {}
  } catch {
    // Will retry automatically on next app load or token refresh.
  }
}
