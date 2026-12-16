import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { PrismaClient } from '@prisma/client';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import type { Redis } from 'ioredis';
import { getEnv, type AppEnv } from './config/env.js';
import { registerErrorHandler } from './lib/errors.js';
import { createPinoOptions } from './lib/logger.js';
import { createMailer, type Mailer } from './lib/mailer.js';
import { getPrisma } from './lib/prisma.js';
import { CompositePushProvider, type PushProvider } from './lib/push.js';
import { JobScheduler } from './lib/queues.js';
import { getRedis } from './lib/redis.js';
import { initTelemetry } from './lib/telemetry.js';
import { AchievementsService } from './modules/achievements/achievements.service.js';
import { registerActivitiesRoutes } from './modules/activities/activities.controller.js';
import { ActivitiesService } from './modules/activities/activities.service.js';
import { HomeService, registerHomeRoutes } from './modules/activities/home.controller.js';
import { registerAuthRoutes } from './modules/auth/auth.controller.js';
import { createAuthHooks } from './modules/auth/auth.middleware.js';
import { AuthService } from './modules/auth/auth.service.js';
import { registerCaptureRoutes } from './modules/capture/capture.controller.js';
import { CaptureService } from './modules/capture/capture.service.js';
import { registerHealthRoutes } from './modules/health/health.controller.js';
import { HealthService } from './modules/health/health.service.js';
import { LeaderboardService } from './modules/leaderboard/leaderboard.service.js';
import { registerMapRoutes } from './modules/map/map.controller.js';
import { MapService } from './modules/map/map.service.js';
import { MediaService } from './modules/media/media.service.js';
import { AuditService } from './modules/privacy/audit.service.js';
import { PrivacyPolicyService } from './modules/privacy/privacy.service.js';
import { RealtimeService } from './modules/realtime/realtime.service.js';
import {
  NotificationsService,
  registerSocialAndSafetyRoutes,
} from './modules/social/social.controller.js';
import { registerTerritoriesRoutes } from './modules/territories/territories.controller.js';
import { TerritoriesService } from './modules/territories/territories.service.js';
import { TerritoryEngineService } from './modules/territories/territoryEngine.service.js';
import { AntiCheatService } from './modules/tracking/antiCheat.service.js';
import { registerUsersRoutes } from './modules/users/users.controller.js';
import { UsersService } from './modules/users/users.service.js';

export interface BuildAppOptions {
  env?: AppEnv;
  prisma?: PrismaClient;
  redis?: Redis | null;
  mailer?: Mailer;
  pushProvider?: PushProvider;
  disableRateLimit?: boolean;
}

export interface AppRuntime {
  app: FastifyInstance;
  realtime: RealtimeService;
  queues: JobScheduler;
  captureService: CaptureService;
  leaderboardService: LeaderboardService;
  achievementsService: AchievementsService;
  notificationsService: NotificationsService;
  prisma: PrismaClient;
  redis: Redis | null;
}

export async function buildAppWithRuntime(options: BuildAppOptions = {}): Promise<AppRuntime> {
  const env = options.env ?? getEnv();
  initTelemetry(env);

  const app = Fastify({
    logger: createPinoOptions(env.LOG_LEVEL),
    trustProxy: env.TRUST_PROXY,
    bodyLimit: 2 * 1024 * 1024,
    requestIdHeader: 'x-request-id',
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);

  await app.register(helmet, {
    contentSecurityPolicy: env.NODE_ENV === 'production',
  });

  const allowedOrigins = env.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
        cb(null, true);
        return;
      }
      cb(new Error('Origin not allowed by CORS'), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'Perimeter Territory Game API',
        description:
          'REST & Realtime API for the GPS-based multiplayer territory game (PostGIS + Fastify).',
        version: '0.1.0',
      },
      servers: [{ url: '/v1', description: 'API v1' }],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
    },
    transform: jsonSchemaTransform,
  });

  await app.register(swaggerUi, {
    routePrefix: '/docs',
  });

  const prisma = options.prisma ?? getPrisma(env.DATABASE_URL);
  const redis =
    options.redis !== undefined
      ? options.redis
      : env.REDIS_URL
        ? getRedis(env.REDIS_URL)
        : null;
  const mailer = options.mailer ?? createMailer(env, app.log);
  const pushProvider = options.pushProvider ?? new CompositePushProvider(env, app.log);

  if (!options.disableRateLimit) {
    await app.register(rateLimit, {
      global: true,
      max: 120,
      timeWindow: '1 minute',
      ...(env.NODE_ENV !== 'test' && redis ? { redis } : {}),
    });
  }

  const queues = new JobScheduler(env.NODE_ENV === 'test' ? null : redis);
  const auditService = new AuditService(prisma);
  const privacyService = new PrivacyPolicyService(env.START_END_TRIM_M);
  const mediaService = new MediaService(env);
  const healthService = new HealthService(env, { prisma, redis });
  const authService = new AuthService(env, prisma, auditService, mailer);
  const authHooks = createAuthHooks(authService);
  const usersService = new UsersService(prisma, privacyService, mediaService, auditService);
  const realtime = new RealtimeService(authService, privacyService, allowedOrigins);
  const territoryEngine = new TerritoryEngineService(
    prisma,
    env.NODE_ENV === 'test' || !redis ? undefined : redis,
  );
  const captureService = new CaptureService(prisma, territoryEngine, realtime, queues);
  const antiCheat = new AntiCheatService();
  const achievementsService = new AchievementsService(prisma);
  const leaderboardService = new LeaderboardService(
    prisma,
    env.NODE_ENV === 'test' || !redis ? undefined : redis,
  );
  const notificationsService = new NotificationsService(prisma, pushProvider, realtime);
  const activitiesService = new ActivitiesService(
    prisma,
    antiCheat,
    territoryEngine,
    captureService,
    achievementsService,
    privacyService,
    usersService,
    queues,
    realtime,
  );
  const homeService = new HomeService(prisma, activitiesService, leaderboardService);
  const territoriesService = new TerritoriesService(prisma, privacyService, usersService);
  const mapService = new MapService(
    prisma,
    privacyService,
    env.NODE_ENV === 'test' || !redis ? undefined : redis,
  );

  // Route registrations
  registerHealthRoutes(app, healthService);
  registerAuthRoutes(app, authService);
  registerUsersRoutes(app, usersService, authHooks);
  registerHomeRoutes(app, homeService, authHooks);
  registerActivitiesRoutes(app, activitiesService, authHooks);
  registerTerritoriesRoutes(app, territoriesService, authHooks);
  registerMapRoutes(app, mapService, authHooks);
  registerCaptureRoutes(app, captureService, authHooks);
  registerSocialAndSafetyRoutes(
    app,
    {
      prisma,
      leaderboardService,
      achievementsService,
      notificationsService,
      auditService,
      realtime,
    },
    authHooks,
  );

  return {
    app,
    realtime,
    queues,
    captureService,
    leaderboardService,
    achievementsService,
    notificationsService,
    prisma,
    redis,
  };
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const { app } = await buildAppWithRuntime(options);
  return app;
}
