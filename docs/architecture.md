# AlmaLink MNIT — Architecture Overview

> Independent student-built product concept. Obtain written authorization before using official MNIT logos, branding, or implying official institute endorsement.

## Modular Monolith Approach
Both **Next.js (Web)** and **Flutter (Android)** call one versioned Django REST API (`/api/v1/`) plus authenticated WebSockets (`/ws/chat/{conversation_id}/`).

| Layer | Technology | Path |
|---|---|---|
| Web Client | Next.js 15 + TypeScript | `web/` |
| Android Client | Flutter (Dart) | `android/` |
| Backend API | Django 5.2 + DRF + SimpleJWT + drf-spectacular | `backend/` |
| Real-time Chat | Django Channels (+ Redis in staging/prod) | `backend/apps/messaging/` |
| Database | PostgreSQL (`DATABASE_URL`) · SQLite dev fallback | `backend/config/settings.py` |
| Object Storage | S3-compatible private bucket (`storage_key` only) | `backend/common/uploads.py` |
| Heritage Assets | 31 validated MNIT & Rajasthan vector SVGs | `figma-assets/` & `web/public/assets/` |

## Domain Boundaries (`backend/apps/`)
- **MVP**: `accounts`, `verification`, `profiles`, `feed`, `comments`, `connections`, `mentorship`, `alumni`, `opportunities`, `messaging`, `notifications`, `moderation`
- **Phase 2**: `events`, `projects`, `marketplace`, `lost_found`, `knowledge`
- **Later**: `memories` (plus Skill Graph explorer inside Web Modules)

## Request & Auth Flow
1. Web / Android send `Authorization: Bearer <access_jwt>` (30m lifetime).
2. Refresh tokens rotate and blacklist previous tokens on use.
3. WebSocket chat parses `?token=<access_jwt>`, verifies DB membership inside `ChatConsumer.connect()` and on every `receive()`, and derives `sender` strictly from the authenticated session (never trusting client payload).
