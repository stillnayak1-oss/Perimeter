import { z } from 'zod';

export const ActivityTypeSchema = z.enum(['run', 'walk', 'ride']);
export type ActivityType = z.infer<typeof ActivityTypeSchema>;

export const ActivityStatusSchema = z.enum([
  'recording',
  'paused',
  'finished',
  'discarded',
  'flagged',
]);
export type ActivityStatus = z.infer<typeof ActivityStatusSchema>;

export const VisibilityLevelSchema = z.enum(['public', 'friends', 'private']);
export type VisibilityLevel = z.infer<typeof VisibilityLevelSchema>;

export const LiveLocationModeSchema = z.enum(['off', 'friends', 'during_activity']);
export type LiveLocationMode = z.infer<typeof LiveLocationModeSchema>;

export const TerritoryStatusSchema = z.enum([
  'active',
  'protected',
  'under_attack',
  'decaying',
]);
export type TerritoryStatus = z.infer<typeof TerritoryStatusSchema>;

export const TerritoryOwnershipClassSchema = z.enum([
  'own',
  'opponent',
  'neutral',
  'under_attack',
  'capturing',
  'captured',
  'protected',
]);
export type TerritoryOwnershipClass = z.infer<typeof TerritoryOwnershipClassSchema>;

export const TerritoryEventTypeSchema = z.enum([
  'created',
  'expanded',
  'shrunk',
  'captured',
  'defended',
  'renamed',
  'protected',
]);
export type TerritoryEventType = z.infer<typeof TerritoryEventTypeSchema>;

export const CaptureStateSchema = z.enum([
  'locked',
  'available',
  'in_progress',
  'nearly_complete',
  'captured',
  'failed',
  'expired',
]);
export type CaptureState = z.infer<typeof CaptureStateSchema>;

export const LeaderboardScopeSchema = z.enum(['nearby', 'city', 'country', 'global']);
export type LeaderboardScope = z.infer<typeof LeaderboardScopeSchema>;

export const LeaderboardPeriodSchema = z.enum([
  'daily',
  'weekly',
  'monthly',
  'season',
  'all_time',
]);
export type LeaderboardPeriod = z.infer<typeof LeaderboardPeriodSchema>;

export const LeaderboardCategorySchema = z.enum([
  'territory',
  'distance',
  'captures',
  'activities',
]);
export type LeaderboardCategory = z.infer<typeof LeaderboardCategorySchema>;

export const NotificationTypeSchema = z.enum([
  'territory_challenged',
  'territory_captured',
  'territory_expanded',
  'capture_defended',
  'achievement_unlocked',
  'friend_request',
]);
export type NotificationType = z.infer<typeof NotificationTypeSchema>;

export const FriendshipStatusSchema = z.enum(['pending', 'accepted', 'declined', 'blocked']);
export type FriendshipStatus = z.infer<typeof FriendshipStatusSchema>;

export const UnitsSystemSchema = z.enum(['metric', 'imperial']);
export type UnitsSystem = z.infer<typeof UnitsSystemSchema>;

export const MapStylePreferenceSchema = z.enum(['tactical_dark', 'obsidian', 'satellite_hybrid']);
export type MapStylePreference = z.infer<typeof MapStylePreferenceSchema>;

export const ThemePreferenceSchema = z.enum(['dark', 'system']);
export type ThemePreference = z.infer<typeof ThemePreferenceSchema>;

export const DevicePlatformSchema = z.enum(['web', 'ios', 'android']);
export type DevicePlatform = z.infer<typeof DevicePlatformSchema>;
