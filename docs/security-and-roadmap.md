# Security Baseline, Threat Tests & Launch Roadmap

## Implemented Controls (Blueprint Page 11)
- **Passwords**: Argon2 hashing (`Argon2PasswordHasher` primary, PBKDF2 fallback) + Django password validators.
- **Auth**: Short-lived JWT access (30m) + rotating, blacklisted refresh tokens (7d).
- **Authorization**: Server-side role checks (`IsModeratorOrAdmin`), ownership checks (`IsOwnerOrReadOnly`), and conversation membership checks (anti-IDOR) on both REST and WebSocket endpoints.
- **Privacy**: Public profile serializer strictly excludes `private_phone`, `enrollment_ref`, and opt-out `email`.
- **Upload Safety**: Allow-listed extensions (`.jpg`, `.jpeg`, `.png`, `.webp`, `.pdf`), MIME checks, 5 MB limit, and opaque UUID storage keys.
- **Abuse Controls**: DRF throttles (`anon`, `user`, `auth`, `report`), block enforcement across feed/directory/chat, report queue, and immutable `AuditLog`.
- **Transport/Headers**: Strict CORS allow-list, `X_FRAME_OPTIONS=DENY`, `nosniff`, referrer policy, and HTTPS/HSTS/secure cookies automatically enforced when `DJANGO_DEBUG=false`.

## Legal & Institutional Readiness Checklist (Before Public Launch)
- Obtain written permission before using official MNIT logos, branding, or institute-provided data.
- Clearly keep independent student-built platform labeling until formally authorized.
- Review obligations under India's **DPDP framework** and intermediary guidelines with qualified legal counsel (privacy notice, terms of use, community guidelines, retention schedule, grievance contact, account deletion & data-request flows).

## 12-Week Implementation Roadmap Status
- Weeks 1–8 foundations implemented as runnable modular codebase (`backend/` + `web/` + `docs/` + `figma-assets/`).
- Weeks 9–10 Flutter Android client scaffolded in `android/` (requires local Flutter SDK installation to build APK/AAB).
- Weeks 11–12 recommended next: configure staging PostgreSQL + Redis + S3 + SMTP + Sentry, run load/penetration tests, and launch the 50–100 student pilot.
