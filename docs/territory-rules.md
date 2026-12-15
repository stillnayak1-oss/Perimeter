# Perimeter Territory Rules (Server-Side Source of Truth)

All geospatial calculations execute exclusively on the server using PostgreSQL 16 + PostGIS 3 in **SRID 4326** (`WGS84`). Areas and geodesic distances are always computed with `::geography` casts (`ST_Area(geom::geography)`, `ST_Distance(a::geography, b::geography)`) so metrics are in real square metres (`m²`) and metres (`m`).

Every threshold below is configurable in `apps/api/src/config/territory.config.ts`.

---

## 1. Creating & Expanding Territory

1. **Valid Activity Eligibility**
   - Activity status must transition cleanly (`recording` / `paused` → `finished`).
   - Trust score (`trust_score` in `[0, 1]`) must be `>= MIN_TRUST_SCORE_TO_MODIFY_TERRITORY` (default `0.60`). Flagged activities (`trust_score < 0.60`) are persisted with status `flagged` ("Activity under review") and do **not** alter territories.
   - Total route distance must be `>= MIN_ROUTE_DISTANCE_M` (default `200 m`).

2. **Closed Loop Detection**
   - A route forms a valid closed loop if:
     - **Endpoint closure**: geodesic distance between first and last GPS point is `<= LOOP_CLOSE_TOLERANCE_M` (default `50 m`), in which case the closing segment is appended to close the ring; **or**
     - **Self-intersection ring**: `ST_BuildArea(ST_UnaryUnion(route))` extracts one or more closed rings formed by the route crossing itself.

3. **Polygon Construction & Validity**
   - Node the line with `ST_UnaryUnion`, extract area with `ST_BuildArea` (or `ST_MakePolygon`), simplify topology-preservingly with `ST_SimplifyPreserveTopology(geom, SIMPLIFY_TOLERANCE_DEG)` (`0.00003°`), and repair any self-tangency with `ST_MakeValid`.
   - Normalize to `MultiPolygon` via `ST_Multi(ST_CollectionExtract(..., 3))`.
   - Drop any candidate ring/polygon whose area `ST_Area(geom::geography) < MIN_TERRITORY_AREA_M2` (default `5,000 m²`).

4. **Own Territory Merging & History**
   - Within a `SERIALIZABLE` / row-locked transaction (`SELECT ... FROM territories WHERE owner_id = $1 AND ST_Intersects(geom, $2) FOR UPDATE`), check if the new polygon touches or overlaps any existing territory owned by the same user.
   - If intersecting territories exist:
     - Merge them with `ST_Multi(ST_MakeValid(ST_Union(existing, new_poly)))`.
     - Compute `area_after = ST_Area(merged::geography)` and `area_delta_m2 = area_after - sum(area_before)`.
     - Update the primary territory row (absorbing secondary merged rows if multiple touched) and record a `territory_events` row of type `expanded` with `geom_before`, `geom_after`, `area_delta_m2`, and `activity_id`.
   - Otherwise, insert a new territory (`status = 'active'`) and record a `created` event.

---

## 2. Capture Mechanics

1. **Eligibility & Availability (`locked` → `available`)**
   - A capture becomes `available` when an active player's route enters an opponent territory that:
     - Is **not** `protected` (`protected_until IS NULL OR protected_until <= NOW()`).
     - Is **not** owned by a blocked user (either direction in `user_blocks`).
     - Is **not** owned by an accepted friend when `FRIENDLY_FIRE_ENABLED = false` (default `false`).
   - Otherwise the territory is reported as `locked` with an explanatory reason.

2. **Progress Calculation (`in_progress` → `nearly_complete`)**
   - Target area is `LEAST(defender.area_m2, CAPTURE_TARGET_AREA_M2)` (default `CAPTURE_TARGET_AREA_M2 = 25,000 m²` / 2.5 ha, capped at the territory's total area for smaller zones).
   - While an activity is live or at finish, compute the intersecting overlap between the attacker's enclosed loop (or convex/buffered active loop) and the defender territory using `ST_Intersection(defender.geom, attacker_ring)`.
   - `captured_area_m2 = ST_Area(overlap::geography)`
   - `progress_pct = LEAST(100, (captured_area_m2 / target_area_m2) * 100)`
   - State transitions:
     - `progress_pct >= CAPTURE_NEARLY_COMPLETE_PCT` (`90%`) → `nearly_complete`
     - `progress_pct >= CAPTURE_COMPLETE_PCT` (`100%`) or `captured_area_m2 >= target_area_m2` (and `>= CAPTURE_MIN_OVERLAP_M2` = `500 m²`) → `captured`
   - While `in_progress` or `nearly_complete`, the defender's territory status becomes `under_attack` and the defender receives a realtime alert + push notification (`territory_challenged`).

3. **Resolution & Defender Protection**
   - **On capture success**:
     - Lock both defender territory and attacker territory rows (`SELECT ... FOR UPDATE`).
     - Subtract the captured overlap from defender: `ST_Multi(ST_MakeValid(ST_Difference(defender.geom, captured_ring)))`.
     - Union `captured_ring` into attacker's intersecting territory (or create a new attacker territory).
     - Record `shrunk` event on defender territory and `captured` event on attacker territory.
     - Set `protected_until = NOW() + INTERVAL '6 hours'` (`CAPTURE_PROTECTION_HOURS = 6`) on the newly captured territory to prevent instant revenge.
     - Grant `XP_CAPTURE_SUCCESS` (`250 XP`) to attacker.
   - **On abort / timeout / failure**:
     - Capture attempt transitions to `failed` (or `expired` via BullMQ timeout after `CAPTURE_ATTEMPT_TIMEOUT_MINUTES = 120`).
     - No territory geometry changes.
     - If no other active attacks remain on the defender territory, restore status from `under_attack` → `active` (or `protected` if shielded), record a `defended` event, and grant `XP_CAPTURE_DEFEND` (`150 XP`) to defender.

---

## 3. Fairness & Anti-Cheat (`trust_score`)

Every activity receives a deterministic server-computed `trust_score` in `[0, 1]`:
- **Sustained speed cap**: `walk <= 3.0 m/s`, `run <= 6.0 m/s`, `ride <= 20.0 m/s`. Exceeding cap for sustained segments lowers score.
- **Teleport detection**: segment jump `> MAX_INSTANT_JUMP_M` (`350 m`) in short intervals or implied speed `> 2.5x` mode max.
- **Signal & timestamp hygiene**: non-monotonic or duplicate timestamps, or >40% points with `accuracy_m > 65 m`.
- **Constant-speed straight-line vehicle heuristic**: rides/runs with near-zero bearing variance and constant high speed.
- **Client mock-location flag**: immediately caps `trust_score <= 0.25`.

Activities with `trust_score < 0.60` are stored as `flagged` ("Activity under review") and never mutate territory until reviewed.

---

## 4. Privacy Enforcement

- Public/friend activity routes apply `START_END_TRIM_M` (`200 m`) trimming from both start and end using `ST_LineSubstring` so home/work endpoints are never exposed.
- Nearby player coordinates are snapped/rounded to `NEARBY_PLAYER_COORD_PRECISION_DECIMALS = 3` (~110 m grid) and filtered by `live_location_mode` (`off | friends | during_activity`) and block lists.
