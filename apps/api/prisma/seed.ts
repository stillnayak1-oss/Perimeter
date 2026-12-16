import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { loadDotenvFiles } from '../src/config/loadDotenv.js';

loadDotenvFiles();
const prisma = new PrismaClient();

function rectRing(
  centerLng: number,
  centerLat: number,
  halfLng: number,
  halfLat: number,
): Array<[number, number]> {
  return [
    [centerLng - halfLng, centerLat - halfLat],
    [centerLng + halfLng, centerLat - halfLat],
    [centerLng + halfLng, centerLat + halfLat],
    [centerLng - halfLng, centerLat + halfLat],
    [centerLng - halfLng, centerLat - halfLat],
  ];
}

function organicRing(
  centerLng: number,
  centerLat: number,
  radiusLng: number,
  radiusLat: number,
  seed: number,
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const count = 8;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const jitter = 0.78 + 0.3 * Math.abs(Math.sin((i + 1) * seed * 1.7));
    pts.push([
      Number((centerLng + Math.cos(angle) * radiusLng * jitter).toFixed(5)),
      Number((centerLat + Math.sin(angle) * radiusLat * jitter).toFixed(5)),
    ]);
  }
  pts.push(pts[0]!);
  return pts;
}

function toMultiPolygonWkt(ring: Array<[number, number]>): string {
  const coords = ring.map(([lng, lat]) => `${lng} ${lat}`).join(', ');
  return `SRID=4326;MULTIPOLYGON(((${coords})))`;
}

function toLineStringWkt(coords: Array<[number, number]>): string {
  const body = coords.map(([lng, lat]) => `${lng} ${lat}`).join(', ');
  return `SRID=4326;LINESTRING(${body})`;
}

export async function runSeed(client: PrismaClient = prisma): Promise<void> {
  const demoPasswordHash = await argon2.hash('PerimeterDemo!2026', {
    type: argon2.argon2id,
  });

  // 1. Primary protagonist @atul_runner
  const atul = await client.user.upsert({
    where: { username: 'atul_runner' },
    update: {
      displayName: 'Atul Sharma',
      level: 14,
      xp: 6840,
      streakDays: 11,
      lastActiveAt: new Date(),
    },
    create: {
      email: 'atul@perimeter.game',
      username: 'atul_runner',
      displayName: 'Atul Sharma',
      passwordHash: demoPasswordHash,
      level: 14,
      xp: 6840,
      streakDays: 11,
      lastActiveAt: new Date(),
    },
  });

  await client.userSettings.upsert({
    where: { userId: atul.id },
    update: {},
    create: {
      userId: atul.id,
      units: 'metric',
      mapStyle: 'tactical_dark',
      theme: 'dark',
      profileVisibility: 'public',
      territoryVisibility: 'public',
      activityVisibility: 'public',
      liveLocationMode: 'during_activity',
    },
  });

  // 2. 6 opponents + 6 additional nearby players in Neemrana, Rajasthan
  const opponentSpecs = [
    { username: 'kiran_stride', displayName: 'Kiran Rao', level: 15, xp: 7200, streak: 9 },
    { username: 'maya_trail', displayName: 'Maya Nair', level: 12, xp: 5400, streak: 6 },
    { username: 'rohan_apex', displayName: 'Rohan Mehta', level: 16, xp: 7950, streak: 14 },
    { username: 'diya_pace', displayName: 'Diya Kapoor', level: 11, xp: 4600, streak: 4 },
    { username: 'vikram_loop', displayName: 'Vikram Iyer', level: 13, xp: 6100, streak: 8 },
    { username: 'sara_sprint', displayName: 'Sara Menon', level: 10, xp: 3900, streak: 3 },
  ];

  const nearbyExtraSpecs = [
    { username: 'arjun_miles', displayName: 'Arjun Verma', level: 9, xp: 3200, streak: 5 },
    { username: 'neha_dash', displayName: 'Neha Joshi', level: 8, xp: 2800, streak: 2 },
    { username: 'kabir_endure', displayName: 'Kabir Sen', level: 12, xp: 5100, streak: 7 },
    { username: 'tara_north', displayName: 'Tara Das', level: 7, xp: 2100, streak: 1 },
    { username: 'dev_tempo', displayName: 'Dev Kulkarni', level: 11, xp: 4500, streak: 6 },
    { username: 'ananya_grid', displayName: 'Ananya Roy', level: 10, xp: 3750, streak: 4 },
  ];

  const usersByKey = new Map<string, { id: string; username: string }>();
  usersByKey.set('atul_runner', { id: atul.id, username: atul.username });

  for (const spec of [...opponentSpecs, ...nearbyExtraSpecs]) {
    const u = await client.user.upsert({
      where: { username: spec.username },
      update: { lastActiveAt: new Date() },
      create: {
        email: `${spec.username}@perimeter.game`,
        username: spec.username,
        displayName: spec.displayName,
        passwordHash: demoPasswordHash,
        level: spec.level,
        xp: spec.xp,
        streakDays: spec.streak,
        lastActiveAt: new Date(),
      },
    });
    await client.userSettings.upsert({
      where: { userId: u.id },
      update: {},
      create: {
        userId: u.id,
        liveLocationMode: 'during_activity',
        profileVisibility: 'public',
        territoryVisibility: 'public',
        activityVisibility: 'public',
      },
    });
    usersByKey.set(spec.username, { id: u.id, username: u.username });
  }

  // 3. Seeded Territories in Neemrana, Rajasthan (~[76.382, 27.988]):
  // Includes closed polygons, buffered straight-line corridor, zig-zag corridor, captured, protected, under_attack & decaying zones.
  const territorySpecs: Array<
    | {
        key: string;
        owner: string;
        name: string;
        status: 'active' | 'protected' | 'under_attack' | 'decaying';
        kind: 'polygon';
        ring: Array<[number, number]>;
        protectedHours?: number;
      }
    | {
        key: string;
        owner: string;
        name: string;
        status: 'active' | 'protected' | 'under_attack' | 'decaying';
        kind: 'corridor';
        line: Array<[number, number]>;
        bufferRadiusM: number;
        protectedHours?: number;
      }
  > = [
    {
      key: 'atul-fort',
      owner: 'atul_runner',
      name: 'Neemrana Fort Core',
      status: 'active',
      kind: 'polygon',
      ring: organicRing(76.382, 27.991, 0.008, 0.006, 1.3),
    },
    {
      key: 'atul-riico',
      owner: 'atul_runner',
      name: 'RIICO Tech Sector',
      status: 'under_attack',
      kind: 'polygon',
      ring: organicRing(76.398, 27.996, 0.007, 0.0055, 2.7),
    },
    {
      key: 'atul-bawri-capture',
      owner: 'atul_runner',
      name: 'Bawri Stepwell (Captured)',
      status: 'protected',
      kind: 'polygon',
      ring: organicRing(76.387, 27.983, 0.005, 0.0045, 3.4),
      protectedHours: 5,
    },
    {
      key: 'atul-nh48-line',
      owner: 'atul_runner',
      name: 'NH-48 Highway Corridor',
      status: 'active',
      kind: 'corridor',
      line: [
        [76.371, 27.977],
        [76.378, 27.981],
        [76.384, 27.985],
        [76.391, 27.989],
      ],
      bufferRadiusM: 45,
    },
    {
      key: 'opp-kiran',
      owner: 'kiran_stride',
      name: 'Hero Chowk Bastion',
      status: 'active',
      kind: 'polygon',
      ring: rectRing(76.392, 27.991, 0.0055, 0.0045),
    },
    {
      key: 'opp-maya',
      owner: 'maya_trail',
      name: 'Japanese Zone Grid',
      status: 'active',
      kind: 'polygon',
      ring: organicRing(76.409, 27.986, 0.007, 0.0055, 5.2),
    },
    {
      key: 'opp-rohan',
      owner: 'rohan_apex',
      name: 'Mandhan Road Ridge',
      status: 'active',
      kind: 'polygon',
      ring: organicRing(76.369, 27.999, 0.008, 0.006, 6.1),
    },
    {
      key: 'opp-diya-zigzag',
      owner: 'diya_pace',
      name: 'Neemrana Zig-Zag Trail',
      status: 'active',
      kind: 'corridor',
      line: [
        [76.394, 27.973],
        [76.401, 27.975],
        [76.395, 27.978],
        [76.403, 27.981],
        [76.397, 27.984],
      ],
      bufferRadiusM: 45,
    },
    {
      key: 'opp-vikram',
      owner: 'vikram_loop',
      name: 'Majra Gate',
      status: 'protected',
      kind: 'polygon',
      ring: rectRing(76.365, 27.984, 0.005, 0.0045),
      protectedHours: 12,
    },
    {
      key: 'opp-sara',
      owner: 'sara_sprint',
      name: 'Behror Border',
      status: 'decaying',
      kind: 'polygon',
      ring: organicRing(76.362, 27.972, 0.0055, 0.0045, 8.4),
    },
  ];

  const existingCount = await client.territory.count({ where: { ownerId: atul.id } });
  const territoryIds = new Map<string, string>();
  const territoryGeoms = new Map<string, { wkt: string; areaM2: number }>();

  if (existingCount === 0) {
    for (const spec of territorySpecs) {
      const owner = usersByKey.get(spec.owner)!;
      const protectedUntil = spec.protectedHours
        ? new Date(Date.now() + spec.protectedHours * 3600_000)
        : null;

      let inserted: Array<{ id: string; area_m2: number; wkt: string }>;
      if (spec.kind === 'polygon') {
        const wkt = toMultiPolygonWkt(spec.ring);
        inserted = await client.$queryRawUnsafe<Array<{ id: string; area_m2: number; wkt: string }>>(
          `WITH g AS (
             SELECT ST_Multi(ST_MakeValid(ST_GeomFromEWKT($3))) AS poly
           )
           INSERT INTO territories (owner_id, name, geom, area_m2, status, protected_until, last_expanded_at, centroid)
           SELECT $1::uuid, $2, poly, ROUND(ST_Area(poly::geography))::numeric, $4::"TerritoryStatus", $5, NOW(), ST_Centroid(poly)
           FROM g
           RETURNING id::text, area_m2::float8 AS area_m2, ST_AsEWKT(geom) AS wkt`,
          owner.id,
          spec.name,
          wkt,
          spec.status,
          protectedUntil,
        );
      } else {
        const lineWkt = toLineStringWkt(spec.line);
        inserted = await client.$queryRawUnsafe<Array<{ id: string; area_m2: number; wkt: string }>>(
          `WITH g AS (
             SELECT ST_Multi(
               ST_MakeValid(
                 ST_CollectionExtract(
                   ST_Buffer(ST_GeomFromEWKT($3)::geography, $4::float8)::geometry,
                   3
                 )
               )
             ) AS poly
           )
           INSERT INTO territories (owner_id, name, geom, area_m2, status, protected_until, last_expanded_at, centroid)
           SELECT $1::uuid, $2, poly, ROUND(ST_Area(poly::geography))::numeric, $5::"TerritoryStatus", $6, NOW(), ST_Centroid(poly)
           FROM g
           RETURNING id::text, area_m2::float8 AS area_m2, ST_AsEWKT(geom) AS wkt`,
          owner.id,
          spec.name,
          lineWkt,
          spec.bufferRadiusM,
          spec.status,
          protectedUntil,
        );
      }

      const row = inserted[0]!;
      territoryIds.set(spec.key, row.id);
      territoryGeoms.set(spec.key, { wkt: row.wkt, areaM2: Number(row.area_m2) });

      await client.$executeRawUnsafe(
        `INSERT INTO territory_events (territory_id, actor_id, type, area_delta_m2, geom_after)
         VALUES ($1::uuid, $2::uuid, $3::"TerritoryEventType", $4::numeric, ST_GeomFromEWKT($5))`,
        row.id,
        owner.id,
        spec.key === 'atul-bawri-capture' ? 'captured' : 'created',
        Number(row.area_m2),
        row.wkt,
      );
    }

    // Add an expansion history event on Neemrana Fort Core so Before/After history renders cleanly
    const fortId = territoryIds.get('atul-fort')!;
    const fortGeom = territoryGeoms.get('atul-fort')!;
    const fortBeforeWkt = toMultiPolygonWkt(organicRing(76.381, 27.9905, 0.006, 0.0045, 1.1));
    await client.$executeRawUnsafe(
      `INSERT INTO territory_events (territory_id, actor_id, type, area_delta_m2, geom_before, geom_after)
       VALUES ($1::uuid, $2::uuid, 'expanded'::"TerritoryEventType", 185000, ST_GeomFromEWKT($3), ST_GeomFromEWKT($4))`,
      fortId,
      atul.id,
      fortBeforeWkt,
      fortGeom.wkt,
    );

    // 4. Seed 14 finished activities for @atul_runner around Neemrana (closed loops, straight highway lines, and zig-zags)
    const sampleRoutes: Array<{
      type: 'run' | 'walk' | 'ride';
      coords: Array<[number, number]>;
      distM: number;
      durS: number;
    }> = [
      {
        type: 'run',
        coords: [
          [76.379, 27.989],
          [76.385, 27.989],
          [76.386, 27.994],
          [76.38, 27.994],
          [76.379, 27.989],
        ],
        distM: 2840,
        durS: 960,
      },
      {
        type: 'ride',
        coords: [
          [76.371, 27.977],
          [76.378, 27.981],
          [76.384, 27.985],
          [76.391, 27.989],
        ],
        distM: 2450,
        durS: 420,
      },
      {
        type: 'walk',
        coords: [
          [76.382, 27.985],
          [76.386, 27.987],
          [76.383, 27.99],
          [76.388, 27.992],
          [76.385, 27.995],
        ],
        distM: 1860,
        durS: 1290,
      },
    ];

    const baseTime = Date.now() - 14 * 24 * 3600_000;
    let firstActivityId = '';
    for (let i = 0; i < 14; i++) {
      const sample = sampleRoutes[i % sampleRoutes.length]!;
      const startedAt = new Date(baseTime + i * 24 * 3600_000);
      const endedAt = new Date(startedAt.getTime() + sample.durS * 1000);
      const clientActivityId = `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`;
      const routeWkt = toLineStringWkt(sample.coords);
      const distM = sample.distM + i * 110;
      const avgSpeedMps = Number((distM / sample.durS).toFixed(2));
      const avgPaceSecPerKm = Math.round(1000 / avgSpeedMps);

      const rows = await client.$queryRawUnsafe<Array<{ id: string }>>(
        `INSERT INTO activities (
          user_id, type, status, started_at, ended_at, distance_m, duration_s,
          avg_pace_s_per_km, avg_speed_mps, route, client_activity_id, visibility, is_synced, trust_score
        ) VALUES (
          $1::uuid, $2::"ActivityType", 'finished'::"ActivityStatus", $3, $4,
          $5, $6, $7, $8, ST_GeomFromEWKT($9), $10::uuid, 'public'::"VisibilityLevel", true, 0.98
        ) RETURNING id::text`,
        atul.id,
        sample.type,
        startedAt,
        endedAt,
        distM,
        sample.durS,
        avgPaceSecPerKm,
        avgSpeedMps,
        routeWkt,
        clientActivityId,
      );
      if (i === 0) firstActivityId = rows[0]!.id;
    }

    // 5. Captures: 7 historical captured + 1 available capture + 1 in_progress attack on Atul
    const oppKiranId = usersByKey.get('kiran_stride')!.id;
    const oppMayaId = usersByKey.get('maya_trail')!.id;
    const oppRohanId = usersByKey.get('rohan_apex')!.id;
    const oppDiyaId = usersByKey.get('diya_pace')!.id;
    const oppVikramId = usersByKey.get('vikram_loop')!.id;

    const bawriId = territoryIds.get('atul-bawri-capture')!;
    const riicoId = territoryIds.get('atul-riico')!;
    const kiranTerritoryId = territoryIds.get('opp-kiran')!;

    for (let c = 0; c < 7; c++) {
      await client.captureAttempt.create({
        data: {
          attackerId: atul.id,
          defenderId: oppKiranId,
          territoryId: bawriId,
          activityId: firstActivityId,
          state: 'captured',
          progressPct: 100,
          capturedAreaM2: 25000,
          targetAreaM2: 25000,
          resolvedAt: new Date(Date.now() - (c + 1) * 3600_000),
        },
      });
    }

    const liveActivity = await client.activity.create({
      data: {
        userId: atul.id,
        type: 'run',
        status: 'recording',
        clientActivityId: '00000000-0000-4000-8000-999999999999',
        distanceM: 1240,
        durationS: 410,
      },
    });
    await client.captureAttempt.create({
      data: {
        attackerId: atul.id,
        defenderId: oppKiranId,
        territoryId: kiranTerritoryId,
        activityId: liveActivity.id,
        state: 'available',
        progressPct: 0,
        capturedAreaM2: 0,
        targetAreaM2: 25000,
      },
    });

    const oppActivity = await client.activity.create({
      data: {
        userId: oppMayaId,
        type: 'run',
        status: 'recording',
        clientActivityId: '00000000-0000-4000-8000-888888888888',
        distanceM: 2150,
        durationS: 680,
      },
    });
    await client.captureAttempt.create({
      data: {
        attackerId: oppMayaId,
        defenderId: atul.id,
        territoryId: riicoId,
        activityId: oppActivity.id,
        state: 'in_progress',
        progressPct: 64,
        capturedAreaM2: 16000,
        targetAreaM2: 25000,
      },
    });

    // 6. Place 12 nearby players in recording status around Neemrana, Rajasthan
    let idx = 0;
    for (const spec of [...opponentSpecs, ...nearbyExtraSpecs]) {
      const player = usersByKey.get(spec.username)!;
      const act = await client.activity.create({
        data: {
          userId: player.id,
          type: idx % 3 === 0 ? 'ride' : idx % 2 === 0 ? 'walk' : 'run',
          status: 'recording',
          clientActivityId: `11111111-1111-4000-8000-${String(idx + 1).padStart(12, '0')}`,
          distanceM: 1400 + idx * 120,
          durationS: 480 + idx * 30,
        },
      });
      const lng = 76.366 + (idx % 4) * 0.012;
      const lat = 27.975 + Math.floor(idx / 4) * 0.01;
      await client.$executeRawUnsafe(
        `INSERT INTO activity_points (activity_id, seq, recorded_at, location, accuracy_m, speed_mps)
         VALUES ($1::uuid, 0, NOW(), ST_SetSRID(ST_MakePoint($2, $3), 4326), 8, 3.4)`,
        act.id,
        lng,
        lat,
      );
      idx++;
    }

    // 7. Friendships & notifications so social/notifications tabs are populated
    await client.friendship.createMany({
      data: [
        { requesterId: atul.id, addresseeId: oppKiranId, status: 'accepted' },
        { requesterId: oppRohanId, addresseeId: atul.id, status: 'accepted' },
        { requesterId: atul.id, addresseeId: oppVikramId, status: 'accepted' },
        { requesterId: oppDiyaId, addresseeId: atul.id, status: 'pending' },
      ],
      skipDuplicates: true,
    });

    await client.notification.createMany({
      data: [
        {
          userId: atul.id,
          type: 'territory_challenged',
          title: 'RIICO Tech Sector is under attack',
          body: '@maya_trail entered your Neemrana sector (64% progress).',
          data: { territoryId: riicoId },
        },
        {
          userId: atul.id,
          type: 'territory_captured',
          title: 'Bawri Stepwell captured',
          body: '6-hour anti-revenge shield is active on your newly claimed Neemrana zone.',
          data: { territoryId: bawriId },
        },
        {
          userId: atul.id,
          type: 'friend_request',
          title: 'New friend request from @diya_pace',
          body: 'Diya Kapoor challenged your Neemrana Zig-Zag Trail time.',
          data: { userId: oppDiyaId },
        },
      ],
    });
  }

  // 8. Seed Achievements (Section 11)
  const achievementDefs = [
    {
      key: 'FIRST_TERRITORY',
      title: 'First Territory',
      description: 'Claim your first perimeter zone or route corridor.',
      rule: { metric: 'territories_count', target: 1 },
      icon: 'flag',
      xpReward: 150,
    },
    {
      key: 'EXPLORER_50KM',
      title: 'Explorer',
      description: 'Log 50 km of verified outdoor distance.',
      rule: { metric: 'total_distance_m', target: 50_000 },
      icon: 'compass',
      xpReward: 300,
    },
    {
      key: 'CONQUEROR',
      title: 'Conqueror',
      description: 'Complete your first opponent territory capture.',
      rule: { metric: 'captures_count', target: 1 },
      icon: 'swords',
      xpReward: 400,
    },
    {
      key: 'EXPANSIONIST_25KM2',
      title: 'Expansionist',
      description: 'Control 25 km² of active perimeter.',
      rule: { metric: 'territory_area_m2', target: 25_000_000 },
      icon: 'layers',
      xpReward: 750,
    },
    {
      key: 'MARATHONER_100KM',
      title: 'Marathoner',
      description: 'Reach 100 km total tracked distance.',
      rule: { metric: 'total_distance_m', target: 100_000 },
      icon: 'footprints',
      xpReward: 600,
    },
    {
      key: 'IRON_DEFENDER',
      title: 'Iron Defender',
      description: 'Successfully defend a territory under attack.',
      rule: { metric: 'defenses_count', target: 1 },
      icon: 'shield',
      xpReward: 350,
    },
    {
      key: 'STREAK_7',
      title: 'Seven-Day Stride',
      description: 'Maintain an active outdoor streak for 7 days.',
      rule: { metric: 'streak_days', target: 7 },
      icon: 'flame',
      xpReward: 250,
    },
  ];

  for (const def of achievementDefs) {
    const ach = await client.achievement.upsert({
      where: { key: def.key },
      update: {
        title: def.title,
        description: def.description,
        rule: def.rule,
        xpReward: def.xpReward,
      },
      create: def,
    });

    const unlocked = ['FIRST_TERRITORY', 'EXPLORER_50KM', 'CONQUEROR', 'STREAK_7'].includes(def.key);
    await client.userAchievement.upsert({
      where: { userId_achievementId: { userId: atul.id, achievementId: ach.id } },
      update: {},
      create: {
        userId: atul.id,
        achievementId: ach.id,
        progress: unlocked ? def.rule.target : Math.round(def.rule.target * 0.52),
        unlockedAt: unlocked ? new Date() : null,
      },
    });
  }

  // 9. Active season
  await client.season.deleteMany({ where: { name: 'Season 1: Monsoon Grid' } });
  const existingSeason = await client.season.findFirst({ where: { name: 'Season 1: Aravalli Grid' } });
  if (!existingSeason) {
    await client.season.create({
      data: {
        name: 'Season 1: Aravalli Grid',
        startsAt: new Date('2026-12-01T00:00:00Z'),
        endsAt: new Date('2027-02-28T23:59:59Z'),
      },
    });
  }
}

const isDirectRun =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  runSeed()
    .then(async () => {
      process.stdout.write('Neemrana seed completed successfully.\n');
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Seed error:', err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
