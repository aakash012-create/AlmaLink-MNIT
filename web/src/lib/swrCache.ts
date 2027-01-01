"use client";

/**
 * Tiny stale-while-revalidate client cache (in-memory Map + sessionStorage).
 * Shows cached page data in ~0 ms while refreshing silently in the background.
 */

const DEFAULT_TTL_MS = 5 * 60 * 1000;
const memCache = new Map<string, { data: unknown; ts: number }>();

export function readSwrCache<T>(key: string, ttlMs = DEFAULT_TTL_MS): T | null {
  const mem = memCache.get(key);
  if (mem && Date.now() - mem.ts < ttlMs) return mem.data as T;
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { data?: T; ts?: number };
    if (parsed && typeof parsed.ts === "number" && Date.now() - parsed.ts < ttlMs && parsed.data !== undefined) {
      memCache.set(key, { data: parsed.data, ts: parsed.ts });
      return parsed.data;
    }
  } catch {}
  return null;
}

export function writeSwrCache<T>(key: string, data: T): void {
  const entry = { data, ts: Date.now() };
  memCache.set(key, entry);
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(key, JSON.stringify(entry));
  } catch {}
}
