import { Worker, type ConnectionOptions } from 'bullmq';
import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import type { AppEnv } from '../config/env.js';
import { QUEUE_NAMES } from '../lib/queues.js';
import type { CaptureService } from '../modules/capture/capture.service.js';

export function startWorkers(deps: {
  env: AppEnv;
  redis: Redis;
  prisma: PrismaClient;
  captureService: CaptureService;
}): Worker[] {
  const connection = deps.redis as unknown as ConnectionOptions;

  const cleanupWorker = new Worker(
    QUEUE_NAMES.NIGHTLY_CLEANUP,
    async () => {
      const retentionCutoff = new Date(Date.now() - deps.env.GPS_RETENTION_DAYS * 86_400_000);
      await deps.prisma.session.deleteMany({
        where: {
          OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { not: null } }],
        },
      });
      await deps.prisma.$executeRawUnsafe(
        `DELETE FROM activity_points WHERE recorded_at < $1`,
        retentionCutoff,
      );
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

  return [cleanupWorker, captureExpireWorker];
}
