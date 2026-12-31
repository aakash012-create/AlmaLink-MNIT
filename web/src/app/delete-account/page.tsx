import Link from "next/link";

export const metadata = {
  title: "Delete Account — AlmaLink MNIT",
  description: "How to delete your AlmaLink MNIT account and associated personal data.",
};

export default function DeleteAccountPage() {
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

      <main style={{ maxWidth: 760, margin: "0 auto", padding: "28px 18px 64px" }}>
        <div className="card" style={{ padding: "28px 26px", lineHeight: 1.65 }}>
          <span className="pill">Account &amp; Data Deletion</span>
          <h1 style={{ margin: "12px 0 6px" }}>Delete Your AlmaLink MNIT Account</h1>
          <p className="muted" style={{ marginTop: 0 }}>
            You can deactivate and request deletion of your account and personal data at any time.
          </p>

          <div className="divider" />

          <h3>Option 1: Delete directly inside the app / website</h3>
          <ol>
            <li>Sign in to <Link href="/login" style={{ color: "var(--primary)", fontWeight: 600 }}>AlmaLink MNIT</Link>.</li>
            <li>Open <strong>Privacy &amp; Settings</strong> (<code>/settings</code>).</li>
            <li>Under <strong>Account Deletion</strong>, confirm deletion to immediately deactivate your account and sign out.</li>
          </ol>

          <h3>Option 2: Email deletion request (if you cannot sign in)</h3>
          <p>
            Send an email from your registered address to{" "}
            <a href="mailto:aakashkumarm.012@gmail.com?subject=AlmaLink%20MNIT%20Account%20Deletion%20Request" style={{ color: "var(--primary)", fontWeight: 600 }}>
              aakashkumarm.012@gmail.com
            </a>{" "}
            with the subject <strong>&quot;AlmaLink MNIT Account Deletion Request&quot;</strong>. We will process permanent removal within 7 days.
          </p>

          <h3>What gets deleted</h3>
          <ul>
            <li>Account credentials, email verification tokens, profile information, and active sessions are deactivated and queued for deletion.</li>
            <li>Minimal moderation/audit records may be retained only as required for safety, fraud prevention, or legal compliance.</li>
          </ul>

          <div className="divider" />
          <div className="row-between muted">
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/terms">Terms of Service</Link>
            <Link href="/">Back home</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
