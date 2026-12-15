import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { GenericContainer, type StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { loadEnv, resetEnvCache } from '../config/env.js';

const RUN_CONTAINER_TESTS = process.env.RUN_POSTGIS_TESTS === 'true';

describe.skipIf(!RUN_CONTAINER_TESTS)('PostGIS Integration Tests (Testcontainers)', () => {
  let container: StartedTestContainer;
  let prisma: PrismaClient;

  beforeAll(async () => {
    container = await new GenericContainer('postgis/postgis:16-3.4')
      .withEnvironment({
        POSTGRES_USER: 'perimeter',
        POSTGRES_PASSWORD: 'testpassword',
        POSTGRES_DB: 'perimeter_test',
      })
      .withExposedPorts(5432)
      .start();

    const dbUrl = `postgresql://perimeter:testpassword@${container.getHost()}:${container.getMappedPort(5432)}/perimeter_test?schema=public`;
    prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });

    const initSql = readFileSync(
      resolve(process.cwd(), 'prisma/migrations/0001_init/migration.sql'),
      'utf8',
    );
    const spatialSql = readFileSync(
      resolve(process.cwd(), 'prisma/migrations/0002_postgis_indexes_and_partitions/migration.sql'),
      'utf8',
    );

    await prisma.$executeRawUnsafe(initSql);
    await prisma.$executeRawUnsafe(spatialSql);
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    await container?.stop();
  });

  it('registers user, ingests loop GPS points, creates territory in PostGIS, and returns it in /v1/map/territories', async () => {
    resetEnvCache();
    const env = loadEnv({ NODE_ENV: 'test' });
    const app = await buildApp({ env, prisma, disableRateLimit: true });

    const regRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: 'postgis@perimeter.game',
        username: 'postgis_runner',
        displayName: 'PostGIS Runner',
        password: 'StrongPassword123!',
      },
    });
    expect(regRes.statusCode).toBe(201);
    const token = regRes.json().data.accessToken as string;

    const startRes = await app.inject({
      method: 'POST',
      url: '/v1/activities',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        clientActivityId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        type: 'run',
      },
    });
    expect(startRes.statusCode).toBe(201);
    const activityId = startRes.json().data.id as string;

    const baseTime = Date.parse('2026-12-15T06:00:00Z');
    const loopPts = [
      [77.59, 12.97],
      [77.594, 12.97],
      [77.594, 12.974],
      [77.59, 12.974],
      [77.59005, 12.97005],
    ].map(([lng, lat], seq) => ({
      seq,
      recordedAt: new Date(baseTime + seq * 120_000).toISOString(),
      lat,
      lng,
      accuracyM: 6,
    }));

    const finishRes = await app.inject({
      method: 'POST',
      url: `/v1/activities/${activityId}/finish`,
      headers: { authorization: `Bearer ${token}` },
      payload: { points: loopPts },
    });
    expect(finishRes.statusCode).toBe(200);
    expect(finishRes.json().data.territoryDeltaM2).toBeGreaterThan(5000);

    const mapRes = await app.inject({
      method: 'GET',
      url: '/v1/map/territories?bbox=77.58,12.96,77.60,12.98&zoom=14',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(mapRes.statusCode).toBe(200);
    expect(mapRes.json().data.features).toHaveLength(1);

    await app.close();
  });
});
