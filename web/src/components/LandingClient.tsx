"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { GoogleSignInButton, type GoogleAuthResponse } from "@/components/GoogleSignInButton";
import { apiRequest, saveTokens } from "@/services/api";

type ModalMode = "login" | "register" | "verify" | "pending" | null;

function isCollegeDomain(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized.includes("@")) return true;
  return (normalized.split("@").pop() || "") === "mnit.ac.in";
}

export function LandingClient({ initialModal = null }: { initialModal?: "login" | "register" | null }) {
  const router = useRouter();
  const { user, loading: authLoading, refreshAuth } = useAuth();
  const [modal, setModal] = useState<ModalMode>(initialModal);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [department, setDepartment] = useState("");
  const [admissionYear, setAdmissionYear] = useState("");
  const [role, setRole] = useState("student");
  const [approvalNote, setApprovalNote] = useState("");
  const [otpCode, setOtpCode] = useState("");

  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");

  const nonCollege = email.includes("@") && !isCollegeDomain(email);

  useEffect(() => {
    if (!authLoading && user && modal !== "verify" && modal !== "pending") {
      router.replace("/messages");
    }
  }, [authLoading, user, modal, router]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setModal(null);
    }
    if (modal) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal]);

  function openModal(next: "login" | "register") {
    setError("");
    setInfo("");
    setModal(next);
  }

  async function handleLogin(e: React.FormEvent) {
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
      const message = err instanceof Error ? err.message : "Unable to sign in.";
      setError(message);
      if (message.toLowerCase().includes("verify your email")) {
        setInfo("Enter the 6-digit OTP sent to your email or tap Resend.");
        setModal("verify");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setInfo("");
    try {
      const res = await apiRequest<{
        tokens: { access: string; refresh: string } | null;
        requires_email_otp?: boolean;
        requires_owner_approval?: boolean;
        message?: string;
      }>("/auth/register/", {
        method: "POST",
        body: JSON.stringify({
          display_name: displayName.trim(),
          email: email.trim().toLowerCase(),
          password,
          department: department.trim(),
          degree: "B.Tech",
          admission_year: admissionYear ? Number(admissionYear) : null,
          role,
          approval_note: approvalNote.trim(),
        }),
      });
      setInfo(res.message || "Check your email for the 6-digit OTP code.");
      setModal("verify");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await apiRequest<{
        detail?: string;
        tokens?: { access: string; refresh: string } | null;
        requires_owner_approval?: boolean;
      }>("/auth/verify-email/", {
        method: "POST",
        body: JSON.stringify({ email: email.trim().toLowerCase(), code: otpCode.trim() }),
      });
      if (res.requires_owner_approval || !res.tokens) {
        setInfo(
          res.detail ||
            "Email verified! Your non-college email request has been sent to the app owner for approval."
        );
        setModal("pending");
        return;
      }
      saveTokens(res.tokens.access, res.tokens.refresh);
      await refreshAuth();
      router.push("/messages");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid or expired OTP code.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResendOtp() {
    setLoading(true);
    setError("");
    setInfo("");
    try {
      const res = await apiRequest<{ detail: string }>("/auth/resend-otp/", {
        method: "POST",
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      setInfo(res.detail || "A fresh 6-digit OTP has been sent.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend OTP.");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleResult(res: GoogleAuthResponse) {
    setError("");
    if (res.requires_owner_approval || !res.tokens) {
      setInfo(
        res.message ||
          "Your non-college Google account is waiting for approval from the app owner."
      );
      setModal("pending");
      return;
    }
    saveTokens(res.tokens.access, res.tokens.refresh);
    await refreshAuth();
    router.push(res.is_new_user ? "/onboarding" : "/messages");
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <header className="topbar">
        <Link href="/" className="brand-link">
          <img src="/almalink-logo-120.png" alt="AlmaLink MNIT" className="brand-icon" />
          <span>AlmaLink MNIT</span>
        </Link>
        <div className="topbar-actions">
          <button type="button" onClick={() => openModal("login")} className="btn btn-sm">
            Sign In
          </button>
          <button type="button" onClick={() => openModal("register")} className="btn btn-primary btn-sm">
            Join Network
          </button>
        </div>
      </header>

      <section className="landing-hero" style={{ flex: 1, minHeight: "calc(100vh - 64px)" }}>
        <img
          src="/assets/02-responsive-web/01-web-landing-hero-1440x900.svg"
          alt="AlmaLink MNIT Jaipur panorama featuring Hawa Mahal, Hostels, Prabha Bhawan, Main Gate, VLTC, and Sports Grounds"
          className="panorama"
        />
        <div className="inner">
          <span className="pill">Independent Student-Built Network · Jaipur, Rajasthan</span>
          <h1>One Campus. All Generations. One Network.</h1>
          <p className="lead">
            <strong>AlmaLink MNIT</strong> connects current students, postgraduate scholars, and verified alumni of MNIT Jaipur — from Hostels &amp; VLTC to global careers.
          </p>
          <div className="row" style={{ justifyContent: "center", flexWrap: "wrap" }}>
            <button type="button" onClick={() => openModal("register")} className="btn btn-primary">
              Create Account <ArrowRight size={16} />
            </button>
            <button type="button" onClick={() => openModal("login")} className="btn">
              Sign In
            </button>
          </div>
          <p className="muted" style={{ marginTop: 14, fontWeight: 600, letterSpacing: "0.08em" }}>
            CONNECT • LEARN • COLLABORATE • GROW
          </p>
        </div>
      </section>

      {modal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setModal(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 100,
            background: "rgba(19, 34, 61, 0.45)",
            backdropFilter: "blur(5px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            overflowY: "auto",
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 440,
              padding: 24,
              maxHeight: "92vh",
              overflowY: "auto",
              position: "relative",
              boxShadow: "0 20px 50px rgba(19, 34, 61, 0.25)",
            }}
          >
            <button
              type="button"
              className="icon-btn"
              onClick={() => setModal(null)}
              aria-label="Close popup"
              style={{ position: "absolute", top: 14, right: 14 }}
            >
              <X size={16} />
            </button>

            <span className="pill">@mnit.ac.in Instant · Others Need Approval</span>
            <h2 style={{ margin: "10px 0 4px", fontSize: 22 }}>
              {modal === "login"
                ? "Sign in to AlmaLink MNIT"
                : modal === "register"
                  ? "Join AlmaLink MNIT"
                  : modal === "verify"
                    ? "Verify Your Email (OTP)"
                    : "Pending Owner Approval"}
            </h2>
            <p className="muted" style={{ margin: "0 0 14px" }}>
              {modal === "login"
                ? "Chat with MNIT students & alumni using your college email or Google."
                : modal === "register"
                  ? "Use @mnit.ac.in for instant access; non-college emails go to the owner."
                  : modal === "verify"
                    ? "Enter the 6-digit random OTP sent to your email."
                    : "We'll notify you once the app owner approves your request."}
            </p>

            {(modal === "login" || modal === "register") && (
              <>
                <GoogleSignInButton
                  role={role}
                  department={department}
                  approvalNote={approvalNote}
                  onSuccess={handleGoogleResult}
                  onError={(m) => { setInfo(""); setError(m); }}
                />
                <div className="divider" style={{ margin: "14px 0" }} />
              </>
            )}

            {modal === "login" && (
              <form onSubmit={handleLogin} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <input
                  className="input"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="Email (name@mnit.ac.in)"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <input
                  className="input"
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button type="submit" disabled={loading} className="btn btn-primary" style={{ width: "100%" }}>
                  {loading ? "Signing in..." : "Sign In"}
                </button>
                <div className="row-between muted" style={{ marginTop: 4 }}>
                  <button
                    type="button"
                    onClick={() => openModal("register")}
                    style={{ border: 0, background: "transparent", color: "var(--primary)", fontWeight: 600, cursor: "pointer", padding: 0 }}
                  >
                    Create account
                  </button>
                  <Link href="/forgot-password">Forgot password?</Link>
                </div>
              </form>
            )}

            {modal === "register" && (
              <form onSubmit={handleRegister} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <input className="input" required placeholder="Full Name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
                <input className="input" type="email" required placeholder="College Email (name@mnit.ac.in)" value={email} onChange={(e) => setEmail(e.target.value)} />
                {nonCollege && (
                  <div style={{ background: "var(--warning-soft)", color: "var(--warning-ink)", padding: "8px 10px", borderRadius: 8, fontSize: 12 }}>
                    <strong>Non-college email:</strong> Account will wait for app owner approval.
                  </div>
                )}
                <input className="input" type="password" required minLength={8} placeholder="Password (min 8 chars)" value={password} onChange={(e) => setPassword(e.target.value)} />
                <div className="grid-2" style={{ gap: 8 }}>
                  <select className="select" value={role} onChange={(e) => setRole(e.target.value)}>
                    <option value="student">Current Student</option>
                    <option value="postgraduate">Postgraduate</option>
                    <option value="alumni">Alumni</option>
                  </select>
                  <input className="input" type="number" min={1963} max={2035} placeholder="Batch Year" value={admissionYear} onChange={(e) => setAdmissionYear(e.target.value)} />
                </div>
                <input className="input" placeholder="Department / Branch" value={department} onChange={(e) => setDepartment(e.target.value)} />
                {nonCollege && (
                  <input className="input" placeholder="Reason / Relation to MNIT (for owner)" value={approvalNote} onChange={(e) => setApprovalNote(e.target.value)} />
                )}
                <button type="submit" disabled={loading} className="btn btn-primary" style={{ width: "100%" }}>
                  {loading ? "Submitting..." : "Create Account & Send OTP"}
                </button>
                <div style={{ textAlign: "center" }}>
                  <button
                    type="button"
                    onClick={() => openModal("login")}
                    className="muted"
                    style={{ border: 0, background: "transparent", cursor: "pointer", padding: 0, fontWeight: 600 }}
                  >
                    Already have an account? <span style={{ color: "var(--primary)" }}>Sign In</span>
                  </button>
                </div>
              </form>
            )}

            {modal === "verify" && (
              <form onSubmit={handleVerifyOtp} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <input
                  className="input"
                  required
                  maxLength={6}
                  minLength={6}
                  pattern="[0-9]{6}"
                  placeholder="Enter 6-digit OTP"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                />
                <button type="submit" disabled={loading} className="btn btn-primary">
                  {loading ? "Verifying..." : nonCollege ? "Verify Email & Request Approval" : "Verify & Open Chats"}
                </button>
                <button type="button" disabled={loading} className="btn btn-sm" onClick={handleResendOtp}>
                  Resend 6-digit OTP
                </button>
              </form>
            )}

            {modal === "pending" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ background: "var(--warning-soft)", color: "var(--warning-ink)", padding: 12, borderRadius: 10, fontSize: 13 }}>
                  {info}
                </div>
                <button type="button" className="btn btn-primary" onClick={() => openModal("login")}>
                  Back to Sign In
                </button>
              </div>
            )}

            {info && modal !== "pending" && (
              <div className="pill" style={{ display: "block", marginTop: 10, background: "var(--success-soft)", color: "var(--success-ink)" }}>
                {info}
              </div>
            )}
            {error && (
              <p className="muted" style={{ marginTop: 10, color: "var(--danger-ink)", fontWeight: 600 }}>
                {error}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
