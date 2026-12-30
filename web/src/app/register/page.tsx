"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/AuthContext";
import { GoogleSignInButton, type GoogleAuthResponse } from "@/components/GoogleSignInButton";
import { apiRequest, saveTokens } from "@/services/api";

function isCollegeDomain(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized.includes("@")) return true;
  const domain = normalized.split("@").pop() || "";
  return domain === "mnit.ac.in";
}

export default function RegisterPage() {
  const router = useRouter();
  const { refreshAuth } = useAuth();
  const [form, setForm] = useState({
    display_name: "", email: "", password: "", department: "",
    degree: "B.Tech", admission_year: "", role: "student", approval_note: "",
  });
  const [otpCode, setOtpCode] = useState("");
  const [step, setStep] = useState<"register" | "verify" | "pending">("register");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const nonCollege = form.email.includes("@") && !isCollegeDomain(form.email);

  async function submitRegister(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setMsg("");
    try {
      const res = await apiRequest<{
        tokens: { access: string; refresh: string } | null;
        requires_owner_approval?: boolean;
        message?: string;
      }>("/auth/register/", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          email: form.email.trim().toLowerCase(),
          admission_year: form.admission_year ? Number(form.admission_year) : null,
        }),
      });
      if (res.requires_owner_approval || !res.tokens) {
        setMsg(
          res.message ||
            "Your non-college email request has been sent to the app owner. You can sign in once approved."
        );
        setStep("pending");
        return;
      }
      saveTokens(res.tokens.access, res.tokens.refresh);
      await refreshAuth();
      setMsg(res.message || "Check your college email (or backend console in local dev) for the 6-digit verification code.");
      setStep("verify");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleResult(res: GoogleAuthResponse) {
    setError("");
    if (res.requires_owner_approval || !res.tokens) {
      setMsg(
        res.message ||
          "Your non-college Google account is waiting for approval from the app owner before you can sign in."
      );
      setStep("pending");
      return;
    }
    saveTokens(res.tokens.access, res.tokens.refresh);
    await refreshAuth();
    router.push("/onboarding");
  }

  async function handleResendOtp() {
    setLoading(true);
    setError("");
    setMsg("");
    try {
      const res = await apiRequest<{ detail: string }>("/auth/resend-otp/", {
        method: "POST",
        body: JSON.stringify({ email: form.email.trim().toLowerCase() }),
      });
      setMsg(res.detail || "A fresh 6-digit OTP has been sent to your email.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend OTP.");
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
        <span className="pill">
          {step === "pending"
            ? "Owner Approval Pending"
            : `Step ${step === "register" ? "1" : "2"} of 2 · @mnit.ac.in Access`}
        </span>
        <h1 style={{ margin: "10px 0 4px", fontSize: 23 }}>Join AlmaLink MNIT</h1>
        <p className="muted" style={{ margin: "0 0 16px" }}>
          Use your <strong>@mnit.ac.in</strong> email (or college Google account) for instant access. Non-college emails require approval from the app owner.
        </p>

        {step === "register" && (
          <>
            <GoogleSignInButton
              role={form.role}
              department={form.department}
              approvalNote={form.approval_note}
              onSuccess={handleGoogleResult}
              onError={(m) => { setMsg(""); setError(m); }}
            />
            <div className="divider" style={{ margin: "14px 0" }} />
            <form onSubmit={submitRegister} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <input className="input" placeholder="Full Name" required value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} />
              <input className="input" type="email" placeholder="College Email (name@mnit.ac.in)" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              {nonCollege && (
                <div style={{ background: "var(--warning-soft)", color: "var(--warning-ink)", padding: "10px 12px", borderRadius: 10, fontSize: 12.5, lineHeight: 1.4 }}>
                  <strong>Non-college email detected:</strong> Your account will be held in the Owner Approval queue until the app owner approves it.
                </div>
              )}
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
              {nonCollege && (
                <input
                  className="input"
                  placeholder="Reason / Batch / Relation to MNIT (for owner approval)"
                  value={form.approval_note}
                  onChange={(e) => setForm({ ...form, approval_note: e.target.value })}
                />
              )}
              <button type="submit" disabled={loading} className="btn btn-primary">
                {loading
                  ? "Submitting..."
                  : nonCollege
                    ? "Request Owner Approval"
                    : "Create Account & Send OTP"}
              </button>
            </form>
          </>
        )}

        {step === "verify" && (
          <form onSubmit={submitVerify} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {msg && <div className="pill verified">{msg}</div>}
            <input
              className="input"
              placeholder="Enter 6-digit email verification code"
              maxLength={6}
              minLength={6}
              pattern="[0-9]{6}"
              required
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
            <button type="submit" disabled={loading} className="btn btn-primary">{loading ? "Verifying..." : "Verify & Continue Onboarding"}</button>
            <button type="button" disabled={loading} className="btn btn-sm" onClick={handleResendOtp}>Resend 6-digit OTP</button>
            <button type="button" className="btn btn-sm" onClick={() => router.push("/onboarding")}>Verify later &amp; complete profile</button>
          </form>
        )}

        {step === "pending" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ background: "var(--warning-soft)", color: "var(--warning-ink)", padding: 14, borderRadius: 12, fontSize: 13.5, lineHeight: 1.45 }}>
              <strong>Request Submitted — Pending Owner Approval</strong>
              <p style={{ margin: "6px 0 0" }}>{msg}</p>
            </div>
            <Link href="/login" className="btn btn-primary" style={{ textAlign: "center" }}>Back to Sign In</Link>
          </div>
        )}

        {error && <p className="muted" style={{ color: "var(--danger-ink)", fontWeight: 600, marginTop: 10 }}>{error}</p>}
        <div className="divider" />
        <div className="row-between muted">
          <Link href="/login">Already have an account?</Link>
          <Link href="/">Back home</Link>
        </div>
      </div>
    </div>
  );
}
