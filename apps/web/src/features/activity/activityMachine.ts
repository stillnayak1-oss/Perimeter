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
  | { type: 'GPS_LOCKED'; accuracyM: number }
  | { type: 'START_RECORDING'; activityId: string; clientActivityId: string; startedAt: string }
  | { type: 'ADD_POINT'; point: GpsPointInput; distanceDeltaM: number }
  | { type: 'MARK_UPLOADED'; seqMax: number; serverDistanceM?: number; serverDurationS?: number }
  | { type: 'TICK_SECOND' }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'BEGIN_FINISH' }
  | { type: 'FINISH_SUCCESS'; result: ActivityDto }
  | { type: 'FINISH_ERROR'; message: string }
  | { type: 'RESET' };

export const initialActivityState: ActivityMachineState = {
  phase: 'idle',
  activityType: 'run',
  activityId: null,
  clientActivityId: null,
  startedAt: null,
  points: [],
  lastUploadedSeq: -1,
  distanceM: 0,
  durationS: 0,
  gpsAccuracyM: null,
  finishedResult: null,
  error: null,
};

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
        phase: state.phase === 'idle' ? 'gps_ready' : state.phase,
      };

    case 'START_RECORDING':
      if (state.phase !== 'idle' && state.phase !== 'gps_ready') return state;
      return {
        ...state,
        phase: 'recording',
        activityId: action.activityId,
        clientActivityId: action.clientActivityId,
        startedAt: action.startedAt,
        points: [],
        lastUploadedSeq: -1,
        distanceM: 0,
        durationS: 0,
        finishedResult: null,
        error: null,
      };

    case 'ADD_POINT':
      if (state.phase !== 'recording') return state;
      return {
        ...state,
        points: [...state.points, action.point],
        distanceM: state.distanceM + action.distanceDeltaM,
        gpsAccuracyM: action.point.accuracyM,
      };

    case 'MARK_UPLOADED':
      return {
        ...state,
        lastUploadedSeq: Math.max(state.lastUploadedSeq, action.seqMax),
        ...(action.serverDistanceM !== undefined ? { distanceM: action.serverDistanceM } : {}),
        ...(action.serverDurationS !== undefined ? { durationS: action.serverDurationS } : {}),
      };

    case 'TICK_SECOND':
      if (state.phase !== 'recording') return state;
      return { ...state, durationS: state.durationS + 1 };

    case 'PAUSE':
      return state.phase === 'recording' ? { ...state, phase: 'paused' } : state;

    case 'RESUME':
      return state.phase === 'paused' ? { ...state, phase: 'recording' } : state;

    case 'BEGIN_FINISH':
      if (state.phase !== 'recording' && state.phase !== 'paused') return state;
      return { ...state, phase: 'finishing', error: null };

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
