# Perimeter

**Perimeter** is a GPS-based multiplayer territory control web application (PWA). Players run, walk, or ride outdoors to claim closed-loop geographic zones, expand existing sectors, contest and capture rival territories, climb leaderboards, and unlock achievements—backed by PostGIS spatial geometry, real-time Socket.IO updates, and offline-first activity queuing.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Monorepo** | `pnpm` workspaces (`apps/*`, `packages/*`) + TypeScript 5.8 |
| **Backend API (`@perimeter/api`)** | Fastify 5, Zod + OpenAPI 3 (`@fastify/swagger`), Prisma 6, PostgreSQL 16 + PostGIS 3.4, Redis 7 (`ioredis`), BullMQ, Socket.IO (`/realtime` + Redis adapter), Argon2id + `jose` JWT, S3/MinIO (`@aws-sdk/client-s3`), Pino, Sentry |
| **Frontend Web (`@perimeter/web`)** | React 18, Vite 6, Tailwind CSS, Radix UI, TanStack Query, Zustand, React Hook Form, MapLibre GL JS, Socket.IO Client, Workbox PWA (`vite-plugin-pwa`), IndexedDB (`idb`) |
| **Shared (`@perimeter/shared`)** | Shared Zod schemas, DTO types, enums, RFC 7807 error codes, and typed `PerimeterApiClient` |
| **Testing & Tooling** | Vitest, Supertest, Testcontainers, Playwright (`@axe-core/playwright`), Storybook, k6, ESLint, Prettier |

---

## Repository Structure

```text
Perimeter-main/
├── apps/
│   ├── api/                    # Fastify REST & Socket.IO backend + Prisma/PostGIS
│   │   ├── prisma/             # Prisma schema, SQL migrations (PostGIS + partitions), seed.ts
│   │   └── src/
│   │       ├── config/         # Zod env validation & territory/XP gameplay constants
│   │       ├── lib/            # Prisma, Redis, BullMQ queues, Mailer, Push, Telemetry, Errors
│   │       ├── modules/        # auth, users, activities, map, territories, capture, social, privacy, health, realtime
│   │       └── workers/        # BullMQ background workers
│   └── web/                    # React + Vite + MapLibre PWA frontend
│       ├── e2e/                # Playwright E2E & accessibility specs
│       └── src/
│           ├── api/            # PerimeterApiClient instance & TanStack Query keys
│           ├── design-system/  # Reusable UI components & Storybook stories
│           ├── features/       # Auth, Home, Map, Activity, Capture, Territories, Leaderboard, Profile, Settings
│           ├── map/            # MapLibre GL JS view, layers, controls & SVG fallback
│           ├── mocks/          # Offline demo world data (VITE_USE_MOCKS=true)
│           ├── offline/        # IndexedDB queue & background sync engine
│           └── realtime/       # Socket.IO /realtime hook
├── packages/
│   ├── config/                 # Shared TypeScript configs
│   └── shared/                 # Shared schemas, enums, error codes, PerimeterApiClient
├── docs/                       # api.md, architecture.md, openapi.json, runbook.md, territory-rules.md
├── infra/                      # docker-compose.yml, Dockerfile.api, k6/load-test.js
├── migrations/                 # Reversible SQL down-migration scripts
├── .env.example                # Environment variable template
└── package.json                # Root workspace scripts
```

---

## Prerequisites

- **Node.js** `>= 20.0.0` (CI uses Node 22)
- **pnpm** `>= 9.0.0` (`packageManager: pnpm@12.29.0`)
- **Docker & Docker Compose** (for PostgreSQL 16 + PostGIS 3.4, Redis 7, and MinIO object storage)

---

## Quick Start (Local Development)

### 1. Install dependencies & configure environment

```bash
pnpm install
cp .env.example .env
```

> Make sure `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` in `.env` are at least 32 characters long.

### 2. Start backing services (PostGIS, Redis, MinIO)

```bash
docker compose -f infra/docker-compose.yml up -d postgres redis minio minio-init
```

*(Or run `docker compose -f infra/docker-compose.yml up` to run the API container inside Docker as well.)*

### 3. Generate Prisma client, run migrations, and seed demo data

```bash
pnpm db:generate
pnpm db:migrate
pnpm db:seed
```

The seed script (`apps/api/prisma/seed.ts`) creates:
- Primary demo user: **`@atul_runner`** (`atul@perimeter.game` / password: `PerimeterDemo!2026`)
- 6 overlapping rivals + 6 additional nearby active players (12 total nearby)
- Seeded PostGIS territories around Bengaluru (`[77.61, 12.97]`), including active, protected, and under-attack sectors
- 14 finished activities, capture attempts, and achievements

### 4. Run the API & Web apps

```bash
pnpm dev
```

- **Web App**: `http://localhost:5173`
- **API Server**: `http://localhost:4000`
- **Swagger / OpenAPI Docs**: `http://localhost:4000/docs`
- **MinIO Console**: `http://localhost:9001` (`minioadmin` / `minioadmin`)

### Offline / Mock Frontend Mode (Without Backend/DB)

If you only want to preview the frontend UI without PostgreSQL or Redis running, set in `.env`:

```env
VITE_USE_MOCKS=true
```

Then run:

```bash
pnpm dev:web
```

You can use **"Enter Offline Demo (@atul_runner)"** on the login page to explore the app with mock data from `apps/web/src/mocks/mockWorld.ts`.

---

## Available Scripts

Run from the `Perimeter-main` root directory:

| Command | Description |
|---|---|
| `pnpm dev` | Run `@perimeter/api` (port 4000) and `@perimeter/web` (port 5173) in parallel |
| `pnpm dev:api` | Run only the Fastify API server with `tsx watch` |
| `pnpm dev:web` | Run only the Vite React frontend |
| `pnpm build` | Build `@perimeter/shared`, `@perimeter/api`, and `@perimeter/web` |
| `pnpm lint` | Run ESLint across the monorepo |
| `pnpm format` / `pnpm format:check` | Format or verify formatting with Prettier |
| `pnpm typecheck` | Run TypeScript typechecking across all packages |
| `pnpm test` | Run Vitest unit/service tests across all workspaces |
| `pnpm db:generate` | Generate Prisma client |
| `pnpm db:migrate` | Apply Prisma migrations (`prisma migrate deploy`) |
| `pnpm db:seed` | Seed PostgreSQL/PostGIS with demo players, territories, and activities |
| `pnpm openapi:export` | Export the OpenAPI 3 spec to `docs/openapi.json` |

Additional frontend scripts (run inside `apps/web` or with `--filter @perimeter/web`):
- `pnpm --filter @perimeter/web test:e2e` — Run Playwright E2E & accessibility tests
- `pnpm --filter @perimeter/web storybook` — Start Storybook on port `6006`

---

## API & Realtime Overview

- **Base URL**: `/v1` (errors follow RFC 7807 Problem Details with stable `code` keys)
- **Auth**: `/v1/auth/register`, `/v1/auth/login`, `/v1/auth/refresh`, `/v1/auth/logout`, `/v1/auth/oauth/google`, `/v1/auth/oauth/apple`, `/v1/auth/forgot-password`, `/v1/auth/reset-password`
- **Profile & Settings**: `/v1/me`, `/v1/me/avatar`, `/v1/me/settings`, `/v1/users/:username`, `/v1/users/search`
- **Activities & Sync**: `/v1/home`, `/v1/activities`, `/v1/activities/:id/points`, `/v1/activities/:id/pause|resume|finish|discard`, `/v1/activities/sync`
- **Map, Territories & Captures**: `/v1/map/territories`, `/v1/map/players/nearby`, `/v1/map/search`, `/v1/territories/*`, `/v1/captures/*`
- **Social & System**: `/v1/leaderboard`, `/v1/friends/*`, `/v1/achievements`, `/v1/notifications/*`, `/v1/devices`, `/v1/reports`, `/v1/users/:id/block`, `/health`, `/ready`, `/v1/config`
- **WebSocket (`/realtime`)**: Socket.IO namespace authenticated via JWT `auth.token` with `lastEventId` replay (`location:update`, `map:subscribe`, `capture:progress`, `territory:under_attack`, `territory:captured`, `territory:expanded`, `notification:new`, `sync:status`).

---

## Cloud Deployment (Neon DB + Render + Vercel)

1. **Neon PostgreSQL + PostGIS**:
   - Linked via `.neon` (`neon init`) with PostGIS enabled (`0001_init` and `0002_postgis_indexes_and_partitions` applied).
   - Use the **pooled** connection string (`-pooler`) for `DATABASE_URL` and the **direct/unpooled** connection string for `DIRECT_DATABASE_URL` (used by `prisma migrate deploy`).
2. **Backend API on Render** ([render.yaml](render.yaml)):
   - Create a Blueprint or Web Service pointing to this repo.
   - Render builds `@perimeter/shared` + `@perimeter/api`, runs `pnpm --filter @perimeter/api db:migrate`, and starts `node apps/api/dist/server.js`.
   - Set `DATABASE_URL`, `DIRECT_DATABASE_URL`, `CORS_ORIGINS` (your Vercel domain), and optional `REDIS_URL` / OAuth / S3 / Mailer / Push keys in Render Environment Variables.
3. **Frontend PWA on Vercel** ([apps/web/vercel.json](apps/web/vercel.json)):
   - Import the repo in Vercel and set **Root Directory** to `apps/web`.
   - Set `VITE_API_URL` and `VITE_WS_URL` to your Render API URL (`https://<your-api>.onrender.com`), and `VITE_USE_MOCKS=false`.

---

## Documentation & Pending Work

- [docs/architecture.md](docs/architecture.md) — System overview, PostGIS setup, connection pooling, and hosting options
- [docs/api.md](docs/api.md) — REST & WebSocket endpoint reference
- [docs/territory-rules.md](docs/territory-rules.md) — Closed-loop capture, anti-cheat, shield, and privacy rules
- [docs/runbook.md](docs/runbook.md) — Production deployment, PITR backups, rollback, and monitoring
- [PENDING_TASKS.md](PENDING_TASKS.md) — Status of database, authentication, API integrations, and deployment checklist
