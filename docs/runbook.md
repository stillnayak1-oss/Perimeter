# Perimeter Operations & Deployment Runbook

## 1. Deployment Target (Default: Fly.io / Railway + Supabase Postgres with PostGIS)

1. **Database**: Provision PostgreSQL 16 + PostGIS 3.4 (Supabase or RDS). Verify extension:
   ```sql
   CREATE EXTENSION IF NOT EXISTS postgis;
   ```
2. **Redis**: Provision managed Redis 7 (for BullMQ, rate limits, map cache, and Socket.IO pub/sub).
3. **Object Storage**: Provision S3 / Cloudflare R2 bucket (`perimeter-media`) with private write + presigned URLs.
4. **API Container**: Build `infra/Dockerfile.api` (multi-stage, non-root `perimeter` user, port `4000`, `/health` & `/ready` probes).
5. **CD Pipeline Order (`.github/workflows/ci.yml`)**:
   - `lint` → `typecheck` → `test` → `build`
   - On `main`: run `pnpm db:migrate` (against `DIRECT_DATABASE_URL`) **before** rolling out new API containers.

---

## 2. Environments & Feature Flags

- **Staging** (`NODE_ENV=production`, staging secrets, `CORS_ORIGINS=https://staging.perimeter.game`)
- **Production** (`NODE_ENV=production`, production secrets, `TRUST_PROXY=true`)
- **Runtime Flags** exposed via `GET /v1/config`:
  - `googleOAuth` / `appleOAuth` (driven by `GOOGLE_CLIENT_ID` / `APPLE_CLIENT_ID`)
  - `friendlyFire` (`territoryConfig.FRIENDLY_FIRE_ENABLED`)
  - `pushNotifications` (driven by `FCM_PROJECT_ID` / `APNS_KEY_ID`)
  - Offline demo fallback on web via `VITE_USE_MOCKS=true`

---

## 3. Backups, Point-in-Time Recovery (PITR) & Restore Drill

- **Daily automated backups**: Logical + snapshot backup every 24h retained for 30 days; WAL archiving enabled for PITR.
- **Quarterly Restore Drill**:
  1. Restore latest snapshot + WAL target timestamp into isolated staging database.
  2. Verify PostGIS extension and spatial constraints:
     ```sql
     SELECT COUNT(*) FROM territories WHERE NOT ST_IsValid(geom);
     SELECT COUNT(*) FROM activities WHERE route IS NOT NULL AND NOT ST_IsValid(route);
     ```
  3. Run `GET /ready` and `GET /v1/map/territories?bbox=77.57,12.92,77.66,13.00&zoom=14` against restored staging instance.
  4. Document drill date, RTO, and RPO in ops log.

---

## 4. Rollback Procedure

1. Roll back API deployment to previous immutable image tag in Fly/Railway/ECS.
2. If a database migration must be reverted, execute the matching down script in `/migrations/*.down.sql` inside a maintenance window after verifying no active transactions depend on the new column/index.
3. Flush stale Redis map viewport keys if territory schema changed: `redis-cli --scan --pattern "map:territories:*" | xargs redis-cli del`.

---

## 5. Observability, Dashboards & Alerts

Track and alert on:
- **HTTP 5xx error rate** > 1% over 5m (Pino logs + Sentry)
- **Map viewport p95 latency** (`/v1/map/territories`) > 300 ms
- **BullMQ queue depth / failed jobs** (`activity-finalize`, `notifications-dispatch`) > 100
- **PostgreSQL / PgBouncer active connections** > 80% pool limit
- **WebSocket `/realtime` active connections** and sudden disconnect spikes

### Query Performance Audit (`EXPLAIN ANALYZE`)

Verify GIST and composite index usage on map and leaderboard hot paths:
```sql
EXPLAIN ANALYZE
SELECT id, name, ST_AsGeoJSON(ST_SimplifyPreserveTopology(geom, 0.00008))
FROM territories
WHERE geom && ST_MakeEnvelope(77.57, 12.92, 77.66, 13.00, 4326)
ORDER BY area_m2 DESC
LIMIT 250;
```
Confirm `Index Scan using territories_geom_gix` appears in the query plan.
