import { buildAppWithRuntime } from './app.js';
import { loadEnv } from './config/env.js';
import { disconnectPrisma } from './lib/prisma.js';
import { disconnectRedis } from './lib/redis.js';
import { captureException } from './lib/telemetry.js';
import { startWorkers } from './workers/worker.js';

async function main() {
  const env = loadEnv();
  const { app, realtime, queues, captureService, prisma, redis } = await buildAppWithRuntime({
    env,
  });

  // Attach Socket.IO /realtime with Redis pub/sub adapter
  const pubClient = redis.duplicate();
  const subClient = redis.duplicate();
  realtime.attach(app.server, pubClient, subClient);

  const workers = startWorkers({ env, redis, prisma, captureService });

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Graceful shutdown initiated');
    try {
      await Promise.all(workers.map((w) => w.close().catch(() => {})));
      await queues.close();
      await realtime.close();
      await pubClient.quit().catch(() => {});
      await subClient.quit().catch(() => {});
      await app.close();
      await disconnectRedis();
      await disconnectPrisma();
      process.exit(0);
    } catch (err) {
      app.log.error({ err }, 'Error during shutdown');
      captureException(err);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ port: env.PORT, host: env.HOST });
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
