"use client";

import { useEffect, useRef } from "react";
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

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || typeof window === "undefined") return;

    function initButton() {
      const idApi = window.google?.accounts?.id;
      if (!idApi || !containerRef.current) return;
      idApi.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async ({ credential }) => {
          if (!credential) {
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
          }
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
