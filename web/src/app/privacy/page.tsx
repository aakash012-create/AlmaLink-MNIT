import Link from "next/link";

export const metadata = {
  title: "Privacy Policy — AlmaLink MNIT",
  description: "Privacy Policy for AlmaLink MNIT, an independent student-built community network.",
};

export default function PrivacyPolicyPage() {
  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", color: "var(--ink)" }}>
      <header className="topbar">
        <Link href="/" className="brand-link">
          <img src="/almalink-logo-120.png" alt="AlmaLink MNIT" className="brand-icon" />
          <span>AlmaLink MNIT</span>
        </Link>
        <div className="topbar-actions">
          <Link href="/terms" className="btn btn-sm">Terms</Link>
          <Link href="/login" className="btn btn-primary btn-sm">Sign In</Link>
        </div>
      </header>

      <main style={{ maxWidth: 820, margin: "0 auto", padding: "28px 18px 64px" }}>
        <div className="card" style={{ padding: "28px 26px", lineHeight: 1.65 }}>
          <span className="pill">Legal · Last Updated: December 2026</span>
          <h1 style={{ margin: "12px 0 6px" }}>Privacy Policy</h1>
          <p className="muted" style={{ marginTop: 0 }}>
            <strong>AlmaLink MNIT</strong> is an independent student-built digital community for MNIT Jaipur students and alumni. It is not officially affiliated with or endorsed by MNIT Jaipur without written authorization.
          </p>

          <div className="divider" />

          <h3>1. Information We Collect</h3>
          <ul>
            <li><strong>Account details:</strong> full name, email address, role (student/postgraduate/alumni), department, batch year, and password hash (Argon2).</li>
            <li><strong>Google Sign-In data:</strong> when you choose Continue with Google, we receive your verified email address, display name, and profile image URL solely to authenticate your account.</li>
            <li><strong>Content you share:</strong> profile details, campus feed posts, comments, reels/videos, direct &amp; group messages, and uploaded photos/videos/files.</li>
            <li><strong>Sponsored ad metrics:</strong> anonymous aggregate impression and click counts for sponsored campus banners.</li>
          </ul>

          <h3>2. How We Use Your Information</h3>
          <ul>
            <li>To create and verify accounts (via college domain check, 6-digit email OTP, and owner approval for non-college emails).</li>
            <li>To deliver chats, groups, broadcasts, campus feed, reels, notifications, and moderation safety tools.</li>
            <li>To prevent spam, impersonation, and abuse through reporting, blocking, and audit logs.</li>
          </ul>

          <h3>3. Storage &amp; Service Providers</h3>
          <p>
            AlmaLink MNIT uses Vercel (web hosting), Render (API hosting), Neon PostgreSQL (database), Cloudinary (media storage when configured), and Google OAuth / Gmail API (sign-in and OTP emails). We do <strong>not</strong> sell your personal data to third parties.
          </p>

          <h3>4. Your Controls &amp; Account Deletion</h3>
          <p>
            You can edit your profile privacy settings inside <strong>Settings</strong>, block or report users, mute notifications or broadcast messages, and permanently request account deletion at any time via{" "}
            <Link href="/delete-account" style={{ color: "var(--primary)", fontWeight: 600 }}>/delete-account</Link> or from <strong>Settings → Account Deletion</strong>.
          </p>

          <h3>5. Security</h3>
          <p>
            Traffic is encrypted over HTTPS/WSS. Passwords are hashed with Argon2. Authentication uses signed JWT tokens, and private chats enforce strict server-side membership checks.
          </p>

          <h3>6. Contact</h3>
          <p>
            Questions or privacy requests:{" "}
            <a href="mailto:aakashkumarm.012@gmail.com" style={{ color: "var(--primary)", fontWeight: 600 }}>
              aakashkumarm.012@gmail.com
            </a>
          </p>

          <div className="divider" />
          <div className="row-between muted">
            <Link href="/terms">Terms of Service</Link>
            <Link href="/delete-account">Delete Account</Link>
            <Link href="/">Back home</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
