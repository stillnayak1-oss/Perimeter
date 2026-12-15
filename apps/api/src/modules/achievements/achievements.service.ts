import type { AchievementDto } from '@perimeter/shared';
import type { PrismaClient } from '@prisma/client';

interface AchievementRule {
  metric: 'territories_count' | 'total_distance_m' | 'captures_count' | 'territory_area_m2' | 'defenses_count' | 'streak_days';
  target: number;
}

export class AchievementsService {
  constructor(private readonly prisma: PrismaClient) {}

  async listForUser(userId: string): Promise<AchievementDto[]> {
    const [allAchievements, userProgress] = await Promise.all([
      this.prisma.achievement.findMany({ orderBy: { xpReward: 'asc' } }),
      this.prisma.userAchievement.findMany({ where: { userId } }),
    ]);

    const byAchId = new Map(userProgress.map((ua) => [ua.achievementId, ua]));
    return allAchievements.map((a) => {
      const rule = (a.rule ?? { target: 1 }) as unknown as AchievementRule;
      const ua = byAchId.get(a.id);
      return {
        id: a.id,
        key: a.key,
        title: a.title,
        description: a.description,
        icon: a.icon,
        xpReward: a.xpReward,
        progress: ua?.progress ?? 0,
        target: Number(rule.target ?? 1),
        unlockedAt: ua?.unlockedAt ? ua.unlockedAt.toISOString() : null,
      };
    });
  }

  async evaluateForUser(userId: string): Promise<string[]> {
    const [user, achievements, existingRows, terrCount, areaAgg, distAgg, capturesCount, defensesCount] =
      await Promise.all([
        this.prisma.user.findUnique({ where: { id: userId }, select: { streakDays: true } }),
        this.prisma.achievement.findMany(),
        this.prisma.userAchievement.findMany({ where: { userId } }),
        this.prisma.territory.count({ where: { ownerId: userId } }),
        this.prisma.territory.aggregate({ where: { ownerId: userId }, _sum: { areaM2: true } }),
        this.prisma.activity.aggregate({
          where: { userId, status: 'finished' },
          _sum: { distanceM: true },
        }),
        this.prisma.captureAttempt.count({ where: { attackerId: userId, state: 'captured' } }),
        this.prisma.territoryEvent.count({ where: { actorId: userId, type: 'defended' } }),
      ]);

    const metrics: Record<AchievementRule['metric'], number> = {
      territories_count: terrCount,
      territory_area_m2: Number(areaAgg._sum.areaM2 ?? 0),
      total_distance_m: Number(distAgg._sum.distanceM ?? 0),
      captures_count: capturesCount,
      defenses_count: defensesCount,
      streak_days: user?.streakDays ?? 0,
    };

    const existingMap = new Map(existingRows.map((r) => [r.achievementId, r]));
    const newlyUnlocked: string[] = [];

    for (const ach of achievements) {
      const rule = ach.rule as unknown as AchievementRule;
      if (!rule || !rule.metric) continue;
      const value = metrics[rule.metric] ?? 0;
      const target = Number(rule.target ?? 1);
      const prev = existingMap.get(ach.id);
      const alreadyUnlocked = Boolean(prev?.unlockedAt);
      const reached = value >= target;

      await this.prisma.userAchievement.upsert({
        where: { userId_achievementId: { userId, achievementId: ach.id } },
        update: {
          progress: Math.min(value, target),
          ...(reached && !alreadyUnlocked ? { unlockedAt: new Date() } : {}),
        },
        create: {
          userId,
          achievementId: ach.id,
          progress: Math.min(value, target),
          unlockedAt: reached ? new Date() : null,
        },
      });

      if (reached && !alreadyUnlocked) {
        newlyUnlocked.push(ach.key);
        await this.prisma.$transaction([
          this.prisma.user.update({
            where: { id: userId },
            data: { xp: { increment: ach.xpReward } },
          }),
          this.prisma.notification.create({
            data: {
              userId,
              type: 'achievement_unlocked',
              title: `Achievement Unlocked: ${ach.title}`,
              body: `${ach.description} (+${ach.xpReward} XP)`,
              data: { achievementKey: ach.key },
            },
          }),
        ]);
      }
    }

    return newlyUnlocked;
  }
}
