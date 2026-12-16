import type { NotificationType } from '@perimeter/shared';
import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import type { AppEnv } from '../config/env.js';
import { runDatabaseMaintenance } from '../lib/maintenance.js';
import { QUEUE_NAMES } from '../lib/queues.js';
import type { AchievementsService } from '../modules/achievements/achievements.service.js';
import type { CaptureService } from '../modules/capture/capture.service.js';
import type { LeaderboardService } from '../modules/leaderboard/leaderboard.service.js';
import type { NotificationsService } from '../modules/social/social.controller.js';

export function startWorkers(deps: {
  env: AppEnv;
  redis: Redis;
  prisma: PrismaClient;
  captureService: CaptureService;
  leaderboardService?: LeaderboardService;
  achievementsService?: AchievementsService;
  notificationsService?: NotificationsService;
}): Worker[] {
  const connection = deps.redis as unknown as ConnectionOptions;

  // Schedule nightly maintenance cron at 03:00 UTC
  const nightlyQueue = new Queue(QUEUE_NAMES.NIGHTLY_CLEANUP, { connection });
  void nightlyQueue
    .add(
      'nightly-maintenance',
      {},
      { repeat: { pattern: '0 3 * * *' }, removeOnComplete: 10, removeOnFail: 20 },
    )
    .catch(() => {})
    .finally(() => {
      void nightlyQueue.close().catch(() => {});
    });

  const cleanupWorker = new Worker(
    QUEUE_NAMES.NIGHTLY_CLEANUP,
    async () => {
      await runDatabaseMaintenance(deps.prisma, deps.env.GPS_RETENTION_DAYS);
    },
    { connection },
  );

  const captureExpireWorker = new Worker(
    QUEUE_NAMES.CAPTURE_EXPIRE,
    async (job) => {
      const { captureId, attackerId } = job.data as { captureId?: string; attackerId?: string };
      if (captureId && attackerId) {
        await deps.captureService.abortCapture(attackerId, captureId).catch(() => {});
      }
    },
    { connection },
  );

  const leaderboardWorker = new Worker(
    QUEUE_NAMES.LEADERBOARD_RECOMPUTE,
    async () => {
      if (deps.leaderboardService) {
        await deps.leaderboardService.recomputeGlobalSnapshots();
      }
    },
    { connection },
  );

  const achievementWorker = new Worker(
    QUEUE_NAMES.ACHIEVEMENT_EVAL,
    async (job) => {
      const { userId } = job.data as { userId?: string };
      if (userId && deps.achievementsService) {
        await deps.achievementsService.evaluateForUser(userId);
      }
    },
    { connection },
  );

  const notificationsWorker = new Worker(
    QUEUE_NAMES.NOTIFICATIONS_DISPATCH,
    async (job) => {
      const data = job.data as {
        userId?: string;
        type?: NotificationType;
        title?: string;
        body?: string;
        data?: Record<string, unknown>;
      };
      if (data.userId && data.type && data.title && data.body && deps.notificationsService) {
        await deps.notificationsService.dispatchNotification({
          userId: data.userId,
          type: data.type,
          title: data.title,
          body: data.body,
          data: data.data,
        });
      }
    },
    { connection },
  );

  const activityFinalizeWorker = new Worker(
    QUEUE_NAMES.ACTIVITY_FINALIZE,
    async () => {
      // Reserved for asynchronous post-finish analytics & cleanup
    },
    { connection },
  );

  const thumbnailWorker = new Worker(
    QUEUE_NAMES.TERRITORY_THUMBNAIL,
    async () => {
      // Reserved for async raster thumbnail generation
    },
    { connection },
  );

  return [
    cleanupWorker,
    captureExpireWorker,
    leaderboardWorker,
    achievementWorker,
    notificationsWorker,
    activityFinalizeWorker,
    thumbnailWorker,
  ];
}
