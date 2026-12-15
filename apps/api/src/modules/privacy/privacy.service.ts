import type {
  FriendshipStatus,
  LiveLocationMode,
  VisibilityLevel,
} from '@perimeter/shared';
import { territoryConfig } from '../../config/territory.config.js';

export interface PrivacyContext {
  viewerId: string | null;
  targetId: string;
  friendshipStatus: FriendshipStatus | null;
  isBlockedEitherWay: boolean;
}

export interface PrivacySettingsSnapshot {
  profileVisibility: VisibilityLevel;
  territoryVisibility: VisibilityLevel;
  activityVisibility: VisibilityLevel;
  liveLocationMode: LiveLocationMode;
}

/**
 * Single source of truth for privacy & safety checks on every read path.
 */
export class PrivacyPolicyService {
  private readonly startEndTrimM: number;
  private readonly coordPrecision: number;

  constructor(
    startEndTrimM: number = territoryConfig.START_END_TRIM_M,
    coordPrecision: number = territoryConfig.NEARBY_PLAYER_COORD_PRECISION_DECIMALS,
  ) {
    this.startEndTrimM = startEndTrimM;
    this.coordPrecision = coordPrecision;
  }

  private canViewByLevel(level: VisibilityLevel, ctx: PrivacyContext): boolean {
    if (ctx.isBlockedEitherWay) return false;
    if (ctx.viewerId && ctx.viewerId === ctx.targetId) return true;
    if (level === 'public') return true;
    if (level === 'friends') {
      return Boolean(ctx.viewerId && ctx.friendshipStatus === 'accepted');
    }
    return false;
  }

  canViewProfile(ctx: PrivacyContext, settings: PrivacySettingsSnapshot): boolean {
    return this.canViewByLevel(settings.profileVisibility, ctx);
  }

  canViewTerritory(ctx: PrivacyContext, settings: PrivacySettingsSnapshot): boolean {
    return this.canViewByLevel(settings.territoryVisibility, ctx);
  }

  canViewActivity(
    ctx: PrivacyContext,
    activityVisibility: VisibilityLevel,
    userDefaultVisibility: VisibilityLevel,
  ): boolean {
    if (ctx.isBlockedEitherWay) return false;
    if (ctx.viewerId && ctx.viewerId === ctx.targetId) return true;
    // Strictest of activity-level visibility or user's default activity privacy
    const effective: VisibilityLevel =
      activityVisibility === 'private' || userDefaultVisibility === 'private'
        ? 'private'
        : activityVisibility === 'friends' || userDefaultVisibility === 'friends'
          ? 'friends'
          : 'public';
    return this.canViewByLevel(effective, ctx);
  }

  canViewLiveLocation(
    ctx: PrivacyContext,
    mode: LiveLocationMode,
    hasActiveActivity: boolean,
  ): boolean {
    if (ctx.isBlockedEitherWay) return false;
    if (ctx.viewerId && ctx.viewerId === ctx.targetId) return true;
    if (mode === 'off') return false;
    if (mode === 'friends') {
      return Boolean(ctx.viewerId && ctx.friendshipStatus === 'accepted');
    }
    // during_activity
    return hasActiveActivity;
  }

  coarsenCoordinates(lat: number, lng: number): { lat: number; lng: number } {
    const factor = 10 ** this.coordPrecision;
    return {
      lat: Math.round(lat * factor) / factor,
      lng: Math.round(lng * factor) / factor,
    };
  }

  /**
   * Trims `startEndTrimM` from both start and end of a coordinate array `[lng, lat][]`
   * so exact home/start/end coordinates never leak to non-owners.
   */
  trimRouteCoordinates(
    coords: Array<[number, number]>,
    viewerIsOwner: boolean,
  ): Array<[number, number]> | null {
    if (viewerIsOwner) return coords;
    if (coords.length < 2) return null;

    const cumulativeDistances: number[] = [0];
    for (let i = 1; i < coords.length; i++) {
      const prev = coords[i - 1]!;
      const curr = coords[i]!;
      const seg = haversineDistanceM(prev[1], prev[0], curr[1], curr[0]);
      cumulativeDistances.push(cumulativeDistances[i - 1]! + seg);
    }

    const totalLength = cumulativeDistances[cumulativeDistances.length - 1]!;
    if (totalLength <= this.startEndTrimM * 2) {
      return null;
    }

    const startCutoff = this.startEndTrimM;
    const endCutoff = totalLength - this.startEndTrimM;

    const trimmed: Array<[number, number]> = [];
    for (let i = 0; i < coords.length; i++) {
      const d = cumulativeDistances[i]!;
      if (d >= startCutoff && d <= endCutoff) {
        trimmed.push(coords[i]!);
      }
    }

    return trimmed.length >= 2 ? trimmed : null;
  }
}

export function haversineDistanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
