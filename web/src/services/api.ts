const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");
const WS_BASE = (process.env.NEXT_PUBLIC_WS_BASE_URL || "ws://localhost:8000/ws/chat").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const PUBLIC_AUTH_PREFIXES = [
  "/auth/config/",
  "/auth/login/",
  "/auth/register/",
  "/auth/google/",
  "/auth/refresh/",
  "/auth/verify-email/",
  "/auth/resend-otp/",
  "/auth/password-reset/",
];

function isPublicAuthPath(path: string): boolean {
  return PUBLIC_AUTH_PREFIXES.some((prefix) => path.startsWith(prefix));
}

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
  localStorage.removeItem("almalink_cached_auth");
}

export function wsChatUrl(conversationId: string): string {
  const token = getAccessToken() || "";
  return `${WS_BASE}/${conversationId}/?token=${encodeURIComponent(token)}`;
}

// Single-flight lock so concurrent 401s share ONE refresh request instead of racing
// against ROTATE_REFRESH_TOKENS + BLACKLIST_AFTER_ROTATION and logging the user out.
let activeRefreshPromise: Promise<"ok" | "invalid" | "transient"> | null = null;

async function tryRefreshToken(): Promise<"ok" | "invalid" | "transient"> {
  if (activeRefreshPromise) return activeRefreshPromise;

  activeRefreshPromise = (async () => {
    const refresh = getRefreshToken();
    if (!refresh) return "invalid";
    try {
      const res = await fetch(`${API_BASE}/auth/refresh/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh }),
      });
      if (res.status === 401 || res.status === 403 || res.status === 400) {
        clearTokens();
        return "invalid";
      }
      if (!res.ok) {
        // Server waking up (502/503/504) or temporary error — keep session tokens!
        return "transient";
      }
      const data = (await res.json()) as { access?: string; refresh?: string };
      if (!data.access) {
        return "transient";
      }
      saveTokens(data.access, data.refresh || refresh);
      return "ok";
    } catch {
      // Network hiccup or Render cold start — do NOT clear stored tokens.
      return "transient";
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}, _retried = false): Promise<T> {
  const isPublicAuth = isPublicAuthPath(path);
  const token = isPublicAuth ? null : getAccessToken();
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
      `Cannot reach the backend API at ${API_BASE}. Make sure the server is awake and check your internet connection.`
    );
  }

  if (res.status === 401 && !_retried && !isPublicAuth) {
    const refreshState = await tryRefreshToken();
    if (refreshState === "ok") return apiRequest<T>(path, init, true);
    if (refreshState === "transient") {
      throw new ApiError("Server is waking up. Please try again in a moment.", 503);
    }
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
    throw new ApiError(msg, res.status);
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
