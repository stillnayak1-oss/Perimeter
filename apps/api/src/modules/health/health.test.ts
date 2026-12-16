import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../app.js';
import { loadEnv, resetEnvCache } from '../../config/env.js';

describe('Health & Config endpoints', () => {
  it('returns /health ok and /v1/config with territory constants', async () => {
    resetEnvCache();
    const env = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      REDIS_URL: 'redis://localhost:6379',
      JWT_ACCESS_SECRET: 'test_access_secret_at_least_32_characters_long',
      JWT_REFRESH_SECRET: 'test_refresh_secret_at_least_32_characters_long',
    });

    const mockPrisma = {
      $queryRawUnsafe: vi.fn().mockResolvedValue([{ ext: 'postgis' }]),
    } as never;
    const mockRedis = {
      ping: vi.fn().mockResolvedValue('PONG'),
    } as never;

    const app = await buildApp({ env, prisma: mockPrisma, redis: mockRedis, disableRateLimit: true });

    const healthRes = await app.inject({ method: 'GET', url: '/health' });
    expect(healthRes.statusCode).toBe(200);
    expect(healthRes.json().status).toBe('ok');

    const readyRes = await app.inject({ method: 'GET', url: '/ready' });
    expect(readyRes.statusCode).toBe(200);
    expect(readyRes.json()).toMatchObject({
      status: 'ready',
      checks: { database: 'up', postgis: 'up', redis: 'up' },
    });

    const configRes = await app.inject({ method: 'GET', url: '/v1/config' });
    expect(configRes.statusCode).toBe(200);
    expect(configRes.json().data.territoryRules.loopCloseToleranceM).toBe(50);
    expect(configRes.json().data.territoryRules.minTerritoryAreaM2).toBe(500);
    expect(configRes.json().data.territoryRules.minRouteDistanceM).toBe(50);

    await app.close();
  });

  it('returns 503 on /ready when dependencies fail', async () => {
    resetEnvCache();
    const env = loadEnv({ NODE_ENV: 'test' });
    const mockPrisma = {
      $queryRawUnsafe: vi.fn().mockRejectedValue(new Error('DB down')),
    } as never;
    const mockRedis = {
      ping: vi.fn().mockRejectedValue(new Error('Redis down')),
    } as never;

    const app = await buildApp({ env, prisma: mockPrisma, redis: mockRedis, disableRateLimit: true });
    const readyRes = await app.inject({ method: 'GET', url: '/ready' });
    expect(readyRes.statusCode).toBe(503);
    expect(readyRes.json().status).toBe('degraded');
    await app.close();
  });

  it('fails fast when required env secrets are missing in production', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        DATABASE_URL: '',
        REDIS_URL: 'redis://localhost:6379',
        JWT_ACCESS_SECRET: 'short',
        JWT_REFRESH_SECRET: 'short',
      }),
    ).toThrow(/Invalid environment configuration/);
  });
});
