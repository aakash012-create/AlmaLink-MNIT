"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/AuthContext";
import { GoogleSignInButton, type GoogleAuthResponse } from "@/components/GoogleSignInButton";
import { apiRequest, saveTokens } from "@/services/api";

export default function LoginPage() {
  const router = useRouter();
  const { refreshAuth } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setInfo("");
    try {
      const data = await apiRequest<{ access: string; refresh: string }>("/auth/login/", {
        method: "POST",
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
      saveTokens(data.access, data.refresh);
      await refreshAuth();
      router.push("/messages");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to sign in. Check your credentials and ensure the backend server is running."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleResult(res: GoogleAuthResponse) {
    setError("");
    if (res.requires_owner_approval || !res.tokens) {
      setInfo(
        res.message ||
          "Your non-college Google account is waiting for approval from the app owner before you can sign in."
      );
      return;
    }
    saveTokens(res.tokens.access, res.tokens.refresh);
    await refreshAuth();
    router.push(res.is_new_user ? "/onboarding" : "/messages");
  }

  return (
    <div style={{ minHeight: "100vh", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
      <div style={{ position: "relative", background: "#13223D", color: "#F6ECE0", minHeight: 340, display: "flex", alignItems: "flex-end", padding: 36, overflow: "hidden" }}>
        <img
          src="/assets/03-web-modules/01-auth-split-chand-baori-560x800.svg"
          alt="Chand Baori stepwell geometry and MNIT Main Gate"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.9 }}
        />
        <div style={{ position: "relative", zIndex: 2, background: "rgba(13,23,43,0.72)", padding: 20, borderRadius: 14 }}>
          <Link href="/" className="brand-link" style={{ color: "#fff", marginBottom: 8 }}>
            <span className="brand-icon" style={{ background: "#D9A760", color: "#13223D" }}>A</span>
            <span>AlmaLink MNIT</span>
          </Link>
          <p style={{ margin: 0, fontSize: 13.5, opacity: 0.88 }}>
            One Campus. All Generations. One Network. Instant access with <strong>@mnit.ac.in</strong> email; external emails require app owner approval.
          </p>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 28, background: "var(--bg)" }}>
        <form onSubmit={handleSubmit} className="card" style={{ width: "100%", maxWidth: 420, padding: 28 }}>
          <span className="pill">@mnit.ac.in Instant · Others Need Approval</span>
          <h1 style={{ margin: "10px 0 4px", fontSize: 24 }}>Welcome Back</h1>
          <p className="muted" style={{ margin: "0 0 16px" }}>
            Sign in with your college Google account or email &amp; password. New here?{" "}
            <Link href="/register" style={{ color: "var(--primary)", fontWeight: 600 }}>Create account / request access</Link>.
          </p>

          <GoogleSignInButton
            onSuccess={handleGoogleResult}
            onError={(msg) => { setInfo(""); setError(msg); }}
          />

          <div className="divider" style={{ margin: "16px 0" }} />

          <label className="muted" style={{ fontWeight: 600 }}>Email Address</label>
          <input
            className="input"
            type="email"
            required
            autoComplete="email"
            placeholder="name@mnit.ac.in"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{ margin: "6px 0 12px" }}
          />

          <label className="muted" style={{ fontWeight: 600 }}>Password</label>
          <input
            className="input"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{ margin: "6px 0 16px" }}
          />

          <button type="submit" disabled={loading} className="btn btn-primary" style={{ width: "100%" }}>
            {loading ? "Signing in..." : "Sign In"}
          </button>

          {info && (
            <div className="pill" style={{ display: "block", marginTop: 12, background: "#FEF3C7", color: "#92400E", lineHeight: 1.4 }}>
              {info}
            </div>
          )}
          {error && <p className="muted" style={{ marginTop: 10, color: "#B91C1C", fontWeight: 600 }}>{error}</p>}

          <div className="divider" />
          <div className="row-between muted">
            <Link href="/register" style={{ color: "var(--primary)", fontWeight: 600 }}>Create account</Link>
            <Link href="/forgot-password">Forgot password?</Link>
          </div>
          <p className="muted" style={{ fontSize: 11.5, margin: "12px 0 0", textAlign: "center" }}>
            App owner? Sign in here, then open <Link href="/admin-panel" style={{ color: "var(--primary)", fontWeight: 600 }}>/admin-panel</Link>.
          </p>
        </form>
      </div>
    </div>
  );
}
