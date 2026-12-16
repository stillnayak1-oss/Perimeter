import type { ActivityDto, ActivityType, GpsPointInput } from '@perimeter/shared';

export type ActivityPhase =
  | 'idle'
  | 'gps_ready'
  | 'recording'
  | 'paused'
  | 'finishing'
  | 'finished';

export interface ActivityMachineState {
  phase: ActivityPhase;
  activityType: ActivityType;
  activityId: string | null;
  clientActivityId: string | null;
  startedAt: string | null;
  activeSegmentStartedMs: number | null;
  accumulatedActiveMs: number;
  initialLocation: [number, number] | null;
  points: GpsPointInput[];
  lastUploadedSeq: number;
  distanceM: number;
  durationS: number;
  gpsAccuracyM: number | null;
  finishedResult: ActivityDto | null;
  error: string | null;
}

export type ActivityMachineAction =
  | { type: 'SET_TYPE'; activityType: ActivityType }
  | { type: 'GPS_LOCKED'; accuracyM: number; location?: [number, number] }
  | { type: 'START_RECORDING'; activityId: string; clientActivityId: string; startedAt: string }
  | { type: 'ADD_POINT'; point: GpsPointInput; distanceDeltaM: number }
  | { type: 'MARK_UPLOADED'; seqMax: number; serverDistanceM?: number; serverDurationS?: number }
  | { type: 'TICK_SECOND'; nowMs?: number }
  | { type: 'PAUSE'; nowMs?: number }
  | { type: 'RESUME'; nowMs?: number }
  | { type: 'BEGIN_FINISH'; nowMs?: number }
  | { type: 'FINISH_SUCCESS'; result: ActivityDto }
  | { type: 'FINISH_ERROR'; message: string }
  | { type: 'RESET' };

export const initialActivityState: ActivityMachineState = {
  phase: 'idle',
  activityType: 'run',
  activityId: null,
  clientActivityId: null,
  startedAt: null,
  activeSegmentStartedMs: null,
  accumulatedActiveMs: 0,
  initialLocation: null,
  points: [],
  lastUploadedSeq: -1,
  distanceM: 0,
  durationS: 0,
  gpsAccuracyM: null,
  finishedResult: null,
  error: null,
};

function computeDurationSeconds(
  accumulatedActiveMs: number,
  activeSegmentStartedMs: number | null,
  nowMs: number,
): number {
  const activeMs =
    activeSegmentStartedMs !== null ? Math.max(0, nowMs - activeSegmentStartedMs) : 0;
  return Math.max(0, Math.floor((accumulatedActiveMs + activeMs) / 1000));
}

export function activityReducer(
  state: ActivityMachineState,
  action: ActivityMachineAction,
): ActivityMachineState {
  switch (action.type) {
    case 'SET_TYPE':
      if (state.phase !== 'idle' && state.phase !== 'gps_ready') return state;
      return { ...state, activityType: action.activityType };

    case 'GPS_LOCKED':
      return {
        ...state,
        gpsAccuracyM: action.accuracyM,
        ...(action.location ? { initialLocation: action.location } : {}),
        phase: state.phase === 'idle' ? 'gps_ready' : state.phase,
      };

    case 'START_RECORDING': {
      if (state.phase !== 'idle' && state.phase !== 'gps_ready') return state;
      const nowMs = Date.now();
      return {
        ...state,
        phase: 'recording',
        activityId: action.activityId,
        clientActivityId: action.clientActivityId,
        startedAt: action.startedAt,
        activeSegmentStartedMs: nowMs,
        accumulatedActiveMs: 0,
        points: [],
        lastUploadedSeq: -1,
        distanceM: 0,
        durationS: 0,
        finishedResult: null,
        error: null,
      };
    }

    case 'ADD_POINT':
      if (state.phase !== 'recording') return state;
      return {
        ...state,
        points: [...state.points, action.point],
        distanceM: Math.round((state.distanceM + action.distanceDeltaM) * 100) / 100,
        gpsAccuracyM: action.point.accuracyM,
      };

    case 'MARK_UPLOADED':
      return {
        ...state,
        lastUploadedSeq: Math.max(state.lastUploadedSeq, action.seqMax),
        ...(action.serverDistanceM !== undefined
          ? { distanceM: Math.max(state.distanceM, action.serverDistanceM) }
          : {}),
      };

    case 'TICK_SECOND': {
      if (state.phase !== 'recording') return state;
      const nowMs = action.nowMs ?? Date.now();
      return {
        ...state,
        durationS: computeDurationSeconds(
          state.accumulatedActiveMs,
          state.activeSegmentStartedMs,
          nowMs,
        ),
      };
    }

    case 'PAUSE': {
      if (state.phase !== 'recording') return state;
      const nowMs = action.nowMs ?? Date.now();
      const segmentMs =
        state.activeSegmentStartedMs !== null
          ? Math.max(0, nowMs - state.activeSegmentStartedMs)
          : 0;
      const accumulatedActiveMs = state.accumulatedActiveMs + segmentMs;
      return {
        ...state,
        phase: 'paused',
        accumulatedActiveMs,
        activeSegmentStartedMs: null,
        durationS: Math.floor(accumulatedActiveMs / 1000),
      };
    }

    case 'RESUME':
      return state.phase === 'paused'
        ? {
            ...state,
            phase: 'recording',
            activeSegmentStartedMs: action.nowMs ?? Date.now(),
          }
        : state;

    case 'BEGIN_FINISH': {
      if (state.phase !== 'recording' && state.phase !== 'paused') return state;
      const nowMs = action.nowMs ?? Date.now();
      const segmentMs =
        state.phase === 'recording' && state.activeSegmentStartedMs !== null
          ? Math.max(0, nowMs - state.activeSegmentStartedMs)
          : 0;
      const accumulatedActiveMs = state.accumulatedActiveMs + segmentMs;
      return {
        ...state,
        phase: 'finishing',
        accumulatedActiveMs,
        activeSegmentStartedMs: null,
        durationS: Math.floor(accumulatedActiveMs / 1000),
        error: null,
      };
    }

    case 'FINISH_SUCCESS':
      return {
        ...state,
        phase: 'finished',
        finishedResult: action.result,
      };

    case 'FINISH_ERROR':
      return {
        ...state,
        phase: 'paused',
        error: action.message,
      };

    case 'RESET':
      return initialActivityState;
  }
}
