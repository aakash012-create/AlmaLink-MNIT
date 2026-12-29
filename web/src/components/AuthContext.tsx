"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { MemberProfile, UserRole, VerificationStatus } from "@/lib/types";
import { ApiError, apiRequest, clearTokens, getAccessToken, logoutSession } from "@/services/api";

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  account_status: string;
  verification_status: VerificationStatus;
  email_verified: boolean;
  is_superuser?: boolean;
  is_college_email?: boolean;
  auth_provider?: "email" | "google";
  approval_note?: string;
  created_at: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  profile: MemberProfile | null;
  loading: boolean;
  refreshAuth: () => Promise<void>;
  signOut: () => Promise<void>;
}

const CACHE_KEY = "almalink_cached_auth";

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  loading: true,
  refreshAuth: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshAuth = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setProfile(null);
      setLoading(false);
      return;
    }

    // Hydrate cached user/profile immediately for instant startup while refreshing in background.
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as { user?: AuthUser; profile?: MemberProfile };
        if (parsed.user) setUser((prev) => prev || parsed.user || null);
        if (parsed.profile) setProfile((prev) => prev || parsed.profile || null);
      }
    } catch {
      // ignore corrupted cache
    }

    try {
      const [me, prof] = await Promise.all([
        apiRequest<AuthUser>("/auth/me/"),
        apiRequest<MemberProfile>("/profile/me/"),
      ]);
      setUser(me);
      setProfile(prof);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ user: me, profile: prof }));
      } catch {
        // ignore storage quota errors
      }
    } catch (err) {
      // Only log the user out on a genuine 401/403 (expired/revoked session).
      // Never wipe tokens on network hiccups or Render cold-start 502/503 responses.
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        clearTokens();
        setUser(null);
        setProfile(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const signOut = useCallback(async () => {
    await logoutSession();
    setUser(null);
    setProfile(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, profile, loading, refreshAuth, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
