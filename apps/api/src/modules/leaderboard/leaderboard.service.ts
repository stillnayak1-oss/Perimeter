import type {
  LeaderboardCategory,
  LeaderboardEntryDto,
  LeaderboardPeriod,
  LeaderboardResponseDto,
  LeaderboardScope,
} from '@perimeter/shared';
import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';

const SCOPE_RADIUS_M: Record<Exclude<LeaderboardScope, 'global'>, number> = {
  nearby: 25_000,
  city: 50_000,
  country: 500_000,
};

export class LeaderboardService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly redis?: Redis,
  ) {}

  private async resolvePeriodWindow(
    period: LeaderboardPeriod,
  ): Promise<{ start: Date | null; end: Date | null }> {
    const now = Date.now();
    switch (period) {
      case 'daily':
        return { start: new Date(now - 24 * 3600_000), end: null };
      case 'weekly':
        return { start: new Date(now - 7 * 86_400_000), end: null };
      case 'monthly':
        return { start: new Date(now - 30 * 86_400_000), end: null };
      case 'season': {
        const active = await this.prisma.season.findFirst({
          where: { startsAt: { lte: new Date() }, endsAt: { gte: new Date() } },
          orderBy: { startsAt: 'desc' },
        });
        if (active) {
          return { start: active.startsAt, end: active.endsAt };
        }
        return { start: new Date(now - 90 * 86_400_000), end: null };
      }
      case 'all_time':
        return { start: null, end: null };
    }
  }

  private async resolveScopeCenter(
    scope: LeaderboardScope,
    viewerId: string | null,
    lat?: number,
    lng?: number,
  ): Promise<{ lat: number; lng: number; radiusM: number } | null> {
    if (scope === 'global') return null;
    const radiusM = SCOPE_RADIUS_M[scope];
    if (typeof lat === 'number' && typeof lng === 'number') {
      return { lat, lng, radiusM };
    }
    if (!viewerId) return null;

    const rows = await this.prisma.$queryRawUnsafe<Array<{ lat: number; lng: number }>>(
      `SELECT ST_Y(centroid) AS lat, ST_X(centroid) AS lng
       FROM territories
       WHERE owner_id = $1::uuid AND centroid IS NOT NULL
       ORDER BY area_m2 DESC
       LIMIT 1`,
      viewerId,
    );
    if (rows[0]) {
      return { lat: Number(rows[0].lat), lng: Number(rows[0].lng), radiusM };
    }
    return null;
  }

  async getLeaderboard(params: {
    viewerId: string | null;
    scope: LeaderboardScope;
    period: LeaderboardPeriod;
    category: LeaderboardCategory;
    lat?: number;
    lng?: number;
    limit: number;
  }): Promise<LeaderboardResponseDto> {
    const zsetKey = `lb:${params.scope}:${params.period}:${params.category}`;
    const [{ start: cutoffStart, end: cutoffEnd }, scopeCenter] = await Promise.all([
      this.resolvePeriodWindow(params.period),
      this.resolveScopeCenter(params.scope, params.viewerId, params.lat, params.lng),
    ]);

    const scopeWhere = scopeCenter
      ? `AND (
           EXISTS (
             SELECT 1 FROM territories t_geo
             WHERE t_geo.owner_id = u.id
               AND t_geo.centroid IS NOT NULL
               AND ST_DWithin(
                 t_geo.centroid::geography,
                 ST_SetSRID(ST_MakePoint($3::float8, $4::float8), 4326)::geography,
                 $5::float8
               )
           )
           OR EXISTS (
             SELECT 1 FROM activities a_geo
             JOIN activity_points ap_geo ON ap_geo.activity_id = a_geo.id
             WHERE a_geo.user_id = u.id
               AND ST_DWithin(
                 ap_geo.location::geography,
                 ST_SetSRID(ST_MakePoint($3::float8, $4::float8), 4326)::geography,
                 $5::float8
               )
           )
         )`
      : '';

    let rows: Array<{
      user_id: string;
      username: string;
      display_name: string;
      avatar_url: string | null;
      level: number;
      val: number;
    }> = [];

    const geoParams: unknown[] = scopeCenter
      ? [cutoffStart, cutoffEnd, scopeCenter.lng, scopeCenter.lat, scopeCenter.radiusM]
      : [cutoffStart, cutoffEnd];

    if (params.category === 'territory') {
      const terrScopeWhere = scopeCenter
        ? scopeWhere.replace(/\$3/g, '$1').replace(/\$4/g, '$2').replace(/\$5/g, '$3')
        : '';
      const terrParams: unknown[] = scopeCenter
        ? [scopeCenter.lng, scopeCenter.lat, scopeCenter.radiusM]
        : [];
      rows = await this.prisma.$queryRawUnsafe(
        `SELECT u.id::text AS user_id, u.username::text, u.display_name, u.avatar_url, u.level,
                COALESCE(SUM(t.area_m2)::float8, 0) AS val
         FROM users u
         LEFT JOIN territories t ON t.owner_id = u.id
         WHERE u.deleted_at IS NULL
         ${terrScopeWhere}
         GROUP BY u.id
         ORDER BY val DESC, u.xp DESC
         LIMIT 200`,
        ...terrParams,
      );
    } else if (params.category === 'distance') {
      rows = await this.prisma.$queryRawUnsafe(
        `SELECT u.id::text AS user_id, u.username::text, u.display_name, u.avatar_url, u.level,
                COALESCE(SUM(a.distance_m)::float8, 0) AS val
         FROM users u
         LEFT JOIN activities a ON a.user_id = u.id
           AND a.status = 'finished'
           AND ($1::timestamp IS NULL OR a.started_at >= $1)
           AND ($2::timestamp IS NULL OR a.started_at <= $2)
         WHERE u.deleted_at IS NULL
         ${scopeWhere}
         GROUP BY u.id
         ORDER BY val DESC, u.xp DESC
         LIMIT 200`,
        ...geoParams,
      );
    } else if (params.category === 'captures') {
      rows = await this.prisma.$queryRawUnsafe(
        `SELECT u.id::text AS user_id, u.username::text, u.display_name, u.avatar_url, u.level,
                COUNT(c.id)::float8 AS val
         FROM users u
         LEFT JOIN capture_attempts c ON c.attacker_id = u.id
           AND c.state = 'captured'
           AND ($1::timestamp IS NULL OR c.resolved_at >= $1)
           AND ($2::timestamp IS NULL OR c.resolved_at <= $2)
         WHERE u.deleted_at IS NULL
         ${scopeWhere}
         GROUP BY u.id
         ORDER BY val DESC, u.xp DESC
         LIMIT 200`,
        ...geoParams,
      );
    } else {
      rows = await this.prisma.$queryRawUnsafe(
        `SELECT u.id::text AS user_id, u.username::text, u.display_name, u.avatar_url, u.level,
                COUNT(a.id)::float8 AS val
         FROM users u
         LEFT JOIN activities a ON a.user_id = u.id
           AND a.status = 'finished'
           AND ($1::timestamp IS NULL OR a.started_at >= $1)
           AND ($2::timestamp IS NULL OR a.started_at <= $2)
         WHERE u.deleted_at IS NULL
         ${scopeWhere}
         GROUP BY u.id
         ORDER BY val DESC, u.xp DESC
         LIMIT 200`,
        ...geoParams,
      );
    }

    // Update Redis Sorted Set cache asynchronously
    if (this.redis && rows.length > 0) {
      try {
        const pipeline = this.redis.pipeline();
        pipeline.del(zsetKey);
        for (const r of rows) {
          pipeline.zadd(zsetKey, r.val, r.user_id);
        }
        pipeline.expire(zsetKey, 60);
        await pipeline.exec();
      } catch {
        // Non-fatal
      }
    }

    const ranked: LeaderboardEntryDto[] = rows.map((r, index) => ({
      rank: index + 1,
      userId: r.user_id,
      username: r.username,
      displayName: r.display_name,
      avatarUrl: r.avatar_url,
      level: r.level,
      value: Number(r.val),
      isViewer: Boolean(params.viewerId && params.viewerId === r.user_id),
    }));

    const entries = ranked.slice(0, params.limit);
    const viewerRank = params.viewerId
      ? ranked.find((e) => e.userId === params.viewerId) ?? null
      : null;

    return {
      scope: params.scope,
      period: params.period,
      category: params.category,
      entries,
      viewerRank,
      computedAt: new Date().toISOString(),
    };
  }

  /**
   * Recomputes and persists global leaderboard snapshots for background worker jobs.
   */
  async recomputeGlobalSnapshots(): Promise<void> {
    const periods: LeaderboardPeriod[] = ['weekly', 'season', 'all_time'];
    const categories: LeaderboardCategory[] = ['territory', 'distance', 'captures', 'activities'];
    const now = new Date();

    for (const period of periods) {
      for (const category of categories) {
        const res = await this.getLeaderboard({
          viewerId: null,
          scope: 'global',
          period,
          category,
          limit: 100,
        });
        await this.prisma.$transaction([
          this.prisma.leaderboardSnapshot.deleteMany({
            where: { scope: 'global', period, category },
          }),
          ...(res.entries.length > 0
            ? [
                this.prisma.leaderboardSnapshot.createMany({
                  data: res.entries.map((entry) => ({
                    scope: 'global',
                    period,
                    category,
                    userId: entry.userId,
                    rank: entry.rank,
                    value: entry.value,
                    computedAt: now,
                  })),
                }),
              ]
            : []),
        ]);
      }
    }
  }
}
