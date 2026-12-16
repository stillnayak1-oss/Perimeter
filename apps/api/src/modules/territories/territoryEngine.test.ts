import { describe, expect, it, vi } from 'vitest';
import { getSimplifyToleranceForZoom } from '../../config/territory.config.js';
import {
  clampLatitude,
  evaluateClosedLoop,
  normalizeLongitude,
  TerritoryEngineService,
} from './territoryEngine.service.js';

function pt(seq: number, lat: number, lng: number) {
  return {
    seq,
    recordedAt: new Date(Date.parse('2026-12-15T06:00:00Z') + seq * 10_000).toISOString(),
    lat,
    lng,
    accuracyM: 8,
  };
}

describe('TerritoryEngineService (table-driven geometry & rules)', () => {
  it.each([
    {
      name: 'endpoint closure within 50m closes the ring',
      points: [
        pt(0, 12.97, 77.59),
        pt(1, 12.973, 77.59),
        pt(2, 12.973, 77.593),
        pt(3, 12.97015, 77.59015), // ~23m from start
      ],
      expectedClosed: true,
      expectedReason: 'endpoint_closure',
    },
    {
      name: 'open route >50m apart does not close without self-intersection',
      points: [
        pt(0, 12.97, 77.59),
        pt(1, 12.973, 77.59),
        pt(2, 12.973, 77.593),
        pt(3, 12.972, 77.595),
      ],
      expectedClosed: false,
      expectedReason: 'open_route',
    },
    {
      name: 'self-intersecting figure-eight route detects ring closure',
      points: [
        pt(0, 12.97, 77.59),
        pt(1, 12.974, 77.594),
        pt(2, 12.974, 77.59),
        pt(3, 12.97, 77.594),
        pt(4, 12.968, 77.595),
      ],
      expectedClosed: true,
      expectedReason: 'self_intersection',
    },
    {
      name: 'fewer than 3 points cannot form a polygon',
      points: [pt(0, 12.97, 77.59), pt(1, 12.97, 77.59)],
      expectedClosed: false,
      expectedReason: 'open_route',
    },
  ])('$name', ({ points, expectedClosed, expectedReason }) => {
    const res = evaluateClosedLoop(points, 50);
    expect(res.isClosed).toBe(expectedClosed);
    expect(res.reason).toBe(expectedReason);
  });

  it('handles antimeridian-wrapping longitudes and polar latitudes safely', () => {
    expect(normalizeLongitude(181.5)).toBeCloseTo(-178.5, 5);
    expect(normalizeLongitude(-182.0)).toBeCloseTo(178.0, 5);
    expect(clampLatitude(95)).toBeCloseTo(85.0511, 4);
    expect(clampLatitude(-95)).toBeCloseTo(-85.0511, 4);
  });

  it('selects zoom-appropriate simplification tolerances', () => {
    expect(getSimplifyToleranceForZoom(5)).toBeGreaterThan(getSimplifyToleranceForZoom(12));
    expect(getSimplifyToleranceForZoom(12)).toBeGreaterThan(getSimplifyToleranceForZoom(16));
  });

  it('skips DB transaction when distance is below MIN_ROUTE_DISTANCE_M or tiny polygon', async () => {
    const mockTxQuery = vi.fn().mockResolvedValue([{ geojson: '{}', area_m2: 200 }]); // < 500 m2
    const mockPrisma: any = {
      $transaction: vi.fn(async (cb: any) => cb({ $queryRawUnsafe: mockTxQuery })),
    };

    const engine = new TerritoryEngineService(mockPrisma);

    const tooShort = await engine.processFinishedActivity({
      userId: 'u1',
      activityId: 'a1',
      points: [pt(0, 12.97, 77.59), pt(1, 12.9701, 77.59), pt(2, 12.97, 77.59)],
      distanceM: 30,
    });
    expect(tooShort.territoryId).toBeNull();
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();

    const tinyPolygon = await engine.processFinishedActivity({
      userId: 'u1',
      activityId: 'a2',
      points: [pt(0, 12.97, 77.59), pt(1, 12.971, 77.59), pt(2, 12.97, 77.59)],
      distanceM: 500,
    });
    expect(tinyPolygon.territoryId).toBeNull();
  });

  it('creates a buffered corridor territory for straight-line and zig-zag open routes', async () => {
    const queryCalls: string[] = [];
    const mockTx: any = {
      $queryRawUnsafe: vi.fn(async (sql: string) => {
        queryCalls.push(sql);
        if (sql.includes('ST_Buffer')) {
          return [{ geojson: '{"type":"MultiPolygon","coordinates":[]}', area_m2: 6400 }];
        }
        if (sql.includes('FOR UPDATE')) {
          return [];
        }
        if (sql.includes('INSERT INTO territories')) {
          return [{ id: 'terr-zigzag-1' }];
        }
        return [];
      }),
      $executeRawUnsafe: vi.fn(async () => 1),
    };

    const mockPrisma: any = {
      $transaction: vi.fn(async (cb: any) => cb(mockTx)),
    };

    const engine = new TerritoryEngineService(mockPrisma);
    // Zig-zag open path in Neemrana, Rajasthan (no closed polygon)
    const outcome = await engine.processFinishedActivity({
      userId: 'u1',
      activityId: 'act-zigzag',
      points: [
        pt(0, 27.988, 76.382),
        pt(1, 27.989, 76.383),
        pt(2, 27.9885, 76.384),
        pt(3, 27.9895, 76.385),
      ],
      distanceM: 420,
    });

    expect(queryCalls.some((q) => q.includes('ST_Buffer'))).toBe(true);
    expect(outcome.territoryId).toBe('terr-zigzag-1');
    expect(outcome.eventType).toBe('created');
    expect(outcome.areaDeltaM2).toBe(6400);
  });

  it('merges overlapping own territories inside locked transaction and records expanded event', async () => {
    const execCalls: string[] = [];
    const mockTx: any = {
      $queryRawUnsafe: vi
        .fn()
        .mockResolvedValueOnce([{ geojson: '{"type":"MultiPolygon","coordinates":[]}', area_m2: 12000 }])
        .mockResolvedValueOnce([
          { id: 't1', area_m2: 50000, geom_geojson: '{"type":"MultiPolygon","coordinates":[]}' },
        ])
        .mockResolvedValueOnce([
          { merged_geojson: '{"type":"MultiPolygon","coordinates":[]}', area_after_m2: 61500 },
        ]),
      $executeRawUnsafe: vi.fn(async (sql: string) => {
        execCalls.push(sql);
        return 1;
      }),
    };

    const mockPrisma: any = {
      $transaction: vi.fn(async (cb: any) => cb(mockTx)),
    };
    const mockRedis: any = {
      keys: vi.fn().mockResolvedValue(['map:territories:14:77']),
      del: vi.fn().mockResolvedValue(1),
    };

    const engine = new TerritoryEngineService(mockPrisma, mockRedis);
    const outcome = await engine.processFinishedActivity({
      userId: 'u1',
      activityId: 'a1',
      points: [
        pt(0, 12.97, 77.59),
        pt(1, 12.973, 77.59),
        pt(2, 12.973, 77.593),
        pt(3, 12.97, 77.59),
      ],
      distanceM: 1200,
    });

    expect(outcome.territoryId).toBe('t1');
    expect(outcome.eventType).toBe('expanded');
    expect(outcome.areaDeltaM2).toBe(11500);
    expect(execCalls.some((s) => s.includes('territory_events'))).toBe(true);
    expect(mockRedis.del).toHaveBeenCalledWith('map:territories:14:77');
  });
});
