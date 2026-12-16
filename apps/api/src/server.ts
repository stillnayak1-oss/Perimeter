import { buildAppWithRuntime } from './app.js';
import { loadEnv } from './config/env.js';
import { loadDotenvFiles } from './config/loadDotenv.js';
import { ensureActivityPointPartitions, runDatabaseMaintenance } from './lib/maintenance.js';
import { disconnectPrisma } from './lib/prisma.js';
import { disconnectRedis } from './lib/redis.js';
import { captureException, shutdownTelemetry } from './lib/telemetry.js';
import { startWorkers } from './workers/worker.js';

async function main() {
  loadDotenvFiles();
  const env = loadEnv();
  const {
    app,
    realtime,
    queues,
    captureService,
    leaderboardService,
    achievementsService,
    notificationsService,
    prisma,
    redis,
  } = await buildAppWithRuntime({ env });

  await ensureActivityPointPartitions(prisma).catch((err) => {
    app.log.warn({ err }, 'Partition pre-creation check skipped');
  });

  // Attach Socket.IO /realtime (with Redis adapter when Redis is configured)
  const pubClient = redis ? redis.duplicate() : undefined;
  const subClient = redis ? redis.duplicate() : undefined;
  realtime.attach(app.server, pubClient, subClient);

  const workers = redis
    ? startWorkers({
        env,
        redis,
        prisma,
        captureService,
        leaderboardService,
        achievementsService,
        notificationsService,
      })
    : [];

  // Fallback periodic maintenance timer when running without Redis workers
  const maintenanceTimer = !redis
    ? setInterval(() => {
        void runDatabaseMaintenance(prisma, env.GPS_RETENTION_DAYS).catch((err) => {
          app.log.warn({ err }, 'Periodic DB maintenance error');
        });
      }, 6 * 3600_000)
    : null;

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Graceful shutdown initiated');
    try {
      if (maintenanceTimer) clearInterval(maintenanceTimer);
      await Promise.all(workers.map((w) => w.close().catch(() => {})));
      await queues.close();
      await realtime.close();
      await pubClient?.quit().catch(() => {});
      await subClient?.quit().catch(() => {});
      await app.close();
      await disconnectRedis();
      await disconnectPrisma();
      await shutdownTelemetry();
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
