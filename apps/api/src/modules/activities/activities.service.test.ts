import { describe, expect, it, vi } from 'vitest';
import { AntiCheatService } from '../tracking/antiCheat.service.js';
import { ActivitiesService } from './activities.service.js';

describe('ActivitiesService (idempotency & offline sync)', () => {
  it('returns existing activity when starting with the same clientActivityId', async () => {
    const existingRow = {
      id: 'act-1',
      clientActivityId: '11111111-1111-4000-8000-111111111111',
      userId: 'u1',
      type: 'run',
      status: 'recording',
      startedAt: new Date('2026-12-15T06:00:00Z'),
      endedAt: null,
      distanceM: 0,
      durationS: 0,
      avgPaceSecPerKm: null,
      avgSpeedMps: null,
      visibility: 'public',
      isSynced: true,
      trustScore: 1,
    };

    const mockPrisma: any = {
      activity: {
        findUnique: vi.fn().mockResolvedValue(existingRow),
        create: vi.fn(),
      },
    };

    const service = new ActivitiesService(
      mockPrisma,
      new AntiCheatService(),
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    const res = await service.startActivity('u1', {
      clientActivityId: existingRow.clientActivityId,
      type: 'run',
    });

    expect(res.id).toBe('act-1');
    expect(mockPrisma.activity.create).not.toHaveBeenCalled();
  });

  it('marks replayed offline activities as duplicate during /activities/sync without duplicating', async () => {
    const existingFinished = {
      id: 'act-done-1',
      client_activity_id: '22222222-2222-4000-8000-222222222222',
      user_id: 'u1',
      type: 'run',
      status: 'finished',
      started_at: new Date('2026-12-15T06:00:00Z'),
      ended_at: new Date('2026-12-15T06:30:00Z'),
      distance_m: 4200,
      duration_s: 1800,
      avg_pace_s_per_km: 428,
      avg_speed_mps: 2.33,
      visibility: 'public',
      is_synced: true,
      trust_score: 0.99,
      route_geojson: null,
      default_activity_visibility: 'public',
    };

    const mockPrisma: any = {
      activity: {
        findUnique: vi.fn().mockResolvedValue({
          id: existingFinished.id,
          status: 'finished',
        }),
      },
      $queryRawUnsafe: vi.fn().mockResolvedValue([existingFinished]),
    };

    const mockUsersService: any = {
      getPrivacyRelationship: vi.fn().mockResolvedValue({
        friendshipStatus: null,
        isBlockedEitherWay: false,
      }),
    };

    const mockPrivacy: any = {
      canViewActivity: vi.fn().mockReturnValue(true),
    };

    const service = new ActivitiesService(
      mockPrisma,
      new AntiCheatService(),
      {} as any,
      {} as any,
      {} as any,
      mockPrivacy,
      mockUsersService,
    );

    const syncRes = await service.syncOfflineActivities('u1', {
      activities: [
        {
          clientActivityId: existingFinished.client_activity_id,
          type: 'run',
          startedAt: '2026-12-15T06:00:00.000Z',
          endedAt: '2026-12-15T06:30:00.000Z',
          points: [
            { seq: 0, recordedAt: '2026-12-15T06:00:00.000Z', lat: 12.97, lng: 77.59, accuracyM: 8 },
            { seq: 1, recordedAt: '2026-12-15T06:30:00.000Z', lat: 12.98, lng: 77.59, accuracyM: 8 },
          ],
        },
      ],
    });

    expect(syncRes).toHaveLength(1);
    expect(syncRes[0]!.status).toBe('duplicate');
    expect(syncRes[0]!.activity?.id).toBe('act-done-1');
  });
});
