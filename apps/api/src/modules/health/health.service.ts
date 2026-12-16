import type { AppConfigResponse } from '@perimeter/shared';
import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import type { AppEnv } from '../../config/env.js';
import { territoryConfig } from '../../config/territory.config.js';

export interface ReadinessDeps {
  prisma: Pick<PrismaClient, '$queryRawUnsafe'>;
  redis: Pick<Redis, 'ping'> | null;
}

export class HealthService {
  constructor(
    private readonly env: AppEnv,
    private readonly deps: ReadinessDeps,
  ) {}

  getHealth() {
    return {
      status: 'ok' as const,
      service: this.env.OTEL_SERVICE_NAME,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  async getReadiness() {
    let dbOk = false;
    let redisOk = this.deps.redis === null;
    let postgisOk = false;

    try {
      const rows = await this.deps.prisma.$queryRawUnsafe<Array<{ ext: string }>>(
        `SELECT extname AS ext FROM pg_extension WHERE extname = 'postgis'`,
      );
      dbOk = true;
      postgisOk = rows.length > 0;
    } catch {
      dbOk = false;
    }

    if (this.deps.redis) {
      try {
        const pong = await this.deps.redis.ping();
        redisOk = pong === 'PONG';
      } catch {
        redisOk = false;
      }
    }

    const ready = dbOk && postgisOk && redisOk;
    return {
      status: ready ? ('ready' as const) : ('degraded' as const),
      checks: {
        database: dbOk ? 'up' : 'down',
        postgis: postgisOk ? 'up' : 'down',
        redis: this.deps.redis === null ? 'disabled' : redisOk ? 'up' : 'down',
      },
      timestamp: new Date().toISOString(),
    };
  }

  getClientConfig(): AppConfigResponse {
    return {
      version: '0.1.0',
      features: {
        googleOAuth: Boolean(
          this.env.GOOGLE_CLIENT_ID ||
            (this.env.NEON_AUTH_BASE_URL && this.env.NEON_AUTH_JWKS_URL),
        ),
        appleOAuth: Boolean(this.env.APPLE_CLIENT_ID),
        neonAuth: Boolean(this.env.NEON_AUTH_BASE_URL && this.env.NEON_AUTH_JWKS_URL),
        friendlyFire: territoryConfig.FRIENDLY_FIRE_ENABLED,
        pushNotifications: Boolean(this.env.FCM_PROJECT_ID || this.env.APNS_KEY_ID),
      },
      oauth: {
        googleClientId: this.env.GOOGLE_CLIENT_ID || null,
        appleClientId: this.env.APPLE_CLIENT_ID || null,
        neonAuthUrl: this.env.NEON_AUTH_BASE_URL || null,
      },
      territoryRules: {
        loopCloseToleranceM: territoryConfig.LOOP_CLOSE_TOLERANCE_M,
        minTerritoryAreaM2: territoryConfig.MIN_TERRITORY_AREA_M2,
        minRouteDistanceM: territoryConfig.MIN_ROUTE_DISTANCE_M,
        captureTargetAreaM2: territoryConfig.CAPTURE_TARGET_AREA_M2,
        captureNearlyCompletePct: territoryConfig.CAPTURE_NEARLY_COMPLETE_PCT,
        captureProtectionHours: territoryConfig.CAPTURE_PROTECTION_HOURS,
        startEndTrimM: this.env.START_END_TRIM_M,
      },
      xpConfig: {
        perLevelBase: territoryConfig.XP_PER_LEVEL_BASE,
        finishActivityBase: territoryConfig.XP_FINISH_ACTIVITY_BASE,
        territoryExpandPerKm2: territoryConfig.XP_TERRITORY_EXPAND_PER_KM2,
        captureSuccess: territoryConfig.XP_CAPTURE_SUCCESS,
        captureDefend: territoryConfig.XP_CAPTURE_DEFEND,
      },
    };
  }
}
