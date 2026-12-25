# AlmaLink MNIT

> **One Campus. All Generations. One Network.**  
> *Connect • Learn • Collaborate • Grow*

An **independent, student-built digital community** connecting MNIT Jaipur current students, postgraduate scholars, and verified alumni — built according to the **AlmaLink MNIT Product Blueprint (v1.0)** with **zero demo data**: all web and Android screens read and write directly against the live Django REST & WebSocket API.

*(Notice: Independent student-built concept. Not officially affiliated with or endorsed by MNIT Jaipur without written authorization.)*

## Repository Layout
```
AlmaLink MNIT/
├── backend/       # Django 5.2 + DRF + SimpleJWT + Channels WebSocket + OpenAPI
├── web/           # Next.js 15 + TypeScript responsive web app (17 live routes)
├── android/       # Flutter Android client (Splash, Login, live Bottom Nav shell)
├── figma-assets/  # 31 validated Rajasthan & MNIT Jaipur SVGs + preview.html
└── docs/          # architecture.md, api.md, database.md, security-and-roadmap.md
```

## Quick Start

### 1. Backend API (Django + SQLite dev / PostgreSQL prod)
```powershell
cd backend
copy .env.example .env
python manage.py migrate
python manage.py createsuperuser   # create your own admin/moderator account
uvicorn config.asgi:application --reload --port 8000
```
- Health check: `http://localhost:8000/healthz`
- OpenAPI / Swagger UI: `http://localhost:8000/api/docs/`
- Email OTP codes print to the backend console in dev (`EMAIL_BACKEND=console`). Configure SMTP env vars in production.

Run automated security & lifecycle tests:
```powershell
cd backend
python manage.py test apps.accounts.tests
```

### 2. Web App (Next.js + TypeScript)
```powershell
cd web
copy .env.example .env.local
npm install
npm run dev
```
Open `http://localhost:3000`, register a real account at `/register`, verify your 6-digit OTP from the backend console/email, complete `/onboarding`, and start using every module live.

### 3. Android App (Flutter)
```powershell
cd android
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:8000/api/v1
```
*(Install the Flutter SDK locally to compile Android APKs.)*

### 4. Figma Heritage Asset Pack
Open [`figma-assets/preview.html`](figma-assets/preview.html) in your browser to browse, customize palettes, and copy any of the 31 editable vector SVGs directly into Figma (`Ctrl+V`).
