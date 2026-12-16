import {
  ErrorCodes,
  type ActivityDto,
  type BulkSyncActivitiesRequest,
  type GpsPointInput,
  type StartActivityRequest,
} from '@perimeter/shared';
import type { PrismaClient } from '@prisma/client';
import { territoryConfig } from '../../config/territory.config.js';
import { AppError } from '../../lib/errors.js';
import { type JobScheduler, QUEUE_NAMES } from '../../lib/queues.js';
import type { AchievementsService } from '../achievements/achievements.service.js';
import type { CaptureService } from '../capture/capture.service.js';
import type { PrivacyPolicyService } from '../privacy/privacy.service.js';
import type { RealtimeService } from '../realtime/realtime.service.js';
import type { TerritoryEngineService } from '../territories/territoryEngine.service.js';
import type { AntiCheatService } from './../tracking/antiCheat.service.js';
import type { UsersService } from '../users/users.service.js';

export class ActivitiesService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly antiCheat: AntiCheatService,
    private readonly territoryEngine: TerritoryEngineService,
    private readonly captureService: CaptureService,
    private readonly achievements: AchievementsService,
    private readonly privacy: PrivacyPolicyService,
    private readonly usersService: UsersService,
    private readonly queues?: JobScheduler,
    private readonly realtime?: RealtimeService,
  ) {}

  private toDto(
    row: {
      id: string;
      clientActivityId: string;
      userId: string;
      type: ActivityDto['type'];
      status: ActivityDto['status'];
      startedAt: Date;
      endedAt: Date | null;
      distanceM: number;
      durationS: number;
      avgPaceSecPerKm: number | null;
      avgSpeedMps: number | null;
      visibility: ActivityDto['visibility'];
      isSynced: boolean;
      trustScore: number;
    },
    routeGeoJson: ActivityDto['routeGeoJson'] = null,
    extras: Partial<ActivityDto> = {},
  ): ActivityDto {
    return {
      id: row.id,
      clientActivityId: row.clientActivityId,
      userId: row.userId,
      type: row.type,
      status: row.status,
      startedAt: row.startedAt.toISOString(),
      endedAt: row.endedAt ? row.endedAt.toISOString() : null,
      distanceM: row.distanceM,
      durationS: row.durationS,
      avgPaceSecPerKm: row.avgPaceSecPerKm,
      avgSpeedMps: row.avgSpeedMps,
      visibility: row.visibility,
      isSynced: row.isSynced,
      trustScore: row.trustScore,
      routeGeoJson,
      ...(row.status === 'flagged' ? { reviewNotice: 'Activity under review' } : {}),
      ...extras,
    };
  }

  async startActivity(userId: string, input: StartActivityRequest): Promise<ActivityDto> {
    const existing = await this.prisma.activity.findUnique({
      where: {
        userId_clientActivityId: {
          userId,
          clientActivityId: input.clientActivityId,
        },
      },
    });
    if (existing) {
      return this.toDto(existing);
    }

    const settings = await this.prisma.userSettings.findUnique({ where: { userId } });
    const created = await this.prisma.activity.create({
      data: {
        userId,
        clientActivityId: input.clientActivityId,
        type: input.type,
        status: 'recording',
        startedAt: input.startedAt ? new Date(input.startedAt) : new Date(),
        visibility: input.visibility ?? settings?.activityVisibility ?? 'public',
      },
    });

    return this.toDto(created);
  }

  private async insertRawPoints(activityId: string, points: GpsPointInput[]): Promise<number> {
    let maxSeq = -1;
    for (const pt of points) {
      if (pt.seq > maxSeq) maxSeq = pt.seq;
      await this.prisma.$executeRawUnsafe(
        `INSERT INTO activity_points (activity_id, seq, recorded_at, location, accuracy_m, speed_mps, altitude_m)
         VALUES ($1::uuid, $2::int, $3::timestamp, ST_SetSRID(ST_MakePoint($4::float8, $5::float8), 4326), $6::float8, $7::float8, $8::float8)
         ON CONFLICT (activity_id, seq, recorded_at) DO NOTHING`,
        activityId,
        pt.seq,
        new Date(pt.recordedAt),
        pt.lng,
        pt.lat,
        pt.accuracyM ?? 10,
        pt.speedMps ?? null,
        pt.altitudeM ?? null,
      );
    }
    return maxSeq;
  }

  private async loadPoints(activityId: string): Promise<GpsPointInput[]> {
    const rows = await this.prisma.$queryRawUnsafe<
      Array<{
        seq: number;
        recorded_at: Date;
        lng: number;
        lat: number;
        accuracy_m: number;
        speed_mps: number | null;
        altitude_m: number | null;
      }>
    >(
      `SELECT seq, recorded_at, ST_X(location) AS lng, ST_Y(location) AS lat,
              accuracy_m, speed_mps, altitude_m
       FROM activity_points
       WHERE activity_id = $1::uuid
       ORDER BY seq ASC`,
      activityId,
    );

    return rows.map((r) => ({
      seq: Number(r.seq),
      recordedAt: r.recorded_at.toISOString(),
      lng: Number(r.lng),
      lat: Number(r.lat),
      accuracyM: Number(r.accuracy_m),
      ...(r.speed_mps !== null ? { speedMps: Number(r.speed_mps) } : {}),
      ...(r.altitude_m !== null ? { altitudeM: Number(r.altitude_m) } : {}),
    }));
  }

  async appendPoints(userId: string, activityId: string, points: GpsPointInput[]) {
    const activity = await this.prisma.activity.findFirst({
      where: { id: activityId, userId },
    });
    if (!activity) {
      throw new AppError({
        status: 404,
        code: ErrorCodes.NOT_FOUND,
        title: 'Activity Not Found',
        detail: 'Activity session not found.',
      });
    }
    if (!['recording', 'paused'].includes(activity.status)) {
      throw new AppError({
        status: 409,
        code: ErrorCodes.ACTIVITY_INVALID_STATE,
        title: 'Activity Closed',
        detail: 'Cannot append GPS points to a finalized or discarded activity.',
      });
    }

    const acceptedSeqMax = await this.insertRawPoints(activityId, points);
    const allPoints = await this.loadPoints(activityId);
    const analysis = this.antiCheat.analyze(activity.type, allPoints);

    await this.prisma.activity.update({
      where: { id: activityId },
      data: {
        distanceM: analysis.distanceM,
        durationS: analysis.durationS,
        avgSpeedMps: analysis.avgSpeedMps,
        avgPaceSecPerKm: analysis.avgPaceSecPerKm,
      },
    });

    this.realtime?.emitToUser(userId, 'activity:metrics', {
      activityId,
      distanceM: analysis.distanceM,
      durationS: analysis.durationS,
      paceSecPerKm: analysis.avgPaceSecPerKm,
    });

    // Live capture progress check if any capture is active
    await this.captureService.evaluateForActivity({
      activityId,
      attackerId: userId,
      points: allPoints,
      isFinishing: false,
    });

    return {
      acceptedSeqMax,
      distanceM: analysis.distanceM,
      durationS: analysis.durationS,
    };
  }

  async pauseActivity(userId: string, activityId: string): Promise<ActivityDto> {
    const activity = await this.prisma.activity.findFirst({ where: { id: activityId, userId } });
    if (!activity) {
      throw new AppError({
        status: 404,
        code: ErrorCodes.NOT_FOUND,
        title: 'Activity Not Found',
        detail: 'Activity not found.',
      });
    }
    if (activity.status === 'paused') return this.toDto(activity);
    if (activity.status !== 'recording') {
      throw new AppError({
        status: 409,
        code: ErrorCodes.ACTIVITY_INVALID_STATE,
        title: 'Invalid Activity State',
        detail: 'Only recording activities can be paused.',
      });
    }
    const updated = await this.prisma.activity.update({
      where: { id: activityId },
      data: { status: 'paused' },
    });
    return this.toDto(updated);
  }

  async resumeActivity(userId: string, activityId: string): Promise<ActivityDto> {
    const activity = await this.prisma.activity.findFirst({ where: { id: activityId, userId } });
    if (!activity) {
      throw new AppError({
        status: 404,
        code: ErrorCodes.NOT_FOUND,
        title: 'Activity Not Found',
        detail: 'Activity not found.',
      });
    }
    if (activity.status === 'recording') return this.toDto(activity);
    if (activity.status !== 'paused') {
      throw new AppError({
        status: 409,
        code: ErrorCodes.ACTIVITY_INVALID_STATE,
        title: 'Invalid Activity State',
        detail: 'Only paused activities can be resumed.',
      });
    }
    const updated = await this.prisma.activity.update({
      where: { id: activityId },
      data: { status: 'recording' },
    });
    return this.toDto(updated);
  }

  async discardActivity(userId: string, activityId: string): Promise<void> {
    const activity = await this.prisma.activity.findFirst({ where: { id: activityId, userId } });
    if (!activity) {
      throw new AppError({
        status: 404,
        code: ErrorCodes.NOT_FOUND,
        title: 'Activity Not Found',
        detail: 'Activity not found.',
      });
    }
    if (['finished', 'flagged'].includes(activity.status)) {
      throw new AppError({
        status: 409,
        code: ErrorCodes.ACTIVITY_INVALID_STATE,
        title: 'Cannot Discard',
        detail: 'Finished activities cannot be discarded.',
      });
    }
    await this.prisma.activity.update({
      where: { id: activityId },
      data: { status: 'discarded', endedAt: new Date() },
    });
  }

  async finishActivity(
    userId: string,
    activityId: string,
    trailingPoints?: GpsPointInput[],
    endedAtStr?: string,
    clientDurationS?: number,
  ): Promise<ActivityDto> {
    const activity = await this.prisma.activity.findFirst({ where: { id: activityId, userId } });
    if (!activity) {
      throw new AppError({
        status: 404,
        code: ErrorCodes.NOT_FOUND,
        title: 'Activity Not Found',
        detail: 'Activity not found.',
      });
    }

    // Idempotent finish: return existing result if already finalized
    if (activity.status === 'finished' || activity.status === 'flagged') {
      return this.getActivity(userId, activityId);
    }

    if (trailingPoints && trailingPoints.length > 0) {
      await this.insertRawPoints(activityId, trailingPoints);
    }

    const points = await this.loadPoints(activityId);
    const analysis = this.antiCheat.analyze(activity.type, points);
    const endedAt = endedAtStr ? new Date(endedAtStr) : new Date();
    const wallClockS = Math.max(
      0,
      Math.round((endedAt.getTime() - activity.startedAt.getTime()) / 1000),
    );
    const finalDurationS =
      clientDurationS !== undefined && clientDurationS > 0
        ? wallClockS > 0
          ? Math.min(wallClockS, clientDurationS)
          : clientDurationS
        : Math.max(analysis.durationS, points.length >= 2 ? analysis.durationS : wallClockS);
    const finalAvgSpeedMps =
      finalDurationS > 0
        ? Number((analysis.distanceM / finalDurationS).toFixed(2))
        : analysis.avgSpeedMps;
    const finalAvgPaceSecPerKm =
      finalAvgSpeedMps && finalAvgSpeedMps > 0.2
        ? Math.round(1000 / finalAvgSpeedMps)
        : analysis.avgPaceSecPerKm;
    const finalStatus = analysis.isFlagged ? 'flagged' : 'finished';

    // Store route LineString if >= 2 points
    if (points.length >= 2) {
      const lineGeoJson = JSON.stringify({
        type: 'LineString',
        coordinates: points.map((p) => [p.lng, p.lat]),
      });
      await this.prisma.$executeRawUnsafe(
        `UPDATE activities
         SET status = $1::"ActivityStatus",
             ended_at = $2,
             distance_m = $3,
             duration_s = $4,
             avg_pace_s_per_km = $5,
             avg_speed_mps = $6,
             route = ST_SetSRID(ST_GeomFromGeoJSON($7), 4326),
             trust_score = $8,
             is_synced = true,
             updated_at = NOW()
         WHERE id = $9::uuid`,
        finalStatus,
        endedAt,
        analysis.distanceM,
        finalDurationS,
        finalAvgPaceSecPerKm,
        finalAvgSpeedMps,
        lineGeoJson,
        analysis.trustScore,
        activityId,
      );
    } else {
      await this.prisma.activity.update({
        where: { id: activityId },
        data: {
          status: finalStatus,
          endedAt,
          distanceM: analysis.distanceM,
          durationS: finalDurationS,
          avgPaceSecPerKm: finalAvgPaceSecPerKm,
          avgSpeedMps: finalAvgSpeedMps,
          trustScore: analysis.trustScore,
          isSynced: true,
        },
      });
    }

    let territoryDeltaM2 = 0;
    let territoryExpansionPct: number | null = null;
    let beforeGeometry: ActivityDto['beforeGeometry'] = null;
    let afterGeometry: ActivityDto['afterGeometry'] = null;
    let xpEarned = 0;
    let captureResult = null;

    if (!analysis.isFlagged) {
      const delta = await this.territoryEngine.processFinishedActivity({
        userId,
        activityId,
        points,
        distanceM: analysis.distanceM,
      });
      territoryDeltaM2 = delta.areaDeltaM2;
      beforeGeometry = (delta.beforeGeoJson as ActivityDto['beforeGeometry']) ?? null;
      afterGeometry = (delta.afterGeoJson as ActivityDto['afterGeometry']) ?? null;
      if (territoryDeltaM2 > 0) {
        const totalBeforeRow = await this.prisma.territory.aggregate({
          where: { ownerId: userId },
          _sum: { areaM2: true },
        });
        const totalAfter = Number(totalBeforeRow._sum.areaM2 ?? 0);
        const totalBefore = Math.max(0, totalAfter - territoryDeltaM2);
        territoryExpansionPct =
          totalBefore > 0
            ? Math.round((territoryDeltaM2 / totalBefore) * 1000) / 10
            : 100;
      }

      captureResult = await this.captureService.evaluateForActivity({
        activityId,
        attackerId: userId,
        points,
        isFinishing: true,
      });

      xpEarned =
        territoryConfig.XP_FINISH_ACTIVITY_BASE +
        Math.round((analysis.distanceM / 1000) * territoryConfig.XP_FINISH_ACTIVITY_PER_KM) +
        Math.round((territoryDeltaM2 / 1_000_000) * territoryConfig.XP_TERRITORY_EXPAND_PER_KM2);

      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { xp: true } });
      const nextXp = (user?.xp ?? 0) + xpEarned;
      const nextLevel = Math.max(1, 1 + Math.floor(nextXp / territoryConfig.XP_PER_LEVEL_BASE));

      await this.prisma.user.update({
        where: { id: userId },
        data: { xp: nextXp, level: nextLevel, lastActiveAt: new Date() },
      });

      await this.achievements.evaluateForUser(userId);
      await this.queues?.enqueue(QUEUE_NAMES.LEADERBOARD_RECOMPUTE, 'recompute', { userId });

      if (delta.territoryId && delta.eventType === 'expanded') {
        this.realtime?.emitToUser(userId, 'territory:expanded', {
          territoryId: delta.territoryId,
          areaDeltaM2: territoryDeltaM2,
        });
      }
    }

    const updated = await this.prisma.activity.findUniqueOrThrow({ where: { id: activityId } });
    const routeGeoJson =
      points.length >= 2
        ? ({ type: 'LineString', coordinates: points.map((p) => [p.lng, p.lat]) } as const)
        : null;

    return this.toDto(updated, routeGeoJson, {
      territoryDeltaM2,
      territoryExpansionPct,
      beforeGeometry,
      afterGeometry,
      xpEarned,
      captureResult,
      ...(finalStatus === 'flagged' ? { reviewNotice: 'Activity under review' } : {}),
    });
  }

  async syncOfflineActivities(userId: string, payload: BulkSyncActivitiesRequest) {
    // Process queued offline activities in chronological order (Section 9)
    const ordered = [...payload.activities].sort(
      (a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt),
    );

    const results: Array<{
      clientActivityId: string;
      status: 'synced' | 'duplicate' | 'failed';
      activity?: ActivityDto;
      error?: string;
    }> = [];

    for (const item of ordered) {
      try {
        const existing = await this.prisma.activity.findUnique({
          where: {
            userId_clientActivityId: { userId, clientActivityId: item.clientActivityId },
          },
        });

        if (existing && (existing.status === 'finished' || existing.status === 'flagged')) {
          const dto = await this.getActivity(userId, existing.id);
          results.push({ clientActivityId: item.clientActivityId, status: 'duplicate', activity: dto });
          continue;
        }

        const started = existing
          ? await Promise.resolve(this.toDto(existing))
          : await this.startActivity(userId, {
              clientActivityId: item.clientActivityId,
              type: item.type,
              startedAt: item.startedAt,
              visibility: item.visibility,
            });

        const finished = await this.finishActivity(userId, started.id, item.points, item.endedAt);
        results.push({ clientActivityId: item.clientActivityId, status: 'synced', activity: finished });
      } catch (err) {
        results.push({
          clientActivityId: item.clientActivityId,
          status: 'failed',
          error: err instanceof Error ? err.message : 'Sync failed',
        });
      }
    }

    this.realtime?.emitToUser(userId, 'sync:status', {
      processed: results.length,
      synced: results.filter((r) => r.status !== 'failed').length,
    });

    return results;
  }

  async listMine(userId: string, cursor?: string, limit = 20): Promise<ActivityDto[]> {
    const rows = await this.prisma.activity.findMany({
      where: { userId, status: { not: 'discarded' } },
      orderBy: { startedAt: 'desc' },
      take: limit,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });

    return rows.map((r) => this.toDto(r));
  }

  async getActivity(viewerId: string | null, activityId: string): Promise<ActivityDto> {
    const rows = await this.prisma.$queryRawUnsafe<
      Array<{
        id: string;
        client_activity_id: string;
        user_id: string;
        type: ActivityDto['type'];
        status: ActivityDto['status'];
        started_at: Date;
        ended_at: Date | null;
        distance_m: number;
        duration_s: number;
        avg_pace_s_per_km: number | null;
        avg_speed_mps: number | null;
        visibility: ActivityDto['visibility'];
        is_synced: boolean;
        trust_score: number;
        route_geojson: string | null;
        default_activity_visibility: ActivityDto['visibility'];
      }>
    >(
      `SELECT a.id::text, a.client_activity_id::text, a.user_id::text,
              a.type::text, a.status::text, a.started_at, a.ended_at,
              a.distance_m, a.duration_s, a.avg_pace_s_per_km, a.avg_speed_mps,
              a.visibility::text, a.is_synced, a.trust_score,
              CASE WHEN a.route IS NOT NULL THEN ST_AsGeoJSON(a.route) ELSE NULL END AS route_geojson,
              COALESCE(s.activity_visibility::text, 'public') AS default_activity_visibility
       FROM activities a
       LEFT JOIN user_settings s ON s.user_id = a.user_id
       WHERE a.id = $1::uuid`,
      activityId,
    );

    const row = rows[0];
    if (!row) {
      throw new AppError({
        status: 404,
        code: ErrorCodes.NOT_FOUND,
        title: 'Activity Not Found',
        detail: 'Activity not found.',
      });
    }

    const rel = await this.usersService.getPrivacyRelationship(viewerId, row.user_id);
    const allowed = this.privacy.canViewActivity(
      {
        viewerId,
        targetId: row.user_id,
        friendshipStatus: rel.friendshipStatus,
        isBlockedEitherWay: rel.isBlockedEitherWay,
      },
      row.visibility,
      row.default_activity_visibility,
    );

    if (!allowed) {
      throw new AppError({
        status: 403,
        code: ErrorCodes.FORBIDDEN,
        title: 'Activity Private',
        detail: 'You do not have permission to view this activity.',
      });
    }

    let routeGeoJson: ActivityDto['routeGeoJson'] = null;
    if (row.route_geojson) {
      const parsed = JSON.parse(row.route_geojson) as {
        type: 'LineString';
        coordinates: Array<[number, number]>;
      };
      const isOwner = viewerId === row.user_id;
      const trimmedCoords = this.privacy.trimRouteCoordinates(parsed.coordinates, isOwner);
      if (trimmedCoords) {
        routeGeoJson = { type: 'LineString', coordinates: trimmedCoords };
      }
    }

    return this.toDto(
      {
        id: row.id,
        clientActivityId: row.client_activity_id,
        userId: row.user_id,
        type: row.type,
        status: row.status,
        startedAt: row.started_at,
        endedAt: row.ended_at,
        distanceM: Number(row.distance_m),
        durationS: Number(row.duration_s),
        avgPaceSecPerKm: row.avg_pace_s_per_km !== null ? Number(row.avg_pace_s_per_km) : null,
        avgSpeedMps: row.avg_speed_mps !== null ? Number(row.avg_speed_mps) : null,
        visibility: row.visibility,
        isSynced: row.is_synced,
        trustScore: Number(row.trust_score),
      },
      routeGeoJson,
    );
  }
}
