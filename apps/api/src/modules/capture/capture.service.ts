import { ErrorCodes, type CaptureAttemptDto, type CaptureState, type GpsPointInput } from '@perimeter/shared';
import type { Prisma, PrismaClient } from '@prisma/client';
import { territoryConfig } from '../../config/territory.config.js';
import { AppError } from '../../lib/errors.js';
import { type JobScheduler, QUEUE_NAMES } from '../../lib/queues.js';
import type { RealtimeService } from '../realtime/realtime.service.js';
import { evaluateClosedLoop, type TerritoryEngineService } from '../territories/territoryEngine.service.js';

export function resolveCaptureState(
  progressPct: number,
  isFinishing: boolean,
  capturedAreaM2: number,
): CaptureState {
  if (progressPct >= territoryConfig.CAPTURE_COMPLETE_PCT) {
    return 'captured';
  }
  if (isFinishing && capturedAreaM2 >= territoryConfig.CAPTURE_MIN_OVERLAP_M2 && progressPct >= 50) {
    return 'captured';
  }
  if (progressPct >= territoryConfig.CAPTURE_NEARLY_COMPLETE_PCT) {
    return 'nearly_complete';
  }
  if (progressPct > 0) {
    return 'in_progress';
  }
  return 'available';
}

export class CaptureService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly territoryEngine: TerritoryEngineService,
    private readonly realtime?: RealtimeService,
    private readonly queues?: JobScheduler,
  ) {}

  private mapAttempt(row: {
    id: string;
    attackerId: string;
    defenderId: string;
    territoryId: string;
    activityId: string;
    state: CaptureState;
    progressPct: number;
    capturedAreaM2: unknown;
    targetAreaM2: unknown;
    startedAt: Date;
    resolvedAt: Date | null;
    territory?: { name: string };
  }): CaptureAttemptDto {
    return {
      id: row.id,
      attackerId: row.attackerId,
      defenderId: row.defenderId,
      territoryId: row.territoryId,
      territoryName: row.territory?.name ?? 'Sector',
      activityId: row.activityId,
      state: row.state,
      progressPct: Number(row.progressPct),
      capturedAreaM2: Number(row.capturedAreaM2),
      targetAreaM2: Number(row.targetAreaM2),
      startedAt: row.startedAt.toISOString(),
      resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    };
  }

  async getAvailableForActivity(userId: string, activityId: string): Promise<CaptureAttemptDto[]> {
    const existing = await this.prisma.captureAttempt.findMany({
      where: {
        attackerId: userId,
        activityId,
        state: { in: ['available', 'in_progress', 'nearly_complete'] },
      },
      include: { territory: { select: { name: true } } },
    });
    if (existing.length > 0) {
      return existing.map((r) => this.mapAttempt(r));
    }

    // Spatial search around the activity's latest point (within 150m of opponent territory)
    const nearbyTargets = await this.prisma.$queryRawUnsafe<
      Array<{
        id: string;
        owner_id: string;
        name: string;
        area_m2: number;
        status: string;
        protected_until: Date | null;
      }>
    >(
      `WITH latest_pt AS (
         SELECT location FROM activity_points
         WHERE activity_id = $1::uuid
         ORDER BY seq DESC
         LIMIT 1
       )
       SELECT t.id::text, t.owner_id::text, t.name, t.area_m2::float8 AS area_m2,
              t.status::text, t.protected_until
       FROM territories t, latest_pt p
       WHERE t.owner_id <> $2::uuid
         AND ST_DWithin(t.geom::geography, p.location::geography, 150)
         AND NOT EXISTS (
           SELECT 1 FROM user_blocks b
           WHERE (b.blocker_id = $2::uuid AND b.blocked_id = t.owner_id)
              OR (b.blocker_id = t.owner_id AND b.blocked_id = $2::uuid)
         )
       LIMIT 10`,
      activityId,
      userId,
    );

    const results: CaptureAttemptDto[] = [];
    for (const t of nearbyTargets) {
      const isProtected =
        t.status === 'protected' &&
        t.protected_until !== null &&
        t.protected_until.getTime() > Date.now();

      const targetArea = Math.min(Number(t.area_m2), territoryConfig.CAPTURE_TARGET_AREA_M2);
      results.push({
        id: `${activityId}:${t.id}`,
        attackerId: userId,
        defenderId: t.owner_id,
        territoryId: t.id,
        territoryName: t.name,
        activityId,
        state: isProtected ? 'locked' : 'available',
        progressPct: 0,
        capturedAreaM2: 0,
        targetAreaM2: targetArea,
        startedAt: new Date().toISOString(),
        resolvedAt: null,
      });
    }

    return results;
  }

  async beginCapture(
    attackerId: string,
    activityId: string,
    territoryId: string,
  ): Promise<CaptureAttemptDto> {
    const activity = await this.prisma.activity.findFirst({
      where: { id: activityId, userId: attackerId },
    });
    if (!activity || !['recording', 'paused'].includes(activity.status)) {
      throw new AppError({
        status: 409,
        code: ErrorCodes.ACTIVITY_INVALID_STATE,
        title: 'Activity Not Active',
        detail: 'Capture requires an active recording session.',
      });
    }

    const territory = await this.prisma.territory.findUnique({ where: { id: territoryId } });
    if (!territory) {
      throw new AppError({
        status: 404,
        code: ErrorCodes.NOT_FOUND,
        title: 'Territory Not Found',
        detail: 'Target territory not found.',
      });
    }

    if (territory.ownerId === attackerId) {
      throw new AppError({
        status: 400,
        code: ErrorCodes.CAPTURE_NOT_AVAILABLE,
        title: 'Own Territory',
        detail: 'You already own this territory.',
      });
    }

    // Check block list
    const block = await this.prisma.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: attackerId, blockedId: territory.ownerId },
          { blockerId: territory.ownerId, blockedId: attackerId },
        ],
      },
    });
    if (block) {
      throw new AppError({
        status: 403,
        code: ErrorCodes.USER_BLOCKED,
        title: 'Interaction Unavailable',
        detail: 'Capture unavailable for this territory.',
      });
    }

    // Check friendly-fire rule
    if (!territoryConfig.FRIENDLY_FIRE_ENABLED) {
      const friendship = await this.prisma.friendship.findFirst({
        where: {
          status: 'accepted',
          OR: [
            { requesterId: attackerId, addresseeId: territory.ownerId },
            { requesterId: territory.ownerId, addresseeId: attackerId },
          ],
        },
      });
      if (friendship) {
        throw new AppError({
          status: 403,
          code: ErrorCodes.FRIENDLY_FIRE_DISABLED,
          title: 'Friendly Territory',
          detail: 'Friendly fire is disabled.',
        });
      }
    }

    // Check protection shield
    if (
      territory.status === 'protected' &&
      territory.protectedUntil &&
      territory.protectedUntil.getTime() > Date.now()
    ) {
      throw new AppError({
        status: 409,
        code: ErrorCodes.TERRITORY_PROTECTED,
        title: 'Territory Shielded',
        detail: 'This territory is currently protected.',
      });
    }

    // Idempotent begin: return existing in-progress attempt for same activity+territory
    const existing = await this.prisma.captureAttempt.findFirst({
      where: {
        attackerId,
        territoryId,
        activityId,
        state: { in: ['available', 'in_progress', 'nearly_complete'] },
      },
      include: { territory: { select: { name: true } } },
    });

    if (existing) {
      if (existing.state === 'available') {
        const promoted = await this.prisma.captureAttempt.update({
          where: { id: existing.id },
          data: { state: 'in_progress' },
          include: { territory: { select: { name: true } } },
        });
        return this.mapAttempt(promoted);
      }
      return this.mapAttempt(existing);
    }

    const targetAreaM2 = Math.min(
      Number(territory.areaM2),
      territoryConfig.CAPTURE_TARGET_AREA_M2,
    );

    const attempt = await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const created = await tx.captureAttempt.create({
        data: {
          attackerId,
          defenderId: territory.ownerId,
          territoryId,
          activityId,
          state: 'in_progress',
          progressPct: 0,
          capturedAreaM2: 0,
          targetAreaM2,
        },
        include: { territory: { select: { name: true } } },
      });

      await tx.territory.update({
        where: { id: territoryId },
        data: { status: 'under_attack' },
      });

      await tx.notification.create({
        data: {
          userId: territory.ownerId,
          type: 'territory_challenged',
          title: `${territory.name} is under attack!`,
          body: 'A rival runner entered your sector perimeter.',
          data: { territoryId, captureId: created.id },
        },
      });

      return created;
    });

    this.realtime?.emitToUser(territory.ownerId, 'territory:under_attack', {
      territoryId,
      territoryName: territory.name,
      captureId: attempt.id,
    });
    this.realtime?.emitToUser(attackerId, 'capture:state', {
      captureId: attempt.id,
      state: 'in_progress',
      territoryId,
    });

    await this.queues?.enqueue(
      QUEUE_NAMES.CAPTURE_EXPIRE,
      'expire',
      { captureId: attempt.id, attackerId },
      2 * 3600_000,
    );

    return this.mapAttempt(attempt);
  }

  async getCapture(viewerId: string, captureId: string): Promise<CaptureAttemptDto> {
    const attempt = await this.prisma.captureAttempt.findUnique({
      where: { id: captureId },
      include: { territory: { select: { name: true } } },
    });
    if (!attempt || (attempt.attackerId !== viewerId && attempt.defenderId !== viewerId)) {
      throw new AppError({
        status: 404,
        code: ErrorCodes.NOT_FOUND,
        title: 'Capture Not Found',
        detail: 'Capture attempt not found.',
      });
    }
    return this.mapAttempt(attempt);
  }

  async abortCapture(attackerId: string, captureId: string): Promise<CaptureAttemptDto> {
    const attempt = await this.prisma.captureAttempt.findUnique({
      where: { id: captureId },
      include: { territory: { select: { name: true } } },
    });
    if (!attempt || attempt.attackerId !== attackerId) {
      throw new AppError({
        status: 404,
        code: ErrorCodes.NOT_FOUND,
        title: 'Capture Not Found',
        detail: 'Capture attempt not found.',
      });
    }

    if (['captured', 'failed', 'expired'].includes(attempt.state)) {
      return this.mapAttempt(attempt);
    }

    const updated = await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const res = await tx.captureAttempt.update({
        where: { id: captureId },
        data: { state: 'failed', resolvedAt: new Date() },
        include: { territory: { select: { name: true } } },
      });

      const remainingAttacks = await tx.captureAttempt.count({
        where: {
          territoryId: attempt.territoryId,
          state: { in: ['in_progress', 'nearly_complete'] },
        },
      });

      if (remainingAttacks === 0) {
        await tx.territory.update({
          where: { id: attempt.territoryId },
          data: { status: 'active' },
        });
        await tx.territoryEvent.create({
          data: {
            territoryId: attempt.territoryId,
            actorId: attempt.defenderId,
            type: 'defended',
            areaDeltaM2: 0,
            activityId: attempt.activityId,
          },
        });
        await tx.user.update({
          where: { id: attempt.defenderId },
          data: { xp: { increment: territoryConfig.XP_CAPTURE_DEFEND } },
        });
      }

      return res;
    });

    this.realtime?.emitToUser(attackerId, 'capture:state', {
      captureId,
      state: 'failed',
      territoryId: attempt.territoryId,
    });
    this.realtime?.emitToUser(attempt.defenderId, 'notification:new', {
      type: 'capture_defended',
      territoryId: attempt.territoryId,
    });

    return this.mapAttempt(updated);
  }

  /**
   * Resolves any in-progress capture attempts when an activity finishes (or receives points).
   */
  async evaluateForActivity(params: {
    activityId: string;
    attackerId: string;
    points: GpsPointInput[];
    isFinishing: boolean;
  }): Promise<CaptureAttemptDto | null> {
    const activeAttempts = await this.prisma.captureAttempt.findMany({
      where: {
        activityId: params.activityId,
        attackerId: params.attackerId,
        state: { in: ['in_progress', 'nearly_complete'] },
      },
      include: { territory: { select: { name: true } } },
    });

    if (activeAttempts.length === 0) return null;

    const loop = evaluateClosedLoop(params.points);
    if (!loop.isClosed && !params.isFinishing) {
      return this.mapAttempt(activeAttempts[0]!);
    }

    const ringCoords =
      loop.closedCoordinates.length >= 4
        ? loop.closedCoordinates
        : params.points.length >= 2
          ? params.points.map((p) => [p.lng, p.lat] as [number, number])
          : [];

    if (ringCoords.length < 2) {
      if (params.isFinishing) {
        return this.abortCapture(params.attackerId, activeAttempts[0]!.id);
      }
      return this.mapAttempt(activeAttempts[0]!);
    }

    const lineGeoJson = JSON.stringify({ type: 'LineString', coordinates: ringCoords });
    const attempt = activeAttempts[0]!;

    const resolved = await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Lock defender territory
      await tx.$queryRawUnsafe(
        `SELECT id FROM territories WHERE id = $1::uuid FOR UPDATE`,
        attempt.territoryId,
      );

      const overlapRows = await tx.$queryRawUnsafe<
        Array<{ overlap_geojson: string | null; overlap_area_m2: number }>
      >(
        `WITH raw_line AS (
           SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) AS g
         ),
         closed_poly AS (
           SELECT ST_Multi(ST_MakeValid(ST_CollectionExtract(ST_BuildArea(ST_UnaryUnion(g)), 3))) AS poly
           FROM raw_line
         ),
         candidate AS (
           SELECT CASE
                    WHEN poly IS NOT NULL AND NOT ST_IsEmpty(poly) THEN poly
                    ELSE ST_Multi(ST_MakeValid(ST_CollectionExtract(ST_Buffer(raw_line.g::geography, $3::float8)::geometry, 3)))
                  END AS poly
           FROM raw_line, closed_poly
         ),
         inter AS (
           SELECT ST_Multi(ST_MakeValid(ST_CollectionExtract(ST_Intersection(t.geom, candidate.poly), 3))) AS g
           FROM territories t, candidate
           WHERE t.id = $2::uuid
         )
         SELECT CASE WHEN g IS NOT NULL AND NOT ST_IsEmpty(g) THEN ST_AsGeoJSON(g) ELSE NULL END AS overlap_geojson,
                COALESCE(ST_Area(g::geography)::float8, 0) AS overlap_area_m2
         FROM inter`,
        lineGeoJson,
        attempt.territoryId,
        territoryConfig.ROUTE_CORRIDOR_RADIUS_M,
      );

      const overlapAreaM2 = Number(overlapRows[0]?.overlap_area_m2 ?? 0);
      const overlapGeoJson = overlapRows[0]?.overlap_geojson ?? null;
      const targetArea = Math.max(1, Number(attempt.targetAreaM2));
      const progressPct = Math.min(100, Math.round((overlapAreaM2 / targetArea) * 1000) / 10);
      const nextState = resolveCaptureState(progressPct, params.isFinishing, overlapAreaM2);

      if (nextState === 'captured' && overlapGeoJson) {
        const protectUntil = new Date(
          Date.now() + territoryConfig.CAPTURE_PROTECTION_HOURS * 3600_000,
        );

        // Subtract captured overlap from defender territory
        await tx.$executeRawUnsafe(
          `UPDATE territories
           SET geom = CASE
                 WHEN ST_IsEmpty(ST_Difference(geom, ST_SetSRID(ST_GeomFromGeoJSON($1), 4326))) THEN geom
                 ELSE ST_Multi(ST_MakeValid(ST_CollectionExtract(ST_Difference(geom, ST_SetSRID(ST_GeomFromGeoJSON($1), 4326)), 3)))
               END,
               area_m2 = GREATEST(0, ST_Area(ST_Difference(geom, ST_SetSRID(ST_GeomFromGeoJSON($1), 4326))::geography))::numeric,
               status = 'active'::"TerritoryStatus",
               updated_at = NOW()
           WHERE id = $2::uuid`,
          overlapGeoJson,
          attempt.territoryId,
        );

        // Create captured attacker territory with anti-revenge shield
        const insertedAttackerTerr = await tx.$queryRawUnsafe<Array<{ id: string }>>(
          `INSERT INTO territories (
             owner_id, name, geom, area_m2, status, protected_until, last_expanded_at, centroid
           ) VALUES (
             $1::uuid, $2, ST_SetSRID(ST_GeomFromGeoJSON($3), 4326),
             $4::numeric, 'protected'::"TerritoryStatus", $5, NOW(),
             ST_Centroid(ST_SetSRID(ST_GeomFromGeoJSON($3), 4326))
           )
           RETURNING id::text`,
          attempt.attackerId,
          `${attempt.territory.name} (Captured)`,
          overlapGeoJson,
          overlapAreaM2,
          protectUntil,
        );

        await tx.$executeRawUnsafe(
          `INSERT INTO territory_events (territory_id, actor_id, type, area_delta_m2, activity_id)
           VALUES
             ($1::uuid, $2::uuid, 'shrunk'::"TerritoryEventType", $3::numeric, $4::uuid),
             ($5::uuid, $2::uuid, 'captured'::"TerritoryEventType", $6::numeric, $4::uuid)`,
          attempt.territoryId,
          attempt.attackerId,
          -overlapAreaM2,
          params.activityId,
          insertedAttackerTerr[0]!.id,
          overlapAreaM2,
        );

        await tx.user.update({
          where: { id: attempt.attackerId },
          data: { xp: { increment: territoryConfig.XP_CAPTURE_SUCCESS } },
        });

        await tx.notification.create({
          data: {
            userId: attempt.defenderId,
            type: 'territory_captured',
            title: `${attempt.territory.name} border captured`,
            body: `${Math.round(overlapAreaM2).toLocaleString()} m² was claimed by an opponent.`,
            data: { territoryId: attempt.territoryId },
          },
        });

        return tx.captureAttempt.update({
          where: { id: attempt.id },
          data: {
            state: 'captured',
            progressPct: 100,
            capturedAreaM2: overlapAreaM2,
            resolvedAt: new Date(),
          },
          include: { territory: { select: { name: true } } },
        });
      }

      if (params.isFinishing) {
        await tx.territory.update({
          where: { id: attempt.territoryId },
          data: { status: 'active' },
        });
        return tx.captureAttempt.update({
          where: { id: attempt.id },
          data: {
            state: 'failed',
            progressPct,
            capturedAreaM2: overlapAreaM2,
            resolvedAt: new Date(),
          },
          include: { territory: { select: { name: true } } },
        });
      }

      return tx.captureAttempt.update({
        where: { id: attempt.id },
        data: {
          state: nextState,
          progressPct,
          capturedAreaM2: overlapAreaM2,
        },
        include: { territory: { select: { name: true } } },
      });
    });

    if (resolved.state === 'captured') {
      await this.territoryEngine.invalidateMapCache();
      this.realtime?.emitToUser(params.attackerId, 'territory:captured', {
        captureId: resolved.id,
        territoryId: resolved.territoryId,
        capturedAreaM2: Number(resolved.capturedAreaM2),
      });
      this.realtime?.emitToUser(attempt.defenderId, 'territory:captured', {
        captureId: resolved.id,
        territoryId: resolved.territoryId,
      });
    } else {
      this.realtime?.emitToUser(params.attackerId, 'capture:progress', {
        captureId: resolved.id,
        state: resolved.state,
        progressPct: resolved.progressPct,
        capturedAreaM2: Number(resolved.capturedAreaM2),
        targetAreaM2: Number(resolved.targetAreaM2),
      });
    }

    return this.mapAttempt(resolved);
  }
}
