"use client";

import { useEffect, useRef, useState } from "react";
import { apiRequest } from "@/services/api";

export interface GoogleAuthResponse {
  user: Record<string, unknown>;
  tokens: { access: string; refresh: string } | null;
  is_college_email: boolean;
  requires_owner_approval: boolean;
  is_new_user?: boolean;
  message?: string;
}

declare global {
  interface Window {
    AlmaLinkNative?: {
      signInWithGoogle?: () => void;
      openExternal?: (url: string) => void;
    };
    __onAlmaLinkGoogleToken?: (idToken: string) => void;
    __onAlmaLinkGoogleError?: (message: string) => void;
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

interface Props {
  role?: string;
  department?: string;
  approvalNote?: string;
  onSuccess: (res: GoogleAuthResponse) => void;
  onError: (message: string) => void;
}

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";

export function GoogleSignInButton({ role, department, approvalNote, onSuccess, onError }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const callbacksRef = useRef({ role, department, approvalNote, onSuccess, onError });
  callbacksRef.current = { role, department, approvalNote, onSuccess, onError };

  const [isNativeApp, setIsNativeApp] = useState(false);
  const [nativeLoading, setNativeLoading] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const hasBridge = typeof window.AlmaLinkNative?.signInWithGoogle === "function";
    setIsNativeApp(hasBridge);

    async function exchangeToken(credential: string) {
      if (!credential) {
        setNativeLoading(false);
        callbacksRef.current.onError("Google did not return an ID token.");
        return;
      }
      try {
        const res = await apiRequest<GoogleAuthResponse>("/auth/google/", {
          method: "POST",
          body: JSON.stringify({
            id_token: credential,
            role: callbacksRef.current.role || "student",
            department: callbacksRef.current.department || "",
            approval_note: callbacksRef.current.approvalNote || "",
          }),
        });
        callbacksRef.current.onSuccess(res);
      } catch (err) {
        callbacksRef.current.onError(
          err instanceof Error ? err.message : "Google Sign-In failed."
        );
      } finally {
        setNativeLoading(false);
      }
    }

    if (hasBridge) {
      window.__onAlmaLinkGoogleToken = (idToken: string) => {
        void exchangeToken(idToken);
      };
      window.__onAlmaLinkGoogleError = (message: string) => {
        setNativeLoading(false);
        callbacksRef.current.onError(message || "Google Sign-In failed.");
      };
      return () => {
        delete window.__onAlmaLinkGoogleToken;
        delete window.__onAlmaLinkGoogleError;
      };
    }

    if (!GOOGLE_CLIENT_ID) return;

    function initButton() {
      const idApi = window.google?.accounts?.id;
      if (!idApi || !containerRef.current) return;
      idApi.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: ({ credential }) => {
          void exchangeToken(credential || "");
        },
      });
      containerRef.current.innerHTML = "";
      idApi.renderButton(containerRef.current, {
        theme: "outline",
        size: "large",
        width: 340,
        text: "continue_with",
        shape: "pill",
      });
    }

    if (window.google?.accounts?.id) {
      initButton();
      return;
    }

    const existing = document.getElementById("google-gsi-client");
    if (existing) {
      existing.addEventListener("load", initButton);
      return () => existing.removeEventListener("load", initButton);
    }

    const script = document.createElement("script");
    script.id = "google-gsi-client";
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = initButton;
    script.onerror = () => callbacksRef.current.onError("Could not load Google Sign-In script.");
    document.head.appendChild(script);
  }, []);

  if (isNativeApp) {
    return (
      <button
        type="button"
        className="btn"
        disabled={nativeLoading}
        style={{
          width: "100%",
          borderRadius: 999,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
          background: "#FFFFFF",
          color: "#1F1F1F",
          border: "1px solid #DADCE0",
          minHeight: 44,
          fontWeight: 600,
        }}
        onClick={() => {
          setNativeLoading(true);
          window.AlmaLinkNative?.signInWithGoogle?.();
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z" />
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z" />
          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84Z" />
          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53Z" />
        </svg>
        <span>{nativeLoading ? "Signing in with Google..." : "Continue with Google"}</span>
      </button>
    );
  }

  if (!GOOGLE_CLIENT_ID) {
    return (
      <div style={{ textAlign: "center" }}>
        <button
          type="button"
          className="btn"
          style={{ width: "100%", opacity: 0.72, cursor: "not-allowed" }}
          disabled
          title="Set NEXT_PUBLIC_GOOGLE_CLIENT_ID in web/.env.local and GOOGLE_OAUTH_CLIENT_ID in backend/.env"
        >
          Continue with Google (OAuth Client ID required)
        </button>
        <p className="muted" style={{ fontSize: 11.5, margin: "6px 0 0" }}>
          To enable live Google login, set <code>NEXT_PUBLIC_GOOGLE_CLIENT_ID</code> and <code>GOOGLE_OAUTH_CLIENT_ID</code>.
        </p>
      </div>
    );
  }

  return <div ref={containerRef} style={{ display: "flex", justifyContent: "center", minHeight: 44 }} />;
}
