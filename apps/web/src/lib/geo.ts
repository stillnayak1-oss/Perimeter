const LAST_LOCATION_KEY = 'perimeter_last_location_v1';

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
