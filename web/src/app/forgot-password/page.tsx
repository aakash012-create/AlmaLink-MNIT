"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiRequest } from "@/services/api";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<"request" | "confirm">("request");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  async function requestCode(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMsg("");
    try {
      const res = await apiRequest<{ detail: string }>("/auth/password-reset/", {
        method: "POST",
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      setMsg(res.detail);
      setStep("confirm");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send reset code.");
    }
  }

  async function confirmReset(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await apiRequest("/auth/password-reset/confirm/", {
        method: "POST",
        body: JSON.stringify({ email: email.trim().toLowerCase(), code: code.trim(), new_password: newPassword }),
      });
      router.push("/login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed.");
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div className="card" style={{ width: "100%", maxWidth: 420, padding: 28 }}>
        <span className="pill">Account Recovery</span>
        <h1 style={{ margin: "10px 0 4px", fontSize: 22 }}>Reset Password</h1>
        {step === "request" ? (
          <form onSubmit={requestCode} style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
            <input className="input" type="email" required placeholder="Registered email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <button type="submit" className="btn btn-primary">Send Reset Code</button>
          </form>
        ) : (
          <form onSubmit={confirmReset} style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
            {msg && <div className="pill verified">{msg}</div>}
            <input className="input" required maxLength={6} placeholder="6-digit reset code" value={code} onChange={(e) => setCode(e.target.value)} />
            <input className="input" type="password" required minLength={8} placeholder="New password (min 8 chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            <button type="submit" className="btn btn-primary">Update Password</button>
          </form>
        )}
        {error && <p className="muted" style={{ color: "var(--danger-ink)", marginTop: 10 }}>{error}</p>}
        <div className="divider" />
        <Link href="/login" className="muted">← Back to Sign In</Link>
      </div>
    </div>
  );
}
