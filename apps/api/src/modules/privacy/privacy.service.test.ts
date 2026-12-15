import { describe, expect, it } from 'vitest';
import { PrivacyPolicyService } from './privacy.service.js';

describe('PrivacyPolicyService', () => {
  const service = new PrivacyPolicyService(200, 3);

  const baseSettings = {
    profileVisibility: 'friends' as const,
    territoryVisibility: 'public' as const,
    activityVisibility: 'friends' as const,
    liveLocationMode: 'during_activity' as const,
  };

  it('allows owner to view everything regardless of privacy level', () => {
    const ctx = {
      viewerId: 'u1',
      targetId: 'u1',
      friendshipStatus: null,
      isBlockedEitherWay: false,
    };
    const privateSettings = {
      profileVisibility: 'private' as const,
      territoryVisibility: 'private' as const,
      activityVisibility: 'private' as const,
      liveLocationMode: 'off' as const,
    };
    expect(service.canViewProfile(ctx, privateSettings)).toBe(true);
    expect(service.canViewTerritory(ctx, privateSettings)).toBe(true);
    expect(service.canViewActivity(ctx, 'private', 'private')).toBe(true);
    expect(service.canViewLiveLocation(ctx, 'off', false)).toBe(true);
  });

  it('blocks all visibility when users are blocked in either direction', () => {
    const ctx = {
      viewerId: 'u2',
      targetId: 'u1',
      friendshipStatus: 'accepted' as const,
      isBlockedEitherWay: true,
    };
    expect(service.canViewProfile(ctx, { ...baseSettings, profileVisibility: 'public' })).toBe(false);
    expect(service.canViewTerritory(ctx, baseSettings)).toBe(false);
    expect(service.canViewActivity(ctx, 'public', 'public')).toBe(false);
    expect(service.canViewLiveLocation(ctx, 'friends', true)).toBe(false);
  });

  it('enforces friends-only and private visibility rules accurately', () => {
    const strangerCtx = {
      viewerId: 'u2',
      targetId: 'u1',
      friendshipStatus: 'pending' as const,
      isBlockedEitherWay: false,
    };
    const friendCtx = {
      viewerId: 'u2',
      targetId: 'u1',
      friendshipStatus: 'accepted' as const,
      isBlockedEitherWay: false,
    };

    expect(service.canViewProfile(strangerCtx, baseSettings)).toBe(false);
    expect(service.canViewProfile(friendCtx, baseSettings)).toBe(true);
    expect(service.canViewActivity(friendCtx, 'public', 'friends')).toBe(true);
    expect(service.canViewActivity(friendCtx, 'private', 'public')).toBe(false);
  });

  it('enforces live location modes (off, friends, during_activity)', () => {
    const strangerCtx = {
      viewerId: 'u2',
      targetId: 'u1',
      friendshipStatus: null,
      isBlockedEitherWay: false,
    };
    const friendCtx = { ...strangerCtx, friendshipStatus: 'accepted' as const };

    expect(service.canViewLiveLocation(friendCtx, 'off', true)).toBe(false);
    expect(service.canViewLiveLocation(strangerCtx, 'friends', true)).toBe(false);
    expect(service.canViewLiveLocation(friendCtx, 'friends', false)).toBe(true);
    expect(service.canViewLiveLocation(strangerCtx, 'during_activity', false)).toBe(false);
    expect(service.canViewLiveLocation(strangerCtx, 'during_activity', true)).toBe(true);
  });

  it('coarsens coordinates to ~110m precision', () => {
    const coarsened = service.coarsenCoordinates(12.9715987, 77.5945627);
    expect(coarsened).toEqual({ lat: 12.972, lng: 77.595 });
  });

  it('trims first and last 200m of routes for non-owners so home locations never leak', () => {
    // 10 points spaced ~100m apart along latitude (0.0009 deg ~ 100m)
    const coords: Array<[number, number]> = Array.from({ length: 10 }, (_, i) => [
      77.5946,
      12.97 + i * 0.0009,
    ]);

    const ownerRoute = service.trimRouteCoordinates(coords, true);
    expect(ownerRoute).toHaveLength(10);

    const publicRoute = service.trimRouteCoordinates(coords, false);
    expect(publicRoute).not.toBeNull();
    expect(publicRoute!.length).toBeLessThan(coords.length);
    expect(publicRoute![0]).not.toEqual(coords[0]);
    expect(publicRoute![publicRoute!.length - 1]).not.toEqual(coords[coords.length - 1]);

    // Too short route (< 400m) is completely hidden from non-owners
    const shortCoords: Array<[number, number]> = [
      [77.5946, 12.97],
      [77.5946, 12.971],
    ];
    expect(service.trimRouteCoordinates(shortCoords, false)).toBeNull();
  });
});
