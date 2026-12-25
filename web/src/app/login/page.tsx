"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/AuthContext";
import { apiRequest, saveTokens } from "@/services/api";

export default function LoginPage() {
  const router = useRouter();
  const { refreshAuth } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest<{ access: string; refresh: string }>("/auth/login/", {
        method: "POST",
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
      saveTokens(data.access, data.refresh);
      await refreshAuth();
      router.push("/feed");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in. Check your credentials and ensure the backend server is running.");
    } finally {
      setLoading(false);
    }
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
            One Campus. All Generations. One Network. Independent student-built platform connecting MNIT Jaipur students and alumni.
          </p>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 28, background: "var(--bg)" }}>
        <form onSubmit={handleSubmit} className="card" style={{ width: "100%", maxWidth: 420, padding: 28 }}>
          <span className="pill">Entry · JWT Auth</span>
          <h1 style={{ margin: "10px 0 4px", fontSize: 24 }}>Welcome Back</h1>
          <p className="muted" style={{ margin: "0 0 18px" }}>Sign in with your AlmaLink MNIT account.</p>

          <label className="muted" style={{ fontWeight: 600 }}>Email Address</label>
          <input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} style={{ margin: "6px 0 12px" }} />

          <label className="muted" style={{ fontWeight: 600 }}>Password</label>
          <input className="input" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} style={{ margin: "6px 0 16px" }} />

          <button type="submit" disabled={loading} className="btn btn-primary" style={{ width: "100%" }}>
            {loading ? "Signing in..." : "Sign In"}
          </button>

          {error && <p className="muted" style={{ marginTop: 10, color: "#B91C1C", fontWeight: 600 }}>{error}</p>}

          <div className="divider" />
          <div className="row-between muted">
            <Link href="/register" style={{ color: "var(--primary)", fontWeight: 600 }}>Create account</Link>
            <Link href="/forgot-password">Forgot password?</Link>
          </div>
        </form>
      </div>
    </div>
  );
}
