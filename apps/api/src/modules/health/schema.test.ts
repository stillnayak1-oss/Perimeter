import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('Database migrations and schema verification', () => {
  it('enables postgis, pgcrypto, pg_trgm, citext and defines GIST + partial + trigram indexes', () => {
    const initSql = readFileSync(
      resolve(process.cwd(), 'prisma/migrations/0001_init/migration.sql'),
      'utf8',
    );
    const spatialSql = readFileSync(
      resolve(process.cwd(), 'prisma/migrations/0002_postgis_indexes_and_partitions/migration.sql'),
      'utf8',
    );

    expect(initSql).toContain('CREATE EXTENSION IF NOT EXISTS postgis');
    expect(initSql).toContain('CREATE EXTENSION IF NOT EXISTS pgcrypto');
    expect(initSql).toContain('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    expect(initSql).toContain('CREATE EXTENSION IF NOT EXISTS citext');

    expect(spatialSql).toContain('PARTITION BY RANGE ("recorded_at")');
    expect(spatialSql).toContain('USING GIST ("geom")');
    expect(spatialSql).toContain('USING GIST ("centroid")');
    expect(spatialSql).toContain('USING GIST ("route")');
    expect(spatialSql).toContain('USING GIST ("location")');
    expect(spatialSql).toContain("WHERE \"status\" IN ('under_attack', 'protected')");
    expect(spatialSql).toContain('gin_trgm_ops');
    expect(spatialSql).toContain('ST_IsValid("geom")');
  });
});
