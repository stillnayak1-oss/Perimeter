import type { UnitsSystem } from '@perimeter/shared';

export function formatArea(areaM2: number, units: UnitsSystem = 'metric'): string {
  if (!Number.isFinite(areaM2) || areaM2 <= 0) {
    return units === 'imperial' ? '0.00 mi²' : '0 m²';
  }
  if (units === 'imperial') {
    const sqMiles = areaM2 / 2_589_988.11;
    if (sqMiles >= 0.1) return `${sqMiles.toFixed(2)} mi²`;
    const acres = areaM2 / 4046.86;
    return `${acres.toFixed(1)} ac`;
  }
  if (areaM2 >= 1_000_000) {
    return `${(areaM2 / 1_000_000).toFixed(2)} km²`;
  }
  if (areaM2 >= 10_000) {
    return `${(areaM2 / 1_000_000).toFixed(3)} km²`;
  }
  return `${Math.round(areaM2).toLocaleString()} m²`;
}

export function formatDistance(distanceM: number, units: UnitsSystem = 'metric'): string {
  if (!Number.isFinite(distanceM) || distanceM <= 0) {
    return units === 'imperial' ? '0 ft' : '0 m';
  }
  if (units === 'imperial') {
    const miles = distanceM / 1609.344;
    if (distanceM < 160) {
      return `${Math.round(distanceM * 3.28084)} ft`;
    }
    return `${miles.toFixed(2)} mi`;
  }
  if (distanceM < 1000) {
    return `${Math.round(distanceM)} m`;
  }
  return `${(distanceM / 1000).toFixed(2)} km`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatPace(secPerKm: number | null | undefined, units: UnitsSystem = 'metric'): string {
  if (!secPerKm || !Number.isFinite(secPerKm) || secPerKm <= 0) {
    return units === 'imperial' ? '--:-- /mi' : '--:-- /km';
  }
  const adjusted = units === 'imperial' ? secPerKm * 1.60934 : secPerKm;
  const mins = Math.floor(adjusted / 60);
  const secs = Math.round(adjusted % 60);
  const unitLabel = units === 'imperial' ? '/mi' : '/km';
  return `${mins}:${String(secs).padStart(2, '0')} ${unitLabel}`;
}
