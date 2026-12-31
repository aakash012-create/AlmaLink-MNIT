import Link from "next/link";

export const metadata = {
  title: "Terms of Service — AlmaLink MNIT",
  description: "Terms of Service and community rules for AlmaLink MNIT.",
};

export default function TermsOfServicePage() {
  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", color: "var(--ink)" }}>
      <header className="topbar">
        <Link href="/" className="brand-link">
          <img src="/almalink-logo-120.png" alt="AlmaLink MNIT" className="brand-icon" />
          <span>AlmaLink MNIT</span>
        </Link>
        <div className="topbar-actions">
          <Link href="/privacy" className="btn btn-sm">Privacy</Link>
          <Link href="/login" className="btn btn-primary btn-sm">Sign In</Link>
        </div>
      </header>

      <main style={{ maxWidth: 820, margin: "0 auto", padding: "28px 18px 64px" }}>
        <div className="card" style={{ padding: "28px 26px", lineHeight: 1.65 }}>
          <span className="pill">Legal · Last Updated: December 2026</span>
          <h1 style={{ margin: "12px 0 6px" }}>Terms of Service</h1>
          <p className="muted" style={{ marginTop: 0 }}>
            By creating an account or using <strong>AlmaLink MNIT</strong>, you agree to these terms. AlmaLink MNIT is an independent student-built network and not an official MNIT Jaipur institute system.
          </p>

          <div className="divider" />

          <h3>1. Eligibility &amp; Verification</h3>
          <p>
            Users signing up with an <code>@mnit.ac.in</code> email receive access after verifying their email with a 6-digit OTP (or via college Google Sign-In). Non-college email accounts must verify their email OTP first and receive approval from the app owner.
          </p>

          <h3>2. Community Conduct</h3>
          <p>You agree <strong>not</strong> to post or share:</p>
          <ul>
            <li>Harassment, hate speech, threats, impersonation, or doxxing of students, alumni, or faculty.</li>
            <li>Illegal content, malware, spam, phishing links, or sexually explicit / harmful content.</li>
            <li>Content that infringes others&apos; copyright or misrepresents you as an official university spokesperson.</li>
          </ul>

          <h3>3. Moderation &amp; Enforcement</h3>
          <p>
            Members can report or block abusive accounts and content. Moderators and the app owner may remove violating content, reject access requests, or suspend accounts to keep the campus community safe.
          </p>

          <h3>4. Sponsored Content</h3>
          <p>
            AlmaLink MNIT may display clearly labeled <strong>Sponsored</strong> banners and advertisements. External links open third-party websites outside our control.
          </p>

          <h3>5. Account Termination</h3>
          <p>
            You may deactivate and request deletion of your account at any time on{" "}
            <Link href="/delete-account" style={{ color: "var(--primary)", fontWeight: 600 }}>/delete-account</Link> or inside <strong>Settings</strong>.
          </p>

          <h3>6. Contact</h3>
          <p>
            Support &amp; moderation contact:{" "}
            <a href="mailto:aakashkumarm.012@gmail.com" style={{ color: "var(--primary)", fontWeight: 600 }}>
              aakashkumarm.012@gmail.com
            </a>
          </p>

          <div className="divider" />
          <div className="row-between muted">
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/delete-account">Delete Account</Link>
            <Link href="/">Back home</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
