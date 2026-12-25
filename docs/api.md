# AlmaLink MNIT — API Specification (`/api/v1/`)

Interactive OpenAPI / Swagger UI is served automatically by Django at **`/api/docs/`** (schema JSON/YAML at **`/api/schema/`**).

## Key Endpoints

| Method & Endpoint | Purpose | Auth / Notes |
|---|---|---|
| `GET /healthz` | Liveness check | Public |
| `POST /api/v1/auth/register/` | Create user + profile + OTP | Public, throttled (`auth`) |
| `POST /api/v1/auth/login/` | Obtain JWT access + refresh pair | Public, throttled (`auth`) |
| `POST /api/v1/auth/refresh/` | Rotate refresh token | Public, blacklist-on-rotate |
| `POST /api/v1/auth/logout/` | Blacklist refresh token | Authenticated |
| `POST /api/v1/auth/verify-email/` | Verify 6-digit OTP | Public |
| `POST /api/v1/auth/password-reset/` | Request reset OTP | Public |
| `POST /api/v1/auth/password-reset/confirm/` | Confirm reset OTP & new password | Public |
| `GET/DELETE /api/v1/auth/me/` | Current account & soft deletion | Authenticated |
| `GET/PATCH /api/v1/profile/me/` | Own profile (includes private fields) | Authenticated |
| `GET /api/v1/users/` | Search directory (`q`, `department`, `year`, `skill`) | Excludes blocks & private profiles |
| `GET /api/v1/users/{user_id}/` | Public profile (NO phone/enrollment leak) | Authenticated |
| `GET/POST /api/v1/verification/` | Submit/list verification requests | Allow-listed upload validation |
| `GET /api/v1/admin/verifications/` | Review queue | Moderator / Admin only |
| `POST /api/v1/admin/verifications/{id}/review/` | Approve/reject (supports student→alumni transition) | Moderator / Admin + AuditLog |
| `GET/POST /api/v1/connections/` | List/send requests (409 on duplicates) | Block-enforced |
| `POST /api/v1/connections/{id}/respond/` | `accept`, `decline`, or `withdraw` | Ownership enforced |
| `POST /api/v1/follows/{user_id}/` | Toggle follow | Authenticated |
| `GET/POST /api/v1/blocks/` | List/create block | Enforced across feed/directory/chat |
| `GET/POST /api/v1/posts/` | Feed list/create (`post_type`, `q`, `bookmarked`) | Block-filtered |
| `POST /api/v1/posts/{id}/like/` & `bookmark/` | Toggle like / bookmark | Unique DB constraints |
| `GET/POST /api/v1/posts/{id}/comments/` | List/create comments | Authenticated |
| `GET /api/v1/mentors/` & `GET/POST /api/v1/mentorship/requests/` | Mentor discovery & requests | Authenticated |
| `GET /api/v1/alumni/` & `GET/PATCH /api/v1/alumni/me/` | Alumni directory & career stories | Authenticated |
| `GET/POST /api/v1/opportunities/` & `apply/` | Browse/save/apply (idempotent) | Unique DB constraint |
| `GET/POST /api/v1/conversations/` & `messages/` | Private messaging | Strict membership check (403 IDOR guard) |
| `WS /ws/chat/{conversation_id}/?token=<jwt>` | Real-time WebSocket chat | Membership check on connect & send |
| `GET /api/v1/events/`, `projects/`, `marketplace/`, `lost-found/`, `knowledge/`, `memories/` | Phase 2 & Later modules | Authenticated |
| `POST /api/v1/reports/`, `GET /api/v1/admin/reports/`, `GET /api/v1/admin/audit-logs/` | Trust, safety & immutable audit logs | Moderator / Admin for queues & logs |
