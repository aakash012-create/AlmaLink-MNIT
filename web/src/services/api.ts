const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");
const WS_BASE = (process.env.NEXT_PUBLIC_WS_BASE_URL || "ws://localhost:8000/ws/chat").replace(/\/$/, "");

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("almalink_access");
}

export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("almalink_refresh");
}

export function saveTokens(access: string, refresh: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem("almalink_access", access);
  localStorage.setItem("almalink_refresh", refresh);
}

export function clearTokens() {
  if (typeof window === "undefined") return;
  localStorage.removeItem("almalink_access");
  localStorage.removeItem("almalink_refresh");
}

export function wsChatUrl(conversationId: string): string {
  const token = getAccessToken() || "";
  return `${WS_BASE}/${conversationId}/?token=${encodeURIComponent(token)}`;
}

async function tryRefreshToken(): Promise<boolean> {
  const refresh = getRefreshToken();
  if (!refresh) return false;
  try {
    const res = await fetch(`${API_BASE}/auth/refresh/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh }),
    });
    if (!res.ok) {
      clearTokens();
      return false;
    }
    const data = (await res.json()) as { access?: string; refresh?: string };
    if (!data.access) {
      clearTokens();
      return false;
    }
    saveTokens(data.access, data.refresh || refresh);
    return true;
  } catch {
    return false;
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}, _retried = false): Promise<T> {
  const token = getAccessToken();
  const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch {
    throw new Error(
      `Cannot reach the backend API at ${API_BASE}. Make sure the backend server is running on port 8000 (use start-dev.ps1 or start-phone.ps1) and check CORS / .env.local.`
    );
  }

  if (res.status === 401 && !_retried && !path.startsWith("/auth/")) {
    const refreshed = await tryRefreshToken();
    if (refreshed) return apiRequest<T>(path, init, true);
  }

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") msg = body.detail;
      else if (typeof body === "object" && body !== null) {
        const firstVal = Object.values(body)[0];
        if (Array.isArray(firstVal) && typeof firstVal[0] === "string") msg = firstVal[0];
        else if (typeof firstVal === "string") msg = firstVal;
      }
    } catch {
      // keep default HTTP message
    }
    throw new Error(msg);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/** Unwrap DRF PageNumberPagination or direct list responses safely. */
export function unwrapList<T>(data: T[] | { results?: T[] } | null | undefined): T[] {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

export async function logoutSession(): Promise<void> {
  const refresh = getRefreshToken();
  try {
    if (refresh) {
      await apiRequest("/auth/logout/", { method: "POST", body: JSON.stringify({ refresh }) });
    }
  } catch {
    // ignore network error on logout
  } finally {
    clearTokens();
  }
}
