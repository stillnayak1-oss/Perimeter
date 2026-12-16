import type { ActivityType, GpsPointInput } from '@perimeter/shared';

const LAST_LOCATION_KEY = 'perimeter_last_location_v1';

export type GpsErrorKind = 'denied' | 'unavailable' | 'timeout' | 'unsupported';

export interface GpsErrorInfo {
  kind: GpsErrorKind;
  message: string;
}

/**
 * Computes spherical Haversine distance between two WGS84 coordinates in meters.
 */
export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Builds a `minLng,minLat,maxLng,maxLat` bbox string centered on `[lng, lat]`.
 */
export function bboxAround(lng: number, lat: number, deltaDeg = 0.045): string {
  const minLng = Math.max(-180, lng - deltaDeg);
  const minLat = Math.max(-85, lat - deltaDeg);
  const maxLng = Math.min(180, lng + deltaDeg);
  const maxLat = Math.min(85, lat + deltaDeg);
  return `${minLng.toFixed(5)},${minLat.toFixed(5)},${maxLng.toFixed(5)},${maxLat.toFixed(5)}`;
}

export function getSavedLocation(): [number, number] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LAST_LOCATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === 'number' &&
      typeof parsed[1] === 'number' &&
      Number.isFinite(parsed[0]) &&
      Number.isFinite(parsed[1])
    ) {
      return [parsed[0], parsed[1]];
    }
    return null;
  } catch {
    return null;
  }
}

export function saveLocation(coords: [number, number]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_LOCATION_KEY, JSON.stringify(coords));
  } catch {
    // Ignore storage quota errors
  }
}

export function classifyGeolocationError(err: { code?: number; message?: string }): GpsErrorInfo {
  if (err.code === 1) {
    return {
      kind: 'denied',
      message:
        'Location permission blocked. Allow Location in your browser/site settings, then tap Retry GPS.',
    };
  }
  if (err.code === 3) {
    return {
      kind: 'timeout',
      message: 'GPS signal timed out. Step outdoors or enable High Accuracy Location, then retry.',
    };
  }
  return {
    kind: 'unavailable',
    message: 'GPS signal unavailable. Turn on device Location/GPS and tap Retry GPS.',
  };
}

export async function checkLocationPermission(): Promise<'granted' | 'prompt' | 'denied' | 'unknown'> {
  if (typeof navigator === 'undefined' || !('permissions' in navigator)) return 'unknown';
  try {
    const res = await navigator.permissions.query({ name: 'geolocation' });
    return res.state;
  } catch {
    return 'unknown';
  }
}

export function getCurrentPositionWithFallback(
  highAccuracyTimeoutMs = 10_000,
): Promise<GeolocationPosition> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return Promise.reject({ code: 2, message: 'Geolocation unsupported' });
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      resolve,
      (err) => {
        if (err.code === 1) {
          reject(err);
          return;
        }
        // Fallback to balanced/network accuracy when high accuracy times out indoors
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: highAccuracyTimeoutMs,
          maximumAge: 30_000,
        });
      },
      {
        enableHighAccuracy: true,
        timeout: highAccuracyTimeoutMs,
        maximumAge: 5_000,
      },
    );
  });
}

export function sanitizeGpsPoint(params: {
  seq: number;
  lat: number;
  lng: number;
  accuracy?: number | null;
  speed?: number | null;
  altitude?: number | null;
  timestampMs?: number | null;
  minTimestampMs?: number;
}): GpsPointInput | null {
  const { lat, lng } = params;
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }

  const rawTs =
    typeof params.timestampMs === 'number' && Number.isFinite(params.timestampMs) && params.timestampMs > 0
      ? Math.round(params.timestampMs)
      : Date.now();
  const monotonicTs =
    typeof params.minTimestampMs === 'number' && Number.isFinite(params.minTimestampMs)
      ? Math.max(rawTs, params.minTimestampMs + 1)
      : rawTs;

  const accuracyM =
    typeof params.accuracy === 'number' && Number.isFinite(params.accuracy)
      ? Math.min(5000, Math.max(1, Math.round(params.accuracy)))
      : 12;

  const speedMps =
    typeof params.speed === 'number' &&
    Number.isFinite(params.speed) &&
    params.speed >= 0 &&
    params.speed <= 200
      ? Math.round(params.speed * 100) / 100
      : undefined;

  const altitudeM =
    typeof params.altitude === 'number' &&
    Number.isFinite(params.altitude) &&
    params.altitude >= -500 &&
    params.altitude <= 10_000
      ? Math.round(params.altitude * 10) / 10
      : undefined;

  return {
    seq: Math.max(0, Math.floor(params.seq)),
    recordedAt: new Date(monotonicTs).toISOString(),
    lat,
    lng,
    accuracyM,
    ...(speedMps !== undefined ? { speedMps } : {}),
    ...(altitudeM !== undefined ? { altitudeM } : {}),
  };
}

const MODE_MOVEMENT_CONFIG: Record<
  ActivityType,
  { minMeters: number; maxMeters: number; accuracyFactor: number; speedFloor: number; maxJumpSpeedMps: number }
> = {
  walk: { minMeters: 1.5, maxMeters: 4.5, accuracyFactor: 0.22, speedFloor: 0.4, maxJumpSpeedMps: 6.5 },
  run: { minMeters: 2.0, maxMeters: 5.0, accuracyFactor: 0.22, speedFloor: 0.8, maxJumpSpeedMps: 12.0 },
  ride: { minMeters: 2.5, maxMeters: 6.5, accuracyFactor: 0.25, speedFloor: 1.5, maxJumpSpeedMps: 38.0 },
};

export function evaluateGpsMovement(
  prev: GpsPointInput,
  next: GpsPointInput,
  activityType: ActivityType,
): { accepted: boolean; deltaM: number; reason?: string } {
  const cfg = MODE_MOVEMENT_CONFIG[activityType];

  // Ignore coarse network jumps once a reliable GPS fix exists
  if (next.accuracyM > 85 && prev.accuracyM <= 45) {
    return { accepted: false, deltaM: 0, reason: 'coarse_jump' };
  }

  const deltaM = haversineMeters(prev.lat, prev.lng, next.lat, next.lng);
  const dtSec = Math.max(0.25, (Date.parse(next.recordedAt) - Date.parse(prev.recordedAt)) / 1000);
  const impliedSpeedMps = deltaM / dtSec;

  // Reject impossible single-step GPS teleport glitches
  if (dtSec <= 12 && impliedSpeedMps > cfg.maxJumpSpeedMps) {
    return { accepted: false, deltaM: 0, reason: 'teleport_spike' };
  }

  const minMoveM = Math.max(cfg.minMeters, Math.min(cfg.maxMeters, next.accuracyM * cfg.accuracyFactor));
  const hasRealSpeed = next.speedMps !== undefined && next.speedMps >= cfg.speedFloor;

  if (deltaM < minMoveM && !(hasRealSpeed && deltaM >= 1.2)) {
    return { accepted: false, deltaM: 0, reason: 'stationary_jitter' };
  }

  return { accepted: true, deltaM };
}
