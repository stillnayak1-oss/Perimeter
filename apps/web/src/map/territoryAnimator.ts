import type { GeoJsonGeometry } from '@perimeter/shared';
import { prefersReducedMotion } from '@/design-system';

export function animateTerritoryTransition(params: {
  fromCoords: Array<[number, number]>;
  toCoords: Array<[number, number]>;
  durationMs?: number;
  onFrame: (geometry: GeoJsonGeometry) => void;
  onComplete?: () => void;
}): () => void {
  const duration = prefersReducedMotion() ? 0 : (params.durationMs ?? 700);
  if (duration <= 0 || params.fromCoords.length === 0 || params.toCoords.length === 0) {
    params.onFrame({ type: 'MultiPolygon', coordinates: [[params.toCoords]] });
    params.onComplete?.();
    return () => {};
  }

  let rafId = 0;
  const start = performance.now();
  const maxLen = Math.max(params.fromCoords.length, params.toCoords.length);

  const sampleAt = (ring: Array<[number, number]>, idx: number): [number, number] => {
    const mapped = Math.min(
      ring.length - 1,
      Math.floor((idx / Math.max(1, maxLen - 1)) * (ring.length - 1)),
    );
    return ring[mapped]!;
  };

  const step = (now: number) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - (1 - t) ** 3;
    const interpolated: Array<[number, number]> = [];

    for (let i = 0; i < maxLen; i++) {
      const a = sampleAt(params.fromCoords, i);
      const b = sampleAt(params.toCoords, i);
      interpolated.push([a[0] + (b[0] - a[0]) * eased, a[1] + (b[1] - a[1]) * eased]);
    }

    params.onFrame({ type: 'MultiPolygon', coordinates: [[interpolated]] });

    if (t < 1) {
      rafId = requestAnimationFrame(step);
    } else {
      params.onComplete?.();
    }
  };

  rafId = requestAnimationFrame(step);
  return () => cancelAnimationFrame(rafId);
}
