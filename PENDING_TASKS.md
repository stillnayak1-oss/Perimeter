# Perimeter — Implementation Status, API Map, Database & Auth Guide

This document tracks what has been completed and what only requires **external service credentials / dashboard configuration** (Render, Vercel, OAuth, S3/R2, Resend/SES, FCM/APNs) to go live.

---

## 1. Database Status (Neon PostgreSQL + PostGIS & Redis)

### Completed
- **Neon Project Linked**: Project `twilight-forest-67047287` (org `org-shy-rice-39622935`) linked via `neon init`, `.env.local` populated, and `neon.ts` configured.
- **Prisma Migrations & PostGIS Applied on Neon**:
  - `0001_init` (extensions `postgis`, `pgcrypto`, `pg_trgm`, `citext` + all tables/enums) applied.
  - `0002_postgis_indexes_and_partitions` (GIST indexes, trigram index, partitioned `activity_points`, spatial constraints) applied.
  - `apps/api/prisma/seed.ts` executed on Neon (13 users including `@atul_runner`, 9 territories, 28 activities, 9 captures, 7 achievements, 1 active season).
- **Env Bridging**: `apps/api/src/config/loadDotenv.ts` and `apps/api/prisma/run-prisma.mjs` automatically load `.env` / `.env.local` and bridge `DATABASE_URL_UNPOOLED` ↔ `DIRECT_DATABASE_URL`.
- **Automated Maintenance (`apps/api/src/lib/maintenance.ts`)**:
  - Auto-creates monthly `activity_points_YYYY_MM` partitions on startup and in maintenance jobs.
  - Expires `protected` territory shields when `protected_until <= NOW()`.
  - Marks inactive territories (`30+` days) as `decaying` and cleans up expired sessions & old GPS points beyond `GPS_RETENTION_DAYS`.
- **Optional Redis Support**: `REDIS_URL` is optional in `apps/api/src/config/env.ts` so the API runs smoothly even before provisioning a managed Redis instance (Render Key Value / Upstash), and enables BullMQ workers + Socket.IO Redis adapter + rate-limit store automatically whenever `REDIS_URL` is set.

### Remaining External Setup
- [ ] **Render Environment Variables**: Copy Neon's pooled URL (`DATABASE_URL`) and direct/unpooled URL (`DIRECT_DATABASE_URL`) into Render service settings.
- [ ] **Optional Managed Redis**: Provision Render Key Value or Upstash Redis and set `REDIS_URL` in Render for multi-instance Socket.IO + BullMQ workers.

---

## 2. Authentication & Security Status

### Completed
- **Email/Username + Argon2id Password Auth**: `/v1/auth/register`, `/v1/auth/login`, `/v1/auth/refresh` (with reuse detection), `/v1/auth/logout`.
- **Google & Apple OAuth (Backend + Frontend)**:
  - Backend JWKS verification in `apps/api/src/modules/auth/auth.service.ts`.
  - Frontend SDK integration in `apps/web/src/features/auth/oauthClient.ts`, `LoginPage.tsx`, and `RegisterPage.tsx` (automatically enabled when `GOOGLE_CLIENT_ID` / `APPLE_CLIENT_ID` are set in backend env and exposed safely via `GET /v1/config`).
- **Forgot Password & Reset Password (End-to-End)**:
  - `PerimeterApiClient.forgotPassword()` & `PerimeterApiClient.resetPassword()` added in `packages/shared/src/client.ts`.
  - `LoginPage.tsx` recovery modal calls `POST /v1/auth/forgot-password`.
  - `apps/web/src/features/auth/ResetPasswordPage.tsx` (`/reset-password`) submits reset code + new password to `POST /v1/auth/reset-password`.
- **Transactional Mailer (`apps/api/src/lib/mailer.ts`)**:
  - Supports `console` (dev), `resend` (`RESEND_API_KEY`), and `ses` (AWS SES v2 SigV4 using `AWS_SES_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`).

### Remaining External Setup / Optional Hardening
- [ ] **OAuth Credentials**: Add `GOOGLE_CLIENT_ID` and/or `APPLE_CLIENT_ID` in Render environment variables to enable social sign-in buttons in production.
- [ ] **Email Provider Credentials**: Set `MAILER_PROVIDER=resend` + `RESEND_API_KEY` (or `ses` + AWS keys) and `MAILER_FROM` in Render so password reset emails deliver to real inboxes.
- [ ] **Optional Future Enhancement**: Email verification token flow on registration and `HttpOnly` cookie refresh tokens if migrating away from `localStorage`.

---

## 3. API & Feature Implementation Map (Completed)

### Backend APIs & Workers
- **Public Profile (`GET /v1/users/:username`)**: Now returns real `distanceM`, privacy-filtered & 200m-trimmed `recentActivities`, real territory GeoJSON `geometry`, and `achievements`.
- **Territories (`GET /v1/territories/mine`, `GET /v1/territories/:id`)**: Now return `geometry` GeoJSON for card mini-maps and capture previews.
- **Activities (`POST /v1/activities/:id/finish`)**: Now returns `beforeGeometry`, `afterGeometry`, and `territoryExpansionPct` for Before → After territory comparison.
- **Leaderboard (`GET /v1/leaderboard`)**: Implements PostGIS `ST_DWithin` filtering for `nearby` (25 km), `city` (50 km), and `country` (500 km), `Season` table windowing for `period=season`, and `LeaderboardSnapshot` persistence via `recomputeGlobalSnapshots()`.
- **Capture Expiry & Workers (`apps/api/src/workers/worker.ts`)**: All 7 `QUEUE_NAMES` (`NIGHTLY_CLEANUP` cron, `CAPTURE_EXPIRE`, `LEADERBOARD_RECOMPUTE`, `ACHIEVEMENT_EVAL`, `NOTIFICATIONS_DISPATCH`, `ACTIVITY_FINALIZE`, `TERRITORY_THUMBNAIL`) are registered; `beginCapture` schedules delayed `CAPTURE_EXPIRE` jobs.
- **Push Notifications (`apps/api/src/lib/push.ts`)**: Real FCM HTTP v1 & APNs HTTP/2 JWT dispatch implemented via `jose` (activates when `FCM_*` / `APNS_*` keys are provided).
- **Observability (`apps/api/src/lib/telemetry.ts`)**: Sentry (`SENTRY_DSN`) + OpenTelemetry `NodeSDK` (`OTEL_EXPORTER_OTLP_ENDPOINT`) wired with graceful shutdown.

### Frontend Live Data Wiring (Zero Mock Leaks in `VITE_USE_MOCKS=false`)
- `App.tsx`: Syncs current user via `apiClient.getMe()`, adds `/reset-password` route, and no longer falls back to `MOCK_ATUL_USER` in live mode.
- `ActivitiesPage.tsx`: Calls `apiClient.listActivities` and `apiClient.getSettings` instead of returning `MOCK_ACTIVITIES` / `MOCK_SETTINGS`.
- `ActiveActivityPage.tsx`: Queries real viewport territories from `/v1/map/territories` and records accurate offline metrics without mock coordinates/XP.
- `ActivityResultPage.tsx`: Renders real `beforeGeometry`, `afterGeometry`, `routeGeoJson`, and `territoryExpansionPct` from API response.
- `HomePage.tsx`: Uses real `listMyTerritories` geometry, latest activity route, and weekly area gained badge.
- `MapPage.tsx` & `MapView.tsx`: Uses browser geolocation, real `searchMap` dropdown, real `getTerritoryStats` age, dynamic `mapStyle` switching (`tactical_dark`, `obsidian`, `satellite_hybrid`), and removes hardcoded mock route/location in live mode.
- `CapturePage.tsx`: Fetches real target territory geometry and user's real total area on capture completion.
- `MyTerritoriesPage.tsx`: Uses `geometry` from `GET /v1/territories/mine`.
- `PlayersPage.tsx`: Uses live geolocation, calls `apiClient.searchUsers`, and includes a full **Friends** management tab (`/v1/friends`, accept, cancel/remove).
- `ProfilePage.tsx`: Uses real profile stats/activities/achievements, adds **Edit Profile + S3/MinIO Avatar Upload** (`PATCH /v1/me`, `PUT /v1/me/avatar`) and **Report Player** (`POST /v1/reports`).
- `SettingsPage.tsx`: Downloads `perimeter-account-export.json` on GDPR deletion and includes browser push token registration (`POST /v1/devices`).

*(Note: Offline demo mode `VITE_USE_MOCKS=true` remains intact for frontend-only previews and Playwright E2E tests.)*

---

## 4. Deployment Checklist (Render + Vercel)

- [ ] **Render (`render.yaml`)**: Deploy Web Service (`perimeter-api`), set `DATABASE_URL`, `DIRECT_DATABASE_URL`, `CORS_ORIGINS` (Vercel URL), and any optional S3/R2, Redis, Mailer, OAuth, Push, or Sentry keys.
- [ ] **Vercel (`apps/web/vercel.json`)**: Import repo with Root Directory `apps/web`, set `VITE_API_URL` and `VITE_WS_URL` to your Render API URL, and `VITE_USE_MOCKS=false`.
- [ ] **Object Storage (Avatar Uploads)**: Provision an AWS S3 or Cloudflare R2 bucket (with CORS allowing `PUT` from your Vercel origin) and set `S3_*` variables on Render.
