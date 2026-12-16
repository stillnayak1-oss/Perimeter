import { z } from 'zod';
import {
  type ActivityStatus,
  ActivityTypeSchema,
  type CaptureState,
  DevicePlatformSchema,
  LeaderboardCategorySchema,
  LeaderboardPeriodSchema,
  LeaderboardScopeSchema,
  LiveLocationModeSchema,
  MapStylePreferenceSchema,
  type NotificationType,
  type TerritoryEventType,
  type TerritoryOwnershipClass,
  type TerritoryStatus,
  ThemePreferenceSchema,
  UnitsSystemSchema,
  VisibilityLevelSchema,
} from './enums.js';

export const CursorPaginationQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type CursorPaginationQuery = z.infer<typeof CursorPaginationQuerySchema>;

export const RegisterRequestSchema = z.object({
  email: z.string().email().max(255),
  username: z
    .string()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z0-9_]+$/, 'Username may contain letters, numbers, and underscores only'),
  displayName: z.string().min(1).max(60),
  password: z.string().min(8).max(128),
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z.object({
  identifier: z.string().min(1).max(255),
  password: z.string().min(1).max(128),
  deviceId: z.string().max(128).optional(),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const RefreshRequestSchema = z.object({
  refreshToken: z.string().min(1),
  deviceId: z.string().max(128).optional(),
});
export type RefreshRequest = z.infer<typeof RefreshRequestSchema>;

export const OAuthLoginRequestSchema = z
  .object({
    idToken: z.string().min(1).optional(),
    code: z.string().min(1).optional(),
    redirectUri: z.string().url().optional(),
    codeVerifier: z.string().min(1).optional(),
    username: z
      .string()
      .min(3)
      .max(32)
      .regex(/^[a-zA-Z0-9_]+$/)
      .optional(),
    displayName: z.string().min(1).max(60).optional(),
    deviceId: z.string().max(128).optional(),
  })
  .refine((data) => Boolean(data.idToken || (data.code && data.redirectUri)), {
    message: 'Either idToken or code and redirectUri must be provided',
  });
export type OAuthLoginRequest = z.infer<typeof OAuthLoginRequestSchema>;

export const NeonAuthLoginRequestSchema = z.object({
  token: z.string().min(1),
  deviceId: z.string().max(128).optional(),
});
export type NeonAuthLoginRequest = z.infer<typeof NeonAuthLoginRequestSchema>;

export const ForgotPasswordRequestSchema = z.object({
  email: z.string().email(),
});
export type ForgotPasswordRequest = z.infer<typeof ForgotPasswordRequestSchema>;

export const ResetPasswordRequestSchema = z.object({
  token: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});
export type ResetPasswordRequest = z.infer<typeof ResetPasswordRequestSchema>;

export const NotificationPrefsSchema = z.object({
  territory_challenged: z.boolean().default(true),
  territory_captured: z.boolean().default(true),
  territory_expanded: z.boolean().default(true),
  capture_defended: z.boolean().default(true),
  achievement_unlocked: z.boolean().default(true),
  friend_request: z.boolean().default(true),
  quietHoursEnabled: z.boolean().default(false),
  quietHoursStart: z.string().regex(/^\d{2}:\d{2}$/).default('22:00'),
  quietHoursEnd: z.string().regex(/^\d{2}:\d{2}$/).default('07:00'),
});
export type NotificationPrefs = z.infer<typeof NotificationPrefsSchema>;

export const UserSettingsSchema = z.object({
  units: UnitsSystemSchema.default('metric'),
  mapStyle: MapStylePreferenceSchema.default('tactical_dark'),
  theme: ThemePreferenceSchema.default('dark'),
  reducedMotion: z.boolean().default(false),
  notificationPrefs: NotificationPrefsSchema.default({}),
  profileVisibility: VisibilityLevelSchema.default('public'),
  territoryVisibility: VisibilityLevelSchema.default('public'),
  activityVisibility: VisibilityLevelSchema.default('public'),
  liveLocationMode: LiveLocationModeSchema.default('during_activity'),
});
export type UserSettings = z.infer<typeof UserSettingsSchema>;

export const UpdateUserSettingsSchema = UserSettingsSchema.partial();
export type UpdateUserSettings = z.infer<typeof UpdateUserSettingsSchema>;

export const UpdateProfileSchema = z.object({
  displayName: z.string().min(1).max(60).optional(),
  username: z
    .string()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z0-9_]+$/)
    .optional(),
});
export type UpdateProfile = z.infer<typeof UpdateProfileSchema>;

export const AvatarUploadRequestSchema = z.object({
  contentType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  sizeBytes: z.number().int().min(1).max(5 * 1024 * 1024),
});
export type AvatarUploadRequest = z.infer<typeof AvatarUploadRequestSchema>;

export const GpsPointInputSchema = z.object({
  seq: z.number().int().min(0),
  recordedAt: z.string().datetime(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyM: z.number().min(0).max(50_000).default(10),
  speedMps: z
    .number()
    .min(0)
    .max(200)
    .nullish()
    .transform((v) => v ?? undefined),
  altitudeM: z
    .number()
    .min(-500)
    .max(10000)
    .nullish()
    .transform((v) => v ?? undefined),
  isMockLocation: z
    .boolean()
    .nullish()
    .transform((v) => v ?? undefined),
});
export type GpsPointInput = z.infer<typeof GpsPointInputSchema>;

export const StartActivityRequestSchema = z.object({
  clientActivityId: z.string().uuid(),
  type: ActivityTypeSchema.default('run'),
  startedAt: z.string().datetime().optional(),
  visibility: VisibilityLevelSchema.optional(),
});
export type StartActivityRequest = z.infer<typeof StartActivityRequestSchema>;

export const BatchPointsRequestSchema = z.object({
  points: z.array(GpsPointInputSchema).min(1).max(500),
});
export type BatchPointsRequest = z.infer<typeof BatchPointsRequestSchema>;

export const FinishActivityRequestSchema = z.object({
  endedAt: z.string().datetime().optional(),
  durationS: z.number().int().min(0).max(86_400 * 7).optional(),
  points: z.array(GpsPointInputSchema).max(2000).optional(),
});
export type FinishActivityRequest = z.infer<typeof FinishActivityRequestSchema>;

export const OfflineActivityUploadSchema = z.object({
  clientActivityId: z.string().uuid(),
  type: ActivityTypeSchema,
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime(),
  visibility: VisibilityLevelSchema.optional(),
  points: z.array(GpsPointInputSchema).min(2).max(5000),
});
export type OfflineActivityUpload = z.infer<typeof OfflineActivityUploadSchema>;

export const BulkSyncActivitiesRequestSchema = z.object({
  activities: z.array(OfflineActivityUploadSchema).min(1).max(25),
});
export type BulkSyncActivitiesRequest = z.infer<typeof BulkSyncActivitiesRequestSchema>;

export const RenameTerritoryRequestSchema = z.object({
  name: z.string().min(2).max(64).trim(),
});
export type RenameTerritoryRequest = z.infer<typeof RenameTerritoryRequestSchema>;

export const BeginCaptureRequestSchema = z.object({
  activityId: z.string().uuid(),
  territoryId: z.string().uuid(),
});
export type BeginCaptureRequest = z.infer<typeof BeginCaptureRequestSchema>;

export const LeaderboardQuerySchema = z.object({
  scope: LeaderboardScopeSchema.default('global'),
  period: LeaderboardPeriodSchema.default('weekly'),
  category: LeaderboardCategorySchema.default('territory'),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type LeaderboardQuery = z.infer<typeof LeaderboardQuerySchema>;

export const MapTerritoriesQuerySchema = z.object({
  bbox: z
    .string()
    .regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?$/, 'Expected minLng,minLat,maxLng,maxLat'),
  zoom: z.coerce.number().min(0).max(22).default(14),
});
export type MapTerritoriesQuery = z.infer<typeof MapTerritoriesQuerySchema>;

export const NearbyPlayersQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radius: z.coerce.number().min(100).max(50000).default(5000),
});
export type NearbyPlayersQuery = z.infer<typeof NearbyPlayersQuerySchema>;

export const RegisterDeviceTokenSchema = z.object({
  platform: DevicePlatformSchema,
  token: z.string().min(8).max(512),
});
export type RegisterDeviceToken = z.infer<typeof RegisterDeviceTokenSchema>;

export const CreateReportSchema = z.object({
  targetUserId: z.string().uuid(),
  reason: z.string().min(5).max(500),
});
export type CreateReport = z.infer<typeof CreateReportSchema>;

export const FriendRequestSchema = z.object({
  targetUserId: z.string().uuid(),
});
export type FriendRequest = z.infer<typeof FriendRequestSchema>;

// Response DTO interfaces
export interface PublicUserSummary {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  level: number;
  xp: number;
  streakDays: number;
}

export interface AuthTokensResponse {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  user: PublicUserSummary;
}

export interface AppConfigResponse {
  version: string;
  features: {
    googleOAuth: boolean;
    appleOAuth: boolean;
    neonAuth?: boolean;
    friendlyFire: boolean;
    pushNotifications: boolean;
  };
  oauth?: {
    googleClientId: string | null;
    appleClientId: string | null;
    neonAuthUrl?: string | null;
  };
  territoryRules: {
    loopCloseToleranceM: number;
    minTerritoryAreaM2: number;
    minRouteDistanceM: number;
    captureTargetAreaM2: number;
    captureNearlyCompletePct: number;
    captureProtectionHours: number;
    startEndTrimM: number;
  };
  xpConfig: {
    perLevelBase: number;
    finishActivityBase: number;
    territoryExpandPerKm2: number;
    captureSuccess: number;
    captureDefend: number;
  };
}

export interface GeoJsonGeometry {
  type: 'Point' | 'LineString' | 'Polygon' | 'MultiPolygon';
  coordinates: unknown;
}

export interface TerritoryFeatureProperties {
  id: string;
  ownerId: string;
  ownerUsername: string;
  ownerDisplayName: string;
  name: string;
  areaM2: number;
  status: TerritoryStatus;
  ownershipClass: TerritoryOwnershipClass;
  protectedUntil: string | null;
  lastExpandedAt: string | null;
  labelVisible: boolean;
  centroid: [number, number];
  geometry?: GeoJsonGeometry | null;
}

export interface TerritoryFeature {
  type: 'Feature';
  id: string;
  geometry: GeoJsonGeometry;
  properties: TerritoryFeatureProperties;
}

export interface TerritoryFeatureCollection {
  type: 'FeatureCollection';
  features: TerritoryFeature[];
  meta: {
    zoom: number;
    simplifiedTolerance: number;
    truncated: boolean;
  };
}

export interface TerritoryEventDto {
  id: string;
  territoryId: string;
  actorId: string;
  actorUsername: string;
  type: TerritoryEventType;
  areaDeltaM2: number;
  activityId: string | null;
  createdAt: string;
}

export interface CaptureAttemptDto {
  id: string;
  attackerId: string;
  defenderId: string;
  territoryId: string;
  territoryName: string;
  activityId: string;
  state: CaptureState;
  progressPct: number;
  capturedAreaM2: number;
  targetAreaM2: number;
  startedAt: string;
  resolvedAt: string | null;
}

export interface ActivityDto {
  id: string;
  clientActivityId: string;
  userId: string;
  type: z.infer<typeof ActivityTypeSchema>;
  status: ActivityStatus;
  startedAt: string;
  endedAt: string | null;
  distanceM: number;
  durationS: number;
  avgPaceSecPerKm: number | null;
  avgSpeedMps: number | null;
  visibility: z.infer<typeof VisibilityLevelSchema>;
  isSynced: boolean;
  trustScore: number;
  routeGeoJson: GeoJsonGeometry | null;
  territoryDeltaM2?: number;
  territoryExpansionPct?: number | null;
  beforeGeometry?: GeoJsonGeometry | null;
  afterGeometry?: GeoJsonGeometry | null;
  xpEarned?: number;
  captureResult?: CaptureAttemptDto | null;
  reviewNotice?: string | null;
}

export interface UserProfileResponse {
  user: PublicUserSummary;
  stats: {
    territoryAreaM2: number;
    distanceM: number;
    activitiesCount: number;
    capturesCount: number;
  } | null;
  territories: TerritoryFeatureProperties[];
  recentActivities: ActivityDto[];
  achievements: AchievementDto[];
  friends?: PublicUserSummary[];
  visibilityRestricted: boolean;
}

export interface NearbyPlayerDto {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  level: number;
  lat: number;
  lng: number;
  territoryAreaM2: number;
  isActive: boolean;
}

export interface LeaderboardEntryDto {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  level: number;
  value: number;
  isViewer: boolean;
}

export interface LeaderboardResponseDto {
  scope: z.infer<typeof LeaderboardScopeSchema>;
  period: z.infer<typeof LeaderboardPeriodSchema>;
  category: z.infer<typeof LeaderboardCategorySchema>;
  entries: LeaderboardEntryDto[];
  viewerRank: LeaderboardEntryDto | null;
  computedAt: string;
}

export interface AchievementDto {
  id: string;
  key: string;
  title: string;
  description: string;
  icon: string;
  xpReward: number;
  progress: number;
  target: number;
  unlockedAt: string | null;
}

export interface NotificationDto {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

export interface HomeSummaryDto {
  user: PublicUserSummary;
  territorySummary: {
    totalAreaM2: number;
    territoryCount: number;
    underAttackCount: number;
    protectedCount: number;
    rankGlobal: number | null;
  };
  todayStats: {
    distanceM: number;
    durationS: number;
    activitiesCount: number;
    xpEarned: number;
  };
  weeklyStats: {
    distanceM: number;
    durationS: number;
    capturesCount: number;
    areaGainedM2: number;
  };
  nearbySummary: {
    nearbyPlayersCount: number;
    availableCapturesCount: number;
    underAttackAlert: TerritoryFeatureProperties | null;
  };
  recentActivities: ActivityDto[];
}
