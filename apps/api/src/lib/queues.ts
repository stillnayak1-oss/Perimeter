import { Queue, type ConnectionOptions } from 'bullmq';
import type { Redis } from 'ioredis';

export const QUEUE_NAMES = {
  ACTIVITY_FINALIZE: 'activity-finalize',
  CAPTURE_EXPIRE: 'capture-expire',
  LEADERBOARD_RECOMPUTE: 'leaderboard-recompute',
  ACHIEVEMENT_EVAL: 'achievement-eval',
  NOTIFICATIONS_DISPATCH: 'notifications-dispatch',
  TERRITORY_THUMBNAIL: 'territory-thumbnail',
  NIGHTLY_CLEANUP: 'nightly-cleanup',
} as const;

export class JobScheduler {
  private readonly queues = new Map<string, Queue>();

  constructor(private readonly redis: Redis | null) {}

  private getQueue(name: string): Queue | null {
    if (!this.redis) return null;
    if (!this.queues.has(name)) {
      const queue = new Queue(name, {
        connection: this.redis as unknown as ConnectionOptions,
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: 500,
          removeOnFail: 1000,
        },
      });
      this.queues.set(name, queue);
    }
    return this.queues.get(name)!;
  }

  async enqueue(name: string, jobName: string, payload: Record<string, unknown>, delayMs = 0): Promise<void> {
    const queue = this.getQueue(name);
    if (!queue) return;
    try {
      await queue.add(jobName, payload, delayMs > 0 ? { delay: delayMs } : undefined);
    } catch {
      // Non-fatal in single-node/dev when Redis queue unavailable
    }
  }

  async close(): Promise<void> {
    await Promise.all([...this.queues.values()].map((q) => q.close().catch(() => {})));
    this.queues.clear();
  }
}
