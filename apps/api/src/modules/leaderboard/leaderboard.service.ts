import type {
  LeaderboardCategory,
  LeaderboardEntryDto,
  LeaderboardPeriod,
  LeaderboardResponseDto,
  LeaderboardScope,
} from '@perimeter/shared';
import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';

function periodCutoffDate(period: LeaderboardPeriod): Date | null {
  const now = Date.now();
  switch (period) {
    case 'daily':
      return new Date(now - 24 * 3600_000);
    case 'weekly':
      return new Date(now - 7 * 86_400_000);
    case 'monthly':
      return new Date(now - 30 * 86_400_000);
    case 'season':
      return new Date(now - 90 * 86_400_000);
    case 'all_time':
      return null;
  }
}

export class LeaderboardService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly redis?: Redis,
  ) {}

  async getLeaderboard(params: {
    viewerId: string | null;
    scope: LeaderboardScope;
    period: LeaderboardPeriod;
    category: LeaderboardCategory;
    limit: number;
  }): Promise<LeaderboardResponseDto> {
    const zsetKey = `lb:${params.scope}:${params.period}:${params.category}`;
    const cutoff = periodCutoffDate(params.period);

    // Compute live rankings from Postgres source of truth
    let rows: Array<{
      user_id: string;
      username: string;
      display_name: string;
      avatar_url: string | null;
      level: number;
      val: number;
    }> = [];

    if (params.category === 'territory') {
      rows = await this.prisma.$queryRawUnsafe(
        `SELECT u.id::text AS user_id, u.username::text, u.display_name, u.avatar_url, u.level,
                COALESCE(SUM(t.area_m2)::float8, 0) AS val
         FROM users u
         LEFT JOIN territories t ON t.owner_id = u.id
         WHERE u.deleted_at IS NULL
         GROUP BY u.id
         ORDER BY val DESC, u.xp DESC
         LIMIT 200`,
      );
    } else if (params.category === 'distance') {
      rows = await this.prisma.$queryRawUnsafe(
        `SELECT u.id::text AS user_id, u.username::text, u.display_name, u.avatar_url, u.level,
                COALESCE(SUM(a.distance_m)::float8, 0) AS val
         FROM users u
         LEFT JOIN activities a ON a.user_id = u.id
           AND a.status = 'finished'
           AND ($1::timestamp IS NULL OR a.started_at >= $1)
         WHERE u.deleted_at IS NULL
         GROUP BY u.id
         ORDER BY val DESC, u.xp DESC
         LIMIT 200`,
        cutoff,
      );
    } else if (params.category === 'captures') {
      rows = await this.prisma.$queryRawUnsafe(
        `SELECT u.id::text AS user_id, u.username::text, u.display_name, u.avatar_url, u.level,
                COUNT(c.id)::float8 AS val
         FROM users u
         LEFT JOIN capture_attempts c ON c.attacker_id = u.id
           AND c.state = 'captured'
           AND ($1::timestamp IS NULL OR c.resolved_at >= $1)
         WHERE u.deleted_at IS NULL
         GROUP BY u.id
         ORDER BY val DESC, u.xp DESC
         LIMIT 200`,
        cutoff,
      );
    } else {
      rows = await this.prisma.$queryRawUnsafe(
        `SELECT u.id::text AS user_id, u.username::text, u.display_name, u.avatar_url, u.level,
                COUNT(a.id)::float8 AS val
         FROM users u
         LEFT JOIN activities a ON a.user_id = u.id
           AND a.status = 'finished'
           AND ($1::timestamp IS NULL OR a.started_at >= $1)
         WHERE u.deleted_at IS NULL
         GROUP BY u.id
         ORDER BY val DESC, u.xp DESC
         LIMIT 200`,
        cutoff,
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
}
