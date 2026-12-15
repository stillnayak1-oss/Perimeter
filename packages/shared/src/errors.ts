export const ErrorCodes = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  TOKEN_REUSED: 'TOKEN_REUSED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  GPS_SIGNAL_LOST: 'GPS_SIGNAL_LOST',
  SYNC_PAUSED: 'SYNC_PAUSED',
  MAP_UNAVAILABLE: 'MAP_UNAVAILABLE',
  TERRITORY_PROTECTED: 'TERRITORY_PROTECTED',
  FRIENDLY_FIRE_DISABLED: 'FRIENDLY_FIRE_DISABLED',
  CAPTURE_NOT_AVAILABLE: 'CAPTURE_NOT_AVAILABLE',
  ACTIVITY_INVALID_STATE: 'ACTIVITY_INVALID_STATE',
  ACTIVITY_FLAGGED: 'ACTIVITY_FLAGGED',
  USER_BLOCKED: 'USER_BLOCKED',
  STORAGE_UNAVAILABLE: 'STORAGE_UNAVAILABLE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance?: string;
  code: ErrorCode;
  requestId?: string;
  errors?: Array<{ field: string; message: string }>;
}

export const ERROR_CODE_FRIENDLY_MESSAGES: Record<ErrorCode, string> = {
  VALIDATION_ERROR: 'Please check the highlighted fields and try again.',
  UNAUTHORIZED: 'Please sign in to continue.',
  INVALID_CREDENTIALS: 'Email/username or password did not match.',
  TOKEN_EXPIRED: 'Your session expired. Refreshing credentials...',
  TOKEN_REUSED: 'Security check: please sign in again.',
  FORBIDDEN: 'You do not have access to this resource.',
  NOT_FOUND: 'We could not find what you were looking for.',
  CONFLICT: 'This action conflicts with the latest state.',
  RATE_LIMITED: 'Too many requests. Give it a moment and retry.',
  GPS_SIGNAL_LOST: 'GPS signal is weak. Move to open sky to continue tracking.',
  SYNC_PAUSED: 'Sync is paused offline. Your points are safely queued locally.',
  MAP_UNAVAILABLE: 'Map data is temporarily unavailable. Showing cached view.',
  TERRITORY_PROTECTED: 'This territory is currently shielded and cannot be captured.',
  FRIENDLY_FIRE_DISABLED: 'Friendly territories cannot be attacked while friendly fire is off.',
  CAPTURE_NOT_AVAILABLE: 'Move inside an eligible opponent territory to begin capture.',
  ACTIVITY_INVALID_STATE: 'This activity cannot perform that action in its current state.',
  ACTIVITY_FLAGGED: 'Activity under review — metrics recorded while verification completes.',
  USER_BLOCKED: 'Interaction unavailable due to privacy settings.',
  STORAGE_UNAVAILABLE: 'Media upload service is temporarily unavailable.',
  INTERNAL_ERROR: 'Something went wrong on our side. Please retry shortly.',
};
