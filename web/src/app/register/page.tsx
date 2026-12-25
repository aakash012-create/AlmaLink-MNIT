"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/AuthContext";
import { apiRequest, saveTokens } from "@/services/api";

export default function RegisterPage() {
  const router = useRouter();
  const { refreshAuth } = useAuth();
  const [form, setForm] = useState({
    display_name: "", email: "", password: "", department: "",
    degree: "B.Tech", admission_year: "", role: "student",
  });
  const [otpCode, setOtpCode] = useState("");
  const [step, setStep] = useState<"register" | "verify">("register");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submitRegister(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setMsg("");
    try {
      const res = await apiRequest<{ tokens: { access: string; refresh: string }; message?: string }>("/auth/register/", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          email: form.email.trim().toLowerCase(),
          admission_year: form.admission_year ? Number(form.admission_year) : null,
        }),
      });
      saveTokens(res.tokens.access, res.tokens.refresh);
      await refreshAuth();
      setMsg(res.message || "Check your email (or backend console in local dev) for the 6-digit verification code.");
      setStep("verify");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setLoading(false);
    }
  }

  async function submitVerify(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await apiRequest("/auth/verify-email/", {
        method: "POST",
        body: JSON.stringify({ email: form.email.trim().toLowerCase(), code: otpCode.trim() }),
      });
      await refreshAuth();
      router.push("/onboarding");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid or expired verification code.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, position: "relative" }}>
      <img src="/assets/01-mobile-app/03-onboarding-patrika-gate-390x844.svg" alt="Patrika Gate" style={{ position: "fixed", right: 0, bottom: 0, height: "100%", opacity: 0.24, pointerEvents: "none" }} />
      <div className="card" style={{ width: "100%", maxWidth: 480, padding: 28, position: "relative", zIndex: 2 }}>
        <span className="pill">Step {step === "register" ? "1" : "2"} of 2 · Verification</span>
        <h1 style={{ margin: "10px 0 4px", fontSize: 23 }}>Join AlmaLink MNIT</h1>
        <p className="muted" style={{ margin: "0 0 16px" }}>Institute email alone does not grant Verified status — review keeps the network trusted.</p>

        {step === "register" ? (
          <form onSubmit={submitRegister} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <input className="input" placeholder="Full Name" required value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} />
            <input className="input" type="email" placeholder="Email Address" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <input className="input" type="password" placeholder="Password (min 8 chars)" minLength={8} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            <div className="grid-2">
              <select className="select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="student">Current Student</option>
                <option value="postgraduate">Postgraduate (M.Tech/MSc/PhD)</option>
                <option value="alumni">Alumni</option>
              </select>
              <input className="input" type="number" min={1963} max={2035} placeholder="Admission Year" value={form.admission_year} onChange={(e) => setForm({ ...form, admission_year: e.target.value })} />
            </div>
            <input className="input" placeholder="Department / Branch" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
            <button type="submit" disabled={loading} className="btn btn-primary">{loading ? "Creating..." : "Create Account & Send OTP"}</button>
          </form>
        ) : (
          <form onSubmit={submitVerify} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {msg && <div className="pill verified">{msg}</div>}
            <input className="input" placeholder="Enter 6-digit email verification code" maxLength={6} required value={otpCode} onChange={(e) => setOtpCode(e.target.value)} />
            <button type="submit" disabled={loading} className="btn btn-primary">{loading ? "Verifying..." : "Verify & Continue Onboarding"}</button>
            <button type="button" className="btn btn-sm" onClick={() => router.push("/onboarding")}>Verify later &amp; complete profile</button>
          </form>
        )}

        {error && <p className="muted" style={{ color: "#B91C1C", fontWeight: 600, marginTop: 10 }}>{error}</p>}
        <div className="divider" />
        <div className="row-between muted">
          <Link href="/login">Already have an account?</Link>
          <Link href="/">Back home</Link>
        </div>
      </div>
    </div>
  );
}
