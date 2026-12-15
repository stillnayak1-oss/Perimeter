# Perimeter REST & Realtime API Reference

Base URL: `/v1`  
OpenAPI 3.0 Spec: `docs/openapi.json` (interactive Swagger UI at `/docs` when API is running).

All responses use a consistent JSON envelope `{ "data": ... }` (with optional `"meta": { "nextCursor", "hasMore" }` for cursor-paginated endpoints).  
All errors use **RFC 7807 Problem Details** (`application/problem+json`) with stable `code` keys (`GPS_SIGNAL_LOST`, `SYNC_PAUSED`, `MAP_UNAVAILABLE`, `TERRITORY_PROTECTED`, `FRIENDLY_FIRE_DISABLED`, `TOKEN_EXPIRED`, `TOKEN_REUSED`, `ACTIVITY_FLAGGED`, etc.) mapped by `@perimeter/shared` to friendly UI messages.

---

## Authentication (`/v1/auth/*`)
- `POST /v1/auth/register` — Create account with Argon2id password hash, default settings, and session tokens
- `POST /v1/auth/login` — Authenticate by email/username + password
- `POST /v1/auth/refresh` — Rotate refresh token (reuse revokes all user sessions with `TOKEN_REUSED`)
- `POST /v1/auth/logout` — Revoke session
- `POST /v1/auth/oauth/google` — Verify Google ID token via JWKS
- `POST /v1/auth/oauth/apple` — Verify Apple ID token via JWKS
- `POST /v1/auth/forgot-password` — Dispatch reset code via `Mailer`
- `POST /v1/auth/reset-password` — Reset password and revoke all active sessions

## Users, Profiles & Settings (`/v1/me`, `/v1/users/*`)
- `GET /v1/me` / `PATCH /v1/me`
- `PUT /v1/me/avatar` — Presigned expiring S3/MinIO upload URL restricted by MIME & size
- `GET /v1/me/settings` / `PATCH /v1/me/settings` — Units, map style, reduced motion, notifications, privacy visibility & live location mode
- `DELETE /v1/me` — GDPR data export + account anonymization/deletion
- `GET /v1/users/:username` — Privacy-filtered profile, stats, and territories
- `GET /v1/users/search?q=` — Trigram/prefix player search (excludes blocked users)

## Home & Activities (`/v1/home`, `/v1/activities/*`)
- `GET /v1/home` — Territory summary, today/weekly stats, nearby summary, recent activities
- `POST /v1/activities` — Start activity (idempotent by `clientActivityId`)
- `POST /v1/activities/:id/points` — Batched GPS points (idempotent by `(activity_id, seq)`)
- `POST /v1/activities/:id/pause` / `POST /v1/activities/:id/resume` / `POST /v1/activities/:id/discard`
- `POST /v1/activities/:id/finish` — Server anti-cheat scoring + PostGIS territory delta + capture evaluation + XP/achievements
- `POST /v1/activities/sync` — Ordered bulk offline upload returning per-activity `synced | duplicate | failed`
- `GET /v1/activities` / `GET /v1/activities/:id` — Privacy-filtered (200 m start/end route trim for non-owners)

## Map, Territories & Capture
- `GET /v1/map/territories?bbox=&zoom=` — Zoom-aware `ST_SimplifyPreserveTopology`, Redis tile cache, privacy filtered
- `GET /v1/map/players/nearby?lat=&lng=&radius=` — Privacy-filtered, coarsened (~110 m grid) positions
- `GET /v1/map/search?q=`
- `GET /v1/territories/mine?status=`, `GET /v1/territories/:id`, `PATCH /v1/territories/:id`, `GET /v1/territories/:id/history`, `GET /v1/territories/:id/stats`
- `GET /v1/captures/available?activityId=`, `POST /v1/captures`, `GET /v1/captures/:id`, `POST /v1/captures/:id/abort`

## Social, Notifications, Safety & System
- `GET /v1/leaderboard?scope=&period=&category=`
- `GET/POST/DELETE /v1/friends` + `POST /v1/friends/:id/accept`
- `GET /v1/achievements`
- `GET /v1/notifications`, `POST /v1/notifications/:id/read`, `POST /v1/notifications/read-all`, `POST /v1/devices`
- `POST /v1/reports`, `POST /v1/users/:id/block`
- `GET /health`, `GET /ready`, `GET /v1/config`

## WebSocket Namespace (`/realtime`)
Authenticated via `handshake.auth.token` (Bearer JWT), supports `lastEventId` replay on reconnect, and Redis adapter pub/sub across API replicas:
- **Client → Server**: `location:update`, `map:subscribe`, `map:unsubscribe`
- **Server → Client**: `activity:metrics`, `territory:preview`, `capture:progress`, `capture:state`, `territory:under_attack`, `territory:captured`, `territory:expanded`, `nearby:players`, `notification:new`, `sync:status`
