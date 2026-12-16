import type { GpsPointInput } from '@perimeter/shared';
import type { Prisma, PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import { territoryConfig } from '../../config/territory.config.js';
import { haversineDistanceM } from '../privacy/privacy.service.js';

export interface LoopEvaluation {
  isClosed: boolean;
  reason: 'endpoint_closure' | 'self_intersection' | 'open_route';
  closedCoordinates: Array<[number, number]>;
}

export interface TerritoryDeltaOutcome {
  territoryId: string | null;
  eventType: 'created' | 'expanded' | null;
  areaDeltaM2: number;
  beforeGeoJson: unknown | null;
  afterGeoJson: unknown | null;
}

function segmentsIntersect(
  a1: [number, number],
  a2: [number, number],
  b1: [number, number],
  b2: [number, number],
): boolean {
  const ccw = (p1: [number, number], p2: [number, number], p3: [number, number]) =>
    (p3[1] - p1[1]) * (p2[0] - p1[0]) > (p2[1] - p1[1]) * (p3[0] - p1[0]);
  return ccw(a1, b1, b2) !== ccw(a2, b1, b2) && ccw(a1, a2, b1) !== ccw(a1, a2, b2);
}

/**
 * Normalizes longitude into [-180, 180] and checks whether a ring crosses the antimeridian.
 */
export function normalizeLongitude(lng: number): number {
  let normalized = ((lng + 180) % 360 + 360) % 360 - 180;
  if (normalized === -180 && lng > 0) normalized = 180;
  return normalized;
}

export function clampLatitude(lat: number): number {
  return Math.max(-85.0511, Math.min(85.0511, lat));
}

export function evaluateClosedLoop(
  points: GpsPointInput[],
  toleranceM: number = territoryConfig.LOOP_CLOSE_TOLERANCE_M,
): LoopEvaluation {
  if (points.length < 3) {
    return {
      isClosed: false,
      reason: 'open_route',
      closedCoordinates: points.map((p) => [normalizeLongitude(p.lng), clampLatitude(p.lat)]),
    };
  }

  const ordered = [...points].sort((a, b) => a.seq - b.seq);
  const coords: Array<[number, number]> = ordered.map((p) => [
    normalizeLongitude(p.lng),
    clampLatitude(p.lat),
  ]);

  const first = ordered[0]!;
  const last = ordered[ordered.length - 1]!;
  const endGapM = haversineDistanceM(first.lat, first.lng, last.lat, last.lng);

  if (endGapM <= toleranceM) {
    const closed = [...coords];
    if (closed[0]![0] !== closed[closed.length - 1]![0] || closed[0]![1] !== closed[closed.length - 1]![1]) {
      closed.push(closed[0]!);
    }
    return {
      isClosed: true,
      reason: 'endpoint_closure',
      closedCoordinates: closed,
    };
  }

  // Check for self-intersection ring in the route
  for (let i = 0; i < coords.length - 3; i++) {
    for (let j = i + 2; j < coords.length - 1; j++) {
      if (i === 0 && j === coords.length - 2) continue;
      if (segmentsIntersect(coords[i]!, coords[i + 1]!, coords[j]!, coords[j + 1]!)) {
        return {
          isClosed: true,
          reason: 'self_intersection',
          closedCoordinates: coords,
        };
      }
    }
  }

  return {
    isClosed: false,
    reason: 'open_route',
    closedCoordinates: coords,
  };
}

export class TerritoryEngineService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly redis?: Redis,
  ) {}

  async invalidateMapCache(): Promise<void> {
    if (!this.redis) return;
    try {
      const keys = await this.redis.keys('map:territories:*');
      if (keys.length > 0) {
        await this.redis.del(...keys);
      }
    } catch {
      // Cache invalidation failure should not abort territory mutations
    }
  }

  /**
   * Executes PostGIS polygon extraction, validation, own-territory merge, and history event
   * inside a single locked transaction.
   */
  async processFinishedActivity(params: {
    userId: string;
    activityId: string;
    points: GpsPointInput[];
    distanceM: number;
    defaultTerritoryName?: string;
  }): Promise<TerritoryDeltaOutcome> {
    if (params.points.length < 2 || params.distanceM < territoryConfig.MIN_ROUTE_DISTANCE_M) {
      return { territoryId: null, eventType: null, areaDeltaM2: 0, beforeGeoJson: null, afterGeoJson: null };
    }

    const loop = evaluateClosedLoop(params.points);
    const orderedCoords = [...params.points]
      .sort((a, b) => a.seq - b.seq)
      .map((p) => [normalizeLongitude(p.lng), clampLatitude(p.lat)] as [number, number]);

    const lineGeoJson = JSON.stringify({
      type: 'LineString',
      coordinates: loop.isClosed ? loop.closedCoordinates : orderedCoords,
    });

    const outcome = await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      let candidate: { geojson: string; area_m2: number } | undefined;

      // 1. If the route formed a closed loop, try extracting the enclosed polygon area first
      if (loop.isClosed) {
        const closedRows = await tx.$queryRawUnsafe<
          Array<{ geojson: string; area_m2: number }>
        >(
          `WITH raw_line AS (
             SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) AS g
           ),
           built AS (
             SELECT ST_Multi(
               ST_MakeValid(
                 ST_SimplifyPreserveTopology(
                   ST_CollectionExtract(ST_BuildArea(ST_UnaryUnion(g)), 3),
                   $2::float8
                 )
               )
             ) AS poly
             FROM raw_line
           )
           SELECT ST_AsGeoJSON(poly) AS geojson,
                  ST_Area(poly::geography)::float8 AS area_m2
           FROM built
           WHERE poly IS NOT NULL AND NOT ST_IsEmpty(poly) AND ST_IsValid(poly)`,
          lineGeoJson,
          territoryConfig.SIMPLIFY_TOLERANCE_DEG,
        );
        if (closedRows[0] && closedRows[0].area_m2 >= territoryConfig.MIN_TERRITORY_AREA_M2) {
          candidate = closedRows[0];
        }
      }

      // 2. For straight lines, open curves, zig-zags, or degenerate self-touching tracks,
      //    buffer the route into a geographic corridor polygon (meters)
      if (!candidate) {
        const openLineGeoJson = JSON.stringify({
          type: 'LineString',
          coordinates: orderedCoords,
        });
        const corridorRows = await tx.$queryRawUnsafe<
          Array<{ geojson: string; area_m2: number }>
        >(
          `WITH raw_line AS (
             SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) AS g
           ),
           built AS (
             SELECT ST_Multi(
               ST_MakeValid(
                 ST_SimplifyPreserveTopology(
                   ST_MakeValid(
                     ST_CollectionExtract(
                       ST_Buffer(g::geography, $2::float8)::geometry,
                       3
                     )
                   ),
                   $3::float8
                 )
               )
             ) AS poly
             FROM raw_line
           )
           SELECT ST_AsGeoJSON(poly) AS geojson,
                  ST_Area(poly::geography)::float8 AS area_m2
           FROM built
           WHERE poly IS NOT NULL AND NOT ST_IsEmpty(poly) AND ST_IsValid(poly)`,
          openLineGeoJson,
          territoryConfig.ROUTE_CORRIDOR_RADIUS_M,
          territoryConfig.SIMPLIFY_TOLERANCE_DEG,
        );
        candidate = corridorRows[0];
      }

      if (!candidate || candidate.area_m2 < territoryConfig.MIN_TERRITORY_AREA_M2) {
        return {
          territoryId: null,
          eventType: null,
          areaDeltaM2: 0,
          beforeGeoJson: null,
          afterGeoJson: null,
        };
      }

      // Lock intersecting territories owned by the same user so concurrent finishes serialize safely
      const ownIntersecting = await tx.$queryRawUnsafe<
        Array<{ id: string; area_m2: number; geom_geojson: string }>
      >(
        `SELECT id::text, area_m2::float8 AS area_m2, ST_AsGeoJSON(geom) AS geom_geojson
         FROM territories
         WHERE owner_id = $1::uuid
           AND (ST_Intersects(geom, ST_SetSRID(ST_GeomFromGeoJSON($2), 4326))
                OR ST_Touches(geom, ST_SetSRID(ST_GeomFromGeoJSON($2), 4326)))
         ORDER BY area_m2 DESC
         FOR UPDATE`,
        params.userId,
        candidate.geojson,
      );

      if (ownIntersecting.length > 0) {
        const primary = ownIntersecting[0]!;
        const secondaryIds = ownIntersecting.slice(1).map((t) => t.id);
        const totalBeforeM2 = ownIntersecting.reduce((sum, t) => sum + Number(t.area_m2), 0);

        const mergedRows = await tx.$queryRawUnsafe<
          Array<{ merged_geojson: string; area_after_m2: number }>
        >(
          `WITH existing_union AS (
             SELECT ST_Union(geom) AS g
             FROM territories
             WHERE id = ANY($1::uuid[])
           ),
           merged AS (
             SELECT ST_Multi(
               ST_MakeValid(
                 ST_CollectionExtract(
                   ST_Union(existing_union.g, ST_SetSRID(ST_GeomFromGeoJSON($2), 4326)),
                   3
                 )
               )
             ) AS g
             FROM existing_union
           )
           SELECT ST_AsGeoJSON(g) AS merged_geojson,
                  ST_Area(g::geography)::float8 AS area_after_m2
           FROM merged`,
          ownIntersecting.map((t) => t.id),
          candidate.geojson,
        );

        const merged = mergedRows[0]!;
        const areaDeltaM2 = Math.max(0, Math.round((merged.area_after_m2 - totalBeforeM2) * 100) / 100);

        await tx.$executeRawUnsafe(
          `UPDATE territories
           SET geom = ST_SetSRID(ST_GeomFromGeoJSON($1), 4326),
               area_m2 = $2::numeric,
               centroid = ST_Centroid(ST_SetSRID(ST_GeomFromGeoJSON($1), 4326)),
               last_expanded_at = NOW(),
               updated_at = NOW()
           WHERE id = $3::uuid`,
          merged.merged_geojson,
          merged.area_after_m2,
          primary.id,
        );

        if (secondaryIds.length > 0) {
          await tx.$executeRawUnsafe(
            `DELETE FROM territories WHERE id = ANY($1::uuid[])`,
            secondaryIds,
          );
        }

        await tx.$executeRawUnsafe(
          `INSERT INTO territory_events (
             territory_id, actor_id, type, area_delta_m2, geom_before, geom_after, activity_id
           ) VALUES (
             $1::uuid, $2::uuid, 'expanded'::"TerritoryEventType", $3::numeric,
             ST_SetSRID(ST_GeomFromGeoJSON($4), 4326),
             ST_SetSRID(ST_GeomFromGeoJSON($5), 4326),
             $6::uuid
           )`,
          primary.id,
          params.userId,
          areaDeltaM2,
          primary.geom_geojson,
          merged.merged_geojson,
          params.activityId,
        );

        return {
          territoryId: primary.id,
          eventType: 'expanded' as const,
          areaDeltaM2,
          beforeGeoJson: JSON.parse(primary.geom_geojson),
          afterGeoJson: JSON.parse(merged.merged_geojson),
        };
      }

      // Create new standalone territory
      const zoneName =
        params.defaultTerritoryName ??
        `Sector ${new Date().toISOString().slice(5, 10).replace('-', '')}`;

      const inserted = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `INSERT INTO territories (
           owner_id, name, geom, area_m2, status, last_expanded_at, centroid
         ) VALUES (
           $1::uuid, $2,
           ST_SetSRID(ST_GeomFromGeoJSON($3), 4326),
           $4::numeric,
           'active'::"TerritoryStatus",
           NOW(),
           ST_Centroid(ST_SetSRID(ST_GeomFromGeoJSON($3), 4326))
         )
         RETURNING id::text`,
        params.userId,
        zoneName,
        candidate.geojson,
        candidate.area_m2,
      );

      const newId = inserted[0]!.id;
      await tx.$executeRawUnsafe(
        `INSERT INTO territory_events (
           territory_id, actor_id, type, area_delta_m2, geom_after, activity_id
         ) VALUES (
           $1::uuid, $2::uuid, 'created'::"TerritoryEventType", $3::numeric,
           ST_SetSRID(ST_GeomFromGeoJSON($4), 4326),
           $5::uuid
         )`,
        newId,
        params.userId,
        candidate.area_m2,
        candidate.geojson,
        params.activityId,
      );

      return {
        territoryId: newId,
        eventType: 'created' as const,
        areaDeltaM2: Math.round(candidate.area_m2 * 100) / 100,
        beforeGeoJson: null,
        afterGeoJson: JSON.parse(candidate.geojson),
      };
    });

    if (outcome.territoryId) {
      await this.invalidateMapCache();
    }

    return outcome;
  }
}
