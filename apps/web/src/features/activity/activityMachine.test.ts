import { describe, expect, it } from 'vitest';
import { activityReducer, initialActivityState } from './activityMachine';

describe('activityReducer state machine', () => {
  it('transitions idle -> gps_ready -> recording -> paused -> recording -> finishing -> finished', () => {
    let state = activityReducer(initialActivityState, { type: 'GPS_LOCKED', accuracyM: 9 });
    expect(state.phase).toBe('gps_ready');

    state = activityReducer(state, {
      type: 'START_RECORDING',
      activityId: 'act-1',
      clientActivityId: 'cid-1',
      startedAt: '2026-12-15T06:00:00Z',
    });
    expect(state.phase).toBe('recording');

    state = activityReducer(state, {
      type: 'ADD_POINT',
      point: {
        seq: 0,
        recordedAt: '2026-12-15T06:00:05Z',
        lat: 12.97,
        lng: 77.59,
        accuracyM: 8,
      },
      distanceDeltaM: 120,
    });
    expect(state.points).toHaveLength(1);
    expect(state.distanceM).toBe(120);

    state = activityReducer(state, { type: 'PAUSE' });
    expect(state.phase).toBe('paused');

    state = activityReducer(state, { type: 'RESUME' });
    expect(state.phase).toBe('recording');

    state = activityReducer(state, { type: 'BEGIN_FINISH' });
    expect(state.phase).toBe('finishing');

    state = activityReducer(state, {
      type: 'FINISH_SUCCESS',
      result: {
        id: 'act-1',
        clientActivityId: 'cid-1',
        userId: 'u1',
        type: 'run',
        status: 'finished',
        startedAt: '2026-12-15T06:00:00Z',
        endedAt: '2026-12-15T06:10:00Z',
        distanceM: 120,
        durationS: 600,
        avgPaceSecPerKm: 300,
        avgSpeedMps: 3.3,
        visibility: 'public',
        isSynced: true,
        trustScore: 0.99,
        routeGeoJson: null,
      },
    });
    expect(state.phase).toBe('finished');
    expect(state.finishedResult?.id).toBe('act-1');
  });

  it('tracks active wall-clock duration across pause/resume without MARK_UPLOADED resetting time', () => {
    let state = activityReducer(initialActivityState, {
      type: 'GPS_LOCKED',
      accuracyM: 8,
      location: [76.382, 27.988],
    });
    expect(state.initialLocation).toEqual([76.382, 27.988]);

    state = activityReducer(state, {
      type: 'START_RECORDING',
      activityId: 'act-2',
      clientActivityId: 'cid-2',
      startedAt: '2026-12-16T06:00:00Z',
    });
    const t0 = state.activeSegmentStartedMs!;

    state = activityReducer(state, { type: 'TICK_SECOND', nowMs: t0 + 12_000 });
    expect(state.durationS).toBe(12);

    // Server returning 0s before movement must not reset local stopwatch
    state = activityReducer(state, {
      type: 'MARK_UPLOADED',
      seqMax: 0,
      serverDistanceM: 0,
      serverDurationS: 0,
    });
    expect(state.durationS).toBe(12);

    // Pause for 30s -> active duration stays 12s
    state = activityReducer(state, { type: 'PAUSE', nowMs: t0 + 15_000 });
    expect(state.durationS).toBe(15);

    state = activityReducer(state, { type: 'RESUME', nowMs: t0 + 45_000 });
    state = activityReducer(state, { type: 'TICK_SECOND', nowMs: t0 + 55_000 });
    expect(state.durationS).toBe(25);
  });
});
