import type {
  AchievementDto,
  ActivityDto,
  AppConfigResponse,
  CaptureAttemptDto,
  GeoJsonGeometry,
  HomeSummaryDto,
  LeaderboardResponseDto,
  NearbyPlayerDto,
  NotificationDto,
  PublicUserSummary,
  TerritoryEventDto,
  TerritoryFeature,
  TerritoryFeatureCollection,
  TerritoryFeatureProperties,
  UserSettings,
} from '@perimeter/shared';

export const MOCK_ATUL_USER: PublicUserSummary = {
  id: '00000000-0000-4000-8000-000000000001',
  username: 'atul_runner',
  displayName: 'Atul Sharma',
  avatarUrl: null,
  level: 14,
  xp: 6840,
  streakDays: 11,
};

export const MOCK_CONFIG: AppConfigResponse = {
  version: '0.1.0-mock',
  features: {
    googleOAuth: true,
    appleOAuth: true,
    friendlyFire: false,
    pushNotifications: true,
  },
  territoryRules: {
    loopCloseToleranceM: 50,
    minTerritoryAreaM2: 5000,
    minRouteDistanceM: 200,
    captureTargetAreaM2: 25000,
    captureNearlyCompletePct: 90,
    captureProtectionHours: 6,
    startEndTrimM: 200,
  },
  xpConfig: {
    perLevelBase: 500,
    finishActivityBase: 50,
    territoryExpandPerKm2: 400,
    captureSuccess: 250,
    captureDefend: 150,
  },
};

export const MOCK_SETTINGS: UserSettings = {
  units: 'metric',
  mapStyle: 'tactical_dark',
  theme: 'dark',
  reducedMotion: false,
  notificationPrefs: {
    territory_challenged: true,
    territory_captured: true,
    territory_expanded: true,
    capture_defended: true,
    achievement_unlocked: true,
    friend_request: true,
    quietHoursEnabled: false,
    quietHoursStart: '22:00',
    quietHoursEnd: '07:00',
  },
  profileVisibility: 'public',
  territoryVisibility: 'public',
  activityVisibility: 'public',
  liveLocationMode: 'during_activity',
};

function makeOrganicPolygon(
  cLng: number,
  cLat: number,
  rLng: number,
  rLat: number,
  seed = 1,
) {
  const vertices: number[][] = [];
  const count = 8;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const jitter = 0.78 + 0.32 * Math.abs(Math.sin((i + 1) * seed * 1.7));
    vertices.push([
      Number((cLng + Math.cos(angle) * rLng * jitter).toFixed(5)),
      Number((cLat + Math.sin(angle) * rLat * jitter).toFixed(5)),
    ]);
  }
  vertices.push(vertices[0]!);
  return {
    type: 'MultiPolygon' as const,
    coordinates: [[vertices]],
  };
}

export const MOCK_CURRENT_LOCATION: [number, number] = [76.382, 27.988];

export const MOCK_LIVE_ROUTE: GeoJsonGeometry = {
  type: 'LineString',
  coordinates: [
    [76.376, 27.985],
    [76.38, 27.987],
    [76.384, 27.989],
    [76.382, 27.992],
    [76.387, 27.994],
    [76.39, 27.991],
    [76.383, 27.988],
  ],
};

export interface MockTerritoryMeta {
  createdDaysAgo: number;
  weeklyGrowthPct: number;
  captureAvailable?: boolean;
  capturesDefended: number;
}

export const MOCK_TERRITORY_META: Record<string, MockTerritoryMeta> = {
  'terr-atul-1': { createdDaysAgo: 24, weeklyGrowthPct: 8.2, capturesDefended: 3 },
  'terr-atul-2': { createdDaysAgo: 17, weeklyGrowthPct: 2.1, capturesDefended: 1 },
  'terr-atul-3': { createdDaysAgo: 1, weeklyGrowthPct: 18.4, capturesDefended: 0 },
  'terr-opp-kiran': {
    createdDaysAgo: 24,
    weeklyGrowthPct: 5.4,
    captureAvailable: true,
    capturesDefended: 2,
  },
  'terr-opp-maya': { createdDaysAgo: 19, weeklyGrowthPct: 3.7, capturesDefended: 1 },
  'terr-opp-rohan': { createdDaysAgo: 31, weeklyGrowthPct: 6.9, capturesDefended: 4 },
  'terr-opp-diya': { createdDaysAgo: 12, weeklyGrowthPct: 1.5, capturesDefended: 0 },
  'terr-opp-sara': { createdDaysAgo: 9, weeklyGrowthPct: 4.1, capturesDefended: 2 },
  'terr-neutral-1': {
    createdDaysAgo: 5,
    weeklyGrowthPct: 0,
    captureAvailable: true,
    capturesDefended: 0,
  },
};

export const MOCK_TERRITORY_FEATURES: TerritoryFeature[] = [
  {
    type: 'Feature',
    id: 'terr-atul-1',
    geometry: makeOrganicPolygon(76.382, 27.991, 0.008, 0.006, 1.3),
    properties: {
      id: 'terr-atul-1',
      ownerId: MOCK_ATUL_USER.id,
      ownerUsername: 'atul_runner',
      ownerDisplayName: 'Atul Sharma',
      name: 'Neemrana Fort Core',
      areaM2: 6_120_000,
      status: 'active',
      ownershipClass: 'own',
      protectedUntil: null,
      lastExpandedAt: '2026-12-14T08:30:00.000Z',
      labelVisible: true,
      centroid: [76.382, 27.991],
    },
  },
  {
    type: 'Feature',
    id: 'terr-atul-2',
    geometry: makeOrganicPolygon(76.398, 27.996, 0.007, 0.0055, 2.7),
    properties: {
      id: 'terr-atul-2',
      ownerId: MOCK_ATUL_USER.id,
      ownerUsername: 'atul_runner',
      ownerDisplayName: 'Atul Sharma',
      name: 'RIICO Tech Sector',
      areaM2: 4_300_000,
      status: 'under_attack',
      ownershipClass: 'under_attack',
      protectedUntil: null,
      lastExpandedAt: '2026-12-13T17:15:00.000Z',
      labelVisible: true,
      centroid: [76.398, 27.996],
    },
  },
  {
    type: 'Feature',
    id: 'terr-atul-3',
    geometry: makeOrganicPolygon(76.387, 27.983, 0.005, 0.0045, 3.4),
    properties: {
      id: 'terr-atul-3',
      ownerId: MOCK_ATUL_USER.id,
      ownerUsername: 'atul_runner',
      ownerDisplayName: 'Atul Sharma',
      name: 'Bawri Stepwell',
      areaM2: 2_420_000,
      status: 'protected',
      ownershipClass: 'captured',
      protectedUntil: new Date(Date.now() + 5 * 3600_000).toISOString(),
      lastExpandedAt: '2026-12-15T06:45:00.000Z',
      labelVisible: true,
      centroid: [76.387, 27.983],
    },
  },
  {
    type: 'Feature',
    id: 'terr-opp-kiran',
    geometry: makeOrganicPolygon(76.392, 27.991, 0.0055, 0.0045, 4.1),
    properties: {
      id: 'terr-opp-kiran',
      ownerId: 'opp-kiran',
      ownerUsername: 'kiran_stride',
      ownerDisplayName: 'Kiran Rao',
      name: 'Hero Chowk Bastion',
      areaM2: 8_420_000,
      status: 'active',
      ownershipClass: 'capturing',
      protectedUntil: null,
      lastExpandedAt: '2026-12-12T10:00:00.000Z',
      labelVisible: true,
      centroid: [76.392, 27.991],
    },
  },
  {
    type: 'Feature',
    id: 'terr-opp-maya',
    geometry: makeOrganicPolygon(76.409, 27.986, 0.007, 0.0055, 5.2),
    properties: {
      id: 'terr-opp-maya',
      ownerId: 'opp-maya',
      ownerUsername: 'maya_trail',
      ownerDisplayName: 'Maya Nair',
      name: 'Japanese Zone Grid',
      areaM2: 2_890_000,
      status: 'active',
      ownershipClass: 'opponent',
      protectedUntil: null,
      lastExpandedAt: '2026-12-14T11:20:00.000Z',
      labelVisible: true,
      centroid: [76.409, 27.986],
    },
  },
  {
    type: 'Feature',
    id: 'terr-opp-rohan',
    geometry: makeOrganicPolygon(76.369, 27.999, 0.008, 0.006, 6.1),
    properties: {
      id: 'terr-opp-rohan',
      ownerId: 'opp-rohan',
      ownerUsername: 'rohan_apex',
      ownerDisplayName: 'Rohan Mehta',
      name: 'Mandhan Road Ridge',
      areaM2: 4_120_000,
      status: 'active',
      ownershipClass: 'opponent',
      protectedUntil: null,
      lastExpandedAt: '2026-12-11T06:00:00.000Z',
      labelVisible: true,
      centroid: [76.369, 27.999],
    },
  },
  {
    type: 'Feature',
    id: 'terr-opp-diya',
    geometry: makeOrganicPolygon(76.398, 27.978, 0.006, 0.0045, 7.3),
    properties: {
      id: 'terr-opp-diya',
      ownerId: 'opp-diya',
      ownerUsername: 'diya_pace',
      ownerDisplayName: 'Diya Kapoor',
      name: 'Neemrana Zig-Zag Trail',
      areaM2: 1_940_000,
      status: 'active',
      ownershipClass: 'opponent',
      protectedUntil: null,
      lastExpandedAt: '2026-12-10T18:10:00.000Z',
      labelVisible: true,
      centroid: [76.398, 27.978],
    },
  },
  {
    type: 'Feature',
    id: 'terr-opp-sara',
    geometry: makeOrganicPolygon(76.365, 27.984, 0.005, 0.0045, 8.4),
    properties: {
      id: 'terr-opp-sara',
      ownerId: 'opp-sara',
      ownerUsername: 'sara_sprint',
      ownerDisplayName: 'Sara Menon',
      name: 'Majra Gate',
      areaM2: 1_650_000,
      status: 'protected',
      ownershipClass: 'protected',
      protectedUntil: new Date(Date.now() + 8 * 3600_000).toISOString(),
      lastExpandedAt: '2026-12-14T16:00:00.000Z',
      labelVisible: true,
      centroid: [76.365, 27.984],
    },
  },
  {
    type: 'Feature',
    id: 'terr-neutral-1',
    geometry: makeOrganicPolygon(76.378, 27.982, 0.0055, 0.004, 9.2),
    properties: {
      id: 'terr-neutral-1',
      ownerId: 'neutral',
      ownerUsername: 'unclaimed',
      ownerDisplayName: 'Unclaimed Zone',
      name: 'NH-48 Highway Corridor',
      areaM2: 1_240_000,
      status: 'active',
      ownershipClass: 'neutral',
      protectedUntil: null,
      lastExpandedAt: '2026-12-15T04:00:00.000Z',
      labelVisible: true,
      centroid: [76.378, 27.982],
    },
  },
];

export const MOCK_TERRITORIES_COLLECTION: TerritoryFeatureCollection = {
  type: 'FeatureCollection',
  features: MOCK_TERRITORY_FEATURES,
  meta: { zoom: 14, simplifiedTolerance: 0.00008, truncated: false },
};

export const MOCK_MY_TERRITORIES: TerritoryFeatureProperties[] = MOCK_TERRITORY_FEATURES.filter(
  (f) => f.properties.ownerId === MOCK_ATUL_USER.id,
).map((f) => f.properties);

export const MOCK_ACTIVITIES: ActivityDto[] = Array.from({ length: 14 }, (_, i) => ({
  id: `act-${i + 1}`,
  clientActivityId: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
  userId: MOCK_ATUL_USER.id,
  type: i % 4 === 0 ? 'ride' : 'run',
  status: 'finished',
  startedAt: new Date(Date.now() - i * 86_400_000).toISOString(),
  endedAt: new Date(Date.now() - i * 86_400_000 + 2_040_000).toISOString(),
  distanceM: 5200 + i * 240,
  durationS: 2040,
  avgPaceSecPerKm: 342,
  avgSpeedMps: 2.92,
  visibility: 'public',
  isSynced: true,
  trustScore: 0.98,
  territoryDeltaM2: i === 0 ? 420_000 : 180_000,
  xpEarned: 195,
  routeGeoJson: {
    type: 'LineString',
    coordinates: [
      [76.379, 27.989],
      [76.385, 27.989],
      [76.386, 27.994],
      [76.38, 27.994],
      [76.379, 27.989],
    ],
  },
}));

export const MOCK_NEARBY_PLAYERS: NearbyPlayerDto[] = Array.from({ length: 12 }, (_, idx) => ({
  id: `nearby-${idx + 1}`,
  username: [
    'kiran_stride',
    'maya_trail',
    'rohan_apex',
    'diya_pace',
    'vikram_loop',
    'sara_sprint',
    'arjun_miles',
    'neha_dash',
    'kabir_endure',
    'tara_north',
    'dev_tempo',
    'ananya_grid',
  ][idx]!,
  displayName: [
    'Kiran Rao',
    'Maya Nair',
    'Rohan Mehta',
    'Diya Kapoor',
    'Vikram Iyer',
    'Sara Menon',
    'Arjun Verma',
    'Neha Joshi',
    'Kabir Sen',
    'Tara Das',
    'Dev Kulkarni',
    'Ananya Roy',
  ][idx]!,
  avatarUrl: null,
  level: 8 + (idx % 9),
  lat: Number((27.975 + Math.floor(idx / 4) * 0.01).toFixed(3)),
  lng: Number((76.366 + (idx % 4) * 0.012).toFixed(3)),
  territoryAreaM2: 1_500_000 + idx * 320_000,
  isActive: true,
}));

export const MOCK_HOME_SUMMARY: HomeSummaryDto = {
  user: MOCK_ATUL_USER,
  territorySummary: {
    totalAreaM2: 12_840_000,
    territoryCount: 3,
    underAttackCount: 1,
    protectedCount: 1,
    rankGlobal: 4,
  },
  todayStats: {
    distanceM: 6420,
    durationS: 2180,
    activitiesCount: 1,
    xpEarned: 240,
  },
  weeklyStats: {
    distanceM: 38_400,
    durationS: 13_200,
    capturesCount: 7,
    areaGainedM2: 1_450_000,
  },
  nearbySummary: {
    nearbyPlayersCount: 12,
    availableCapturesCount: 1,
    underAttackAlert: MOCK_TERRITORY_FEATURES[1]!.properties,
  },
  recentActivities: MOCK_ACTIVITIES.slice(0, 4),
};

export const MOCK_AVAILABLE_CAPTURE: CaptureAttemptDto = {
  id: 'cap-available-1',
  attackerId: MOCK_ATUL_USER.id,
  defenderId: 'opp-kiran',
  territoryId: 'terr-opp-kiran',
  territoryName: 'Hero Chowk Bastion',
  activityId: 'act-live-1',
  state: 'available',
  progressPct: 0,
  capturedAreaM2: 0,
  targetAreaM2: 8_420_000,
  startedAt: new Date().toISOString(),
  resolvedAt: null,
};

export const MOCK_TERRITORY_HISTORY: TerritoryEventDto[] = [
  {
    id: 'ev-1',
    territoryId: 'terr-atul-1',
    actorId: MOCK_ATUL_USER.id,
    actorUsername: 'atul_runner',
    type: 'expanded',
    areaDeltaM2: 420_000,
    activityId: 'act-1',
    createdAt: new Date(Date.now() - 3 * 3600_000).toISOString(),
  },
  {
    id: 'ev-2',
    territoryId: 'terr-atul-1',
    actorId: MOCK_ATUL_USER.id,
    actorUsername: 'atul_runner',
    type: 'defended',
    areaDeltaM2: 0,
    activityId: null,
    createdAt: new Date(Date.now() - 26 * 3600_000).toISOString(),
  },
  {
    id: 'ev-3',
    territoryId: 'terr-atul-1',
    actorId: MOCK_ATUL_USER.id,
    actorUsername: 'atul_runner',
    type: 'created',
    areaDeltaM2: 5_700_000,
    activityId: 'act-14',
    createdAt: new Date(Date.now() - 14 * 86_400_000).toISOString(),
  },
];

export const MOCK_LEADERBOARD: LeaderboardResponseDto = {
  scope: 'global',
  period: 'weekly',
  category: 'territory',
  entries: [
    {
      rank: 1,
      userId: 'opp-rohan',
      username: 'rohan_apex',
      displayName: 'Rohan Mehta',
      avatarUrl: null,
      level: 16,
      value: 16_400_000,
      isViewer: false,
    },
    {
      rank: 2,
      userId: 'opp-kiran',
      username: 'kiran_stride',
      displayName: 'Kiran Rao',
      avatarUrl: null,
      level: 15,
      value: 14_920_000,
      isViewer: false,
    },
    {
      rank: 3,
      userId: 'opp-vikram',
      username: 'vikram_loop',
      displayName: 'Vikram Iyer',
      avatarUrl: null,
      level: 13,
      value: 13_310_000,
      isViewer: false,
    },
    {
      rank: 4,
      userId: MOCK_ATUL_USER.id,
      username: 'atul_runner',
      displayName: 'Atul Sharma',
      avatarUrl: null,
      level: 14,
      value: 12_840_000,
      isViewer: true,
    },
    {
      rank: 5,
      userId: 'opp-maya',
      username: 'maya_trail',
      displayName: 'Maya Nair',
      avatarUrl: null,
      level: 12,
      value: 10_450_000,
      isViewer: false,
    },
  ],
  viewerRank: {
    rank: 4,
    userId: MOCK_ATUL_USER.id,
    username: 'atul_runner',
    displayName: 'Atul Sharma',
    avatarUrl: null,
    level: 14,
    value: 12_840_000,
    isViewer: true,
  },
  computedAt: new Date().toISOString(),
};

export const MOCK_ACHIEVEMENTS: AchievementDto[] = [
  {
    id: 'ach-1',
    key: 'FIRST_TERRITORY',
    title: 'First Territory',
    description: 'Claim your first closed-loop perimeter.',
    icon: 'flag',
    xpReward: 150,
    progress: 1,
    target: 1,
    unlockedAt: '2026-12-01T10:00:00.000Z',
  },
  {
    id: 'ach-2',
    key: 'EXPLORER_50KM',
    title: 'Explorer',
    description: 'Log 50 km of verified outdoor distance.',
    icon: 'compass',
    xpReward: 300,
    progress: 50000,
    target: 50000,
    unlockedAt: '2026-12-09T10:00:00.000Z',
  },
  {
    id: 'ach-3',
    key: 'CONQUEROR',
    title: 'Conqueror',
    description: 'Complete your first opponent territory capture.',
    icon: 'swords',
    xpReward: 400,
    progress: 1,
    target: 1,
    unlockedAt: '2026-12-10T10:00:00.000Z',
  },
  {
    id: 'ach-4',
    key: 'EXPANSIONIST_25KM2',
    title: 'Expansionist',
    description: 'Control 25 km² of active perimeter.',
    icon: 'layers',
    xpReward: 750,
    progress: 12_840_000,
    target: 25_000_000,
    unlockedAt: null,
  },
  {
    id: 'ach-5',
    key: 'MARATHONER_100KM',
    title: 'Marathoner',
    description: 'Reach 100 km total tracked distance.',
    icon: 'footprints',
    xpReward: 600,
    progress: 78_400,
    target: 100_000,
    unlockedAt: null,
  },
];

export const MOCK_NOTIFICATIONS: NotificationDto[] = [
  {
    id: 'notif-1',
    type: 'territory_challenged',
    title: 'RIICO Tech Sector under attack!',
    body: '@maya_trail is capturing your RIICO Tech Sector border (64% progress).',
    data: { territoryId: 'terr-atul-2' },
    readAt: null,
    createdAt: new Date(Date.now() - 12 * 60_000).toISOString(),
  },
  {
    id: 'notif-2',
    type: 'territory_captured',
    title: 'Bawri Stepwell captured!',
    body: 'Shield active for 6 hours. +250 XP awarded.',
    data: { territoryId: 'terr-atul-3' },
    readAt: new Date(Date.now() - 3 * 3600_000).toISOString(),
    createdAt: new Date(Date.now() - 5 * 3600_000).toISOString(),
  },
];
