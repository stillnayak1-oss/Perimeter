import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { loadDotenvFiles } from '../src/config/loadDotenv.js';

loadDotenvFiles();
const prisma = new PrismaClient();

export interface SeedPolygonSpec {
  id: string;
  ownerKey: string;
  name: string;
  status: 'active' | 'protected' | 'under_attack' | 'decaying';
  targetAreaM2: number;
  ring: Array<[number, number]>;
}

/**
 * Generates a closed rectangle GeoJSON ring around a center [lng, lat]
 * with approximate half-width/height in degrees.
 */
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

  // 2. 6 opponents with overlapping borders + 6 additional nearby players (= 12 nearby players total)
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

  // 3. Seeded Territories around [77.61, 12.97]
  // Atul owns 3 zones totaling exactly 12.84 km² (12,840,000 m²), including 1 under_attack and 1 recently captured (protected).
  // Opponents own 6 overlapping border zones.
  const territorySpecs: Array<{
    key: string;
    owner: string;
    name: string;
    status: 'active' | 'protected' | 'under_attack' | 'decaying';
    areaM2: number;
    ring: Array<[number, number]>;
    protectedHours?: number;
  }> = [
    {
      key: 'atul-cubbon',
      owner: 'atul_runner',
      name: 'Cubbon Core',
      status: 'active',
      areaM2: 6_120_000,
      ring: rectRing(77.595, 12.976, 0.012, 0.01),
    },
    {
      key: 'atul-indiranagar',
      owner: 'atul_runner',
      name: 'Indiranagar Sector',
      status: 'under_attack',
      areaM2: 4_300_000,
      ring: rectRing(77.641, 12.978, 0.01, 0.009),
    },
    {
      key: 'atul-recent-capture',
      owner: 'atul_runner',
      name: 'Ulsoor Basin (Captured)',
      status: 'protected',
      areaM2: 2_420_000, // 6.12 + 4.30 + 2.42 = 12.84 km²
      ring: rectRing(77.62, 12.982, 0.007, 0.007),
      protectedHours: 5,
    },
    {
      key: 'opp-kiran',
      owner: 'kiran_stride',
      name: 'MG Road Strip',
      status: 'active',
      areaM2: 3_450_000,
      ring: rectRing(77.609, 12.974, 0.008, 0.006),
    },
    {
      key: 'opp-maya',
      owner: 'maya_trail',
      name: 'Domlur Grid',
      status: 'active',
      areaM2: 2_890_000,
      ring: rectRing(77.638, 12.962, 0.008, 0.007),
    },
    {
      key: 'opp-rohan',
      owner: 'rohan_apex',
      name: 'Koramangala Bastion',
      status: 'active',
      areaM2: 4_120_000,
      ring: rectRing(77.626, 12.936, 0.01, 0.009),
    },
    {
      key: 'opp-diya',
      owner: 'diya_pace',
      name: 'Richmond Circle',
      status: 'active',
      areaM2: 1_940_000,
      ring: rectRing(77.599, 12.964, 0.006, 0.006),
    },
    {
      key: 'opp-vikram',
      owner: 'vikram_loop',
      name: 'Halasuru East',
      status: 'active',
      areaM2: 2_310_000,
      ring: rectRing(77.63, 12.986, 0.007, 0.006),
    },
    {
      key: 'opp-sara',
      owner: 'sara_sprint',
      name: 'Lavelle Quadrant',
      status: 'protected',
      areaM2: 1_650_000,
      ring: rectRing(77.596, 12.969, 0.005, 0.005),
      protectedHours: 12,
    },
  ];

  // Clear previous seeded territories only if none exist for atul to keep idempotency
  const existingCount = await client.territory.count({ where: { ownerId: atul.id } });
  const territoryIds = new Map<string, string>();

  if (existingCount === 0) {
    for (const spec of territorySpecs) {
      const owner = usersByKey.get(spec.owner)!;
      const wkt = toMultiPolygonWkt(spec.ring);
      const protectedUntil = spec.protectedHours
        ? new Date(Date.now() + spec.protectedHours * 3600_000)
        : null;

      const inserted = await client.$queryRawUnsafe<Array<{ id: string }>>(
        `INSERT INTO territories (owner_id, name, geom, area_m2, status, protected_until, last_expanded_at, centroid)
         VALUES ($1::uuid, $2, ST_GeomFromEWKT($3), $4::numeric, $5::"TerritoryStatus", $6, NOW(), ST_Centroid(ST_GeomFromEWKT($3)))
         RETURNING id::text`,
        owner.id,
        spec.name,
        wkt,
        spec.areaM2,
        spec.status,
        protectedUntil,
      );
      const tId = inserted[0]!.id;
      territoryIds.set(spec.key, tId);

      await client.$executeRawUnsafe(
        `INSERT INTO territory_events (territory_id, actor_id, type, area_delta_m2)
         VALUES ($1::uuid, $2::uuid, $3::"TerritoryEventType", $4::numeric)`,
        tId,
        owner.id,
        spec.key === 'atul-recent-capture' ? 'captured' : 'created',
        spec.areaM2,
      );
    }

    // 4. Seed 14 finished activities for @atul_runner (plus 1 active/recording for available capture)
    const baseTime = Date.now() - 14 * 24 * 3600_000;
    let firstActivityId = '';
    for (let i = 0; i < 14; i++) {
      const startedAt = new Date(baseTime + i * 24 * 3600_000);
      const endedAt = new Date(startedAt.getTime() + 34 * 60_000);
      const clientActivityId = `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`;
      const routeWkt = toLineStringWkt([
        [77.592, 12.974],
        [77.598, 12.974],
        [77.598, 12.979],
        [77.592, 12.979],
        [77.592, 12.974],
      ]);

      const rows = await client.$queryRawUnsafe<Array<{ id: string }>>(
        `INSERT INTO activities (
          user_id, type, status, started_at, ended_at, distance_m, duration_s,
          avg_pace_s_per_km, avg_speed_mps, route, client_activity_id, visibility, is_synced, trust_score
        ) VALUES (
          $1::uuid, 'run'::"ActivityType", 'finished'::"ActivityStatus", $2, $3,
          $4, $5, $6, $7, ST_GeomFromEWKT($8), $9::uuid, 'public'::"VisibilityLevel", true, 0.98
        ) RETURNING id::text`,
        atul.id,
        startedAt,
        endedAt,
        5200 + i * 180,
        2040,
        345,
        2.9,
        routeWkt,
        clientActivityId,
      );
      if (i === 0) firstActivityId = rows[0]!.id;
    }

    // 7 capture records (6 historical captured + 1 available capture + 1 in_progress attack on Atul)
    const oppKiranId = usersByKey.get('kiran_stride')!.id;
    const oppMayaId = usersByKey.get('maya_trail')!.id;
    const ulsoorId = territoryIds.get('atul-recent-capture')!;
    const indiranagarId = territoryIds.get('atul-indiranagar')!;
    const kiranTerritoryId = territoryIds.get('opp-kiran')!;

    for (let c = 0; c < 7; c++) {
      await client.captureAttempt.create({
        data: {
          attackerId: atul.id,
          defenderId: oppKiranId,
          territoryId: ulsoorId,
          activityId: firstActivityId,
          state: 'captured',
          progressPct: 100,
          capturedAreaM2: 25000,
          targetAreaM2: 25000,
          resolvedAt: new Date(Date.now() - (c + 1) * 3600_000),
        },
      });
    }

    // 1 capture available for Atul against Kiran's MG Road Strip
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

    // 1 active attack on Atul's Indiranagar territory by Maya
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
        territoryId: indiranagarId,
        activityId: oppActivity.id,
        state: 'in_progress',
        progressPct: 62,
        capturedAreaM2: 15500,
        targetAreaM2: 25000,
      },
    });

    // Place 12 nearby players in recording status with coarsened points in the area
    let idx = 0;
    for (const spec of [...opponentSpecs, ...nearbyExtraSpecs]) {
      const player = usersByKey.get(spec.username)!;
      const act = await client.activity.create({
        data: {
          userId: player.id,
          type: idx % 3 === 0 ? 'ride' : 'run',
          status: 'recording',
          clientActivityId: `11111111-1111-4000-8000-${String(idx + 1).padStart(12, '0')}`,
          distanceM: 1400 + idx * 120,
          durationS: 480 + idx * 30,
        },
      });
      const lng = 77.59 + (idx % 4) * 0.014;
      const lat = 12.955 + Math.floor(idx / 4) * 0.013;
      await client.$executeRawUnsafe(
        `INSERT INTO activity_points (activity_id, seq, recorded_at, location, accuracy_m, speed_mps)
         VALUES ($1::uuid, 0, NOW(), ST_SetSRID(ST_MakePoint($2, $3), 4326), 8, 3.4)`,
        act.id,
        lng,
        lat,
      );
      idx++;
    }
  }

  // 5. Seed Achievements (Section 11)
  const achievementDefs = [
    {
      key: 'FIRST_TERRITORY',
      title: 'First Territory',
      description: 'Claim your first closed-loop perimeter.',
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

  // 6. Active season
  const existingSeason = await client.season.findFirst({ where: { name: 'Season 1: Monsoon Grid' } });
  if (!existingSeason) {
    await client.season.create({
      data: {
        name: 'Season 1: Monsoon Grid',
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
      process.stdout.write('Seed completed successfully.\n');
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Seed error:', err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
