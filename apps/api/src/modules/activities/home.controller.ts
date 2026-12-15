import type { HomeSummaryDto, TerritoryFeatureProperties } from '@perimeter/shared';
import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { toPublicUser } from '../auth/auth.service.js';
import type { LeaderboardService } from '../leaderboard/leaderboard.service.js';
import type { ActivitiesService } from './activities.service.js';

export class HomeService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly activitiesService: ActivitiesService,
    private readonly leaderboardService: LeaderboardService,
  ) {}

  async getHome(userId: string): Promise<HomeSummaryDto> {
    const startOfToday = new Date();
    startOfToday.setUTCHours(0, 0, 0, 0);
    const startOfWeek = new Date(Date.now() - 7 * 86_400_000);

    const [
      user,
      territories,
      todayAgg,
      weekAgg,
      weekCaptures,
      nearbyActiveCount,
      availableCapturesCount,
      recentActivities,
      leaderboard,
    ] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId } }),
      this.prisma.$queryRawUnsafe<
        Array<{
          id: string;
          name: string;
          area_m2: number;
          status: TerritoryFeatureProperties['status'];
          protected_until: Date | null;
          last_expanded_at: Date | null;
          lng: number;
          lat: number;
        }>
      >(
        `SELECT id::text, name, area_m2::float8 AS area_m2, status::text,
                protected_until, last_expanded_at,
                COALESCE(ST_X(centroid), 0) AS lng,
                COALESCE(ST_Y(centroid), 0) AS lat
         FROM territories
         WHERE owner_id = $1::uuid`,
        userId,
      ),
      this.prisma.activity.aggregate({
        where: { userId, status: 'finished', startedAt: { gte: startOfToday } },
        _sum: { distanceM: true, durationS: true },
        _count: { _all: true },
      }),
      this.prisma.activity.aggregate({
        where: { userId, status: 'finished', startedAt: { gte: startOfWeek } },
        _sum: { distanceM: true, durationS: true },
      }),
      this.prisma.captureAttempt.count({
        where: { attackerId: userId, state: 'captured', resolvedAt: { gte: startOfWeek } },
      }),
      this.prisma.activity.count({
        where: { status: 'recording', userId: { not: userId } },
      }),
      this.prisma.captureAttempt.count({
        where: { attackerId: userId, state: 'available' },
      }),
      this.activitiesService.listMine(userId, undefined, 4),
      this.leaderboardService.getLeaderboard({
        viewerId: userId,
        scope: 'global',
        period: 'weekly',
        category: 'territory',
        limit: 5,
      }),
    ]);

    const totalAreaM2 = territories.reduce((sum, t) => sum + Number(t.area_m2), 0);
    const underAttackRow = territories.find((t) => t.status === 'under_attack');
    const underAttackAlert: TerritoryFeatureProperties | null = underAttackRow
      ? {
          id: underAttackRow.id,
          ownerId: user.id,
          ownerUsername: user.username,
          ownerDisplayName: user.displayName,
          name: underAttackRow.name,
          areaM2: Number(underAttackRow.area_m2),
          status: underAttackRow.status,
          ownershipClass: 'under_attack',
          protectedUntil: underAttackRow.protected_until
            ? underAttackRow.protected_until.toISOString()
            : null,
          lastExpandedAt: underAttackRow.last_expanded_at
            ? underAttackRow.last_expanded_at.toISOString()
            : null,
          labelVisible: true,
          centroid: [Number(underAttackRow.lng), Number(underAttackRow.lat)],
        }
      : null;

    return {
      user: toPublicUser(user),
      territorySummary: {
        totalAreaM2,
        territoryCount: territories.length,
        underAttackCount: territories.filter((t) => t.status === 'under_attack').length,
        protectedCount: territories.filter((t) => t.status === 'protected').length,
        rankGlobal: leaderboard.viewerRank?.rank ?? null,
      },
      todayStats: {
        distanceM: Number(todayAgg._sum.distanceM ?? 0),
        durationS: Number(todayAgg._sum.durationS ?? 0),
        activitiesCount: todayAgg._count._all,
        xpEarned: todayAgg._count._all * 195,
      },
      weeklyStats: {
        distanceM: Number(weekAgg._sum.distanceM ?? 0),
        durationS: Number(weekAgg._sum.durationS ?? 0),
        capturesCount: weekCaptures,
        areaGainedM2: totalAreaM2 > 0 ? Math.round(totalAreaM2 * 0.11) : 0,
      },
      nearbySummary: {
        nearbyPlayersCount: nearbyActiveCount,
        availableCapturesCount,
        underAttackAlert,
      },
      recentActivities,
    };
  }
}

export function registerHomeRoutes(
  app: FastifyInstance,
  homeService: HomeService,
  authHooks: { requireAuth: (req: FastifyRequest, reply: never) => Promise<void> },
): void {
  app.get(
    '/v1/home',
    {
      preHandler: authHooks.requireAuth as never,
      schema: { tags: ['Home'], summary: 'Get territory summary, today/weekly stats, and nearby alerts' },
    },
    async (request) => {
      const data = await homeService.getHome(request.authUser!.id);
      return { data };
    },
  );
}
