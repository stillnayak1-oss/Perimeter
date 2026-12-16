import type { GeoJsonGeometry, TerritoryOwnershipClass } from '@perimeter/shared';
import { useMemo } from 'react';
import { cn } from '@/lib/a11y';

export interface TerritoryMiniMapProps {
  geometry?: GeoJsonGeometry | null;
  route?: GeoJsonGeometry | null;
  ownershipClass?: TerritoryOwnershipClass;
  label?: string;
  className?: string;
}

const classStroke: Record<TerritoryOwnershipClass, string> = {
  own: '#10b981',
  opponent: '#f97316',
  neutral: '#64748b',
  under_attack: '#ef4444',
  capturing: '#f59e0b',
  captured: '#22d3ee',
  protected: '#60a5fa',
};

const classFill: Record<TerritoryOwnershipClass, string> = {
  own: 'rgba(16, 185, 129, 0.28)',
  opponent: 'rgba(249, 115, 22, 0.25)',
  neutral: 'rgba(100, 116, 139, 0.25)',
  under_attack: 'rgba(239, 68, 68, 0.3)',
  capturing: 'rgba(245, 158, 11, 0.3)',
  captured: 'rgba(34, 211, 238, 0.3)',
  protected: 'rgba(96, 165, 250, 0.26)',
};

function extractRings(geom?: GeoJsonGeometry | null): number[][][] {
  if (!geom) return [];
  if (geom.type === 'Polygon') {
    const coords = geom.coordinates as number[][][];
    return [coords[0] ?? []];
  }
  if (geom.type === 'MultiPolygon') {
    const coords = geom.coordinates as number[][][][];
    return coords.map((p) => p[0] ?? []);
  }
  if (geom.type === 'LineString') {
    const coords = geom.coordinates as number[][];
    return [coords];
  }
  return [];
}

export function TerritoryMiniMap({
  geometry,
  route,
  ownershipClass = 'own',
  label,
  className,
}: TerritoryMiniMapProps) {
  const { polygonPaths, routePath } = useMemo(() => {
    const polyRings = extractRings(geometry);
    const routeRings = extractRings(route);
    const allPts = [...polyRings.flat(), ...routeRings.flat()];

    if (allPts.length === 0) {
      return {
        polygonPaths: ['M 24 22 L 66 16 L 82 42 L 60 66 L 20 56 Z'],
        routePath: '',
      };
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of allPts) {
      const x = pt[0] ?? 0;
      const y = pt[1] ?? 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }

    const spanX = Math.max(maxX - minX, 0.0005);
    const spanY = Math.max(maxY - minY, 0.0005);
    const pad = 10;
    const w = 100 - pad * 2;
    const h = 80 - pad * 2;
    const scale = Math.min(w / spanX, h / spanY);
    const offsetX = (100 - spanX * scale) / 2;
    const offsetY = (80 - spanY * scale) / 2;

    const project = (pt: number[]) => {
      const px = offsetX + ((pt[0] ?? 0) - minX) * scale;
      const py = 80 - (offsetY + ((pt[1] ?? 0) - minY) * scale);
      return `${px.toFixed(1)} ${py.toFixed(1)}`;
    };

    const pPaths = polyRings
      .filter((r) => r.length >= 3)
      .map((ring) => `M ${ring.map(project).join(' L ')} Z`);

    const rPath =
      routeRings[0] && routeRings[0].length >= 2
        ? `M ${routeRings[0].map(project).join(' L ')}`
        : '';

    return { polygonPaths: pPaths, routePath: rPath };
  }, [geometry, route]);

  const stroke = classStroke[ownershipClass];
  const fill = classFill[ownershipClass];

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-lg border border-border-subtle bg-bg-canvas',
        className,
      )}
    >
      <svg
        viewBox="0 0 100 80"
        role="img"
        aria-label={label ?? 'Territory silhouette preview'}
        className="h-full w-full"
      >
        <defs>
          <pattern id="mini-grid" width="12" height="12" patternUnits="userSpaceOnUse">
            <path
              d="M 12 0 L 0 0 0 12"
              fill="none"
              stroke="rgba(148, 163, 184, 0.09)"
              strokeWidth="0.6"
            />
          </pattern>
        </defs>
        <rect width="100" height="80" fill="url(#mini-grid)" />
        {polygonPaths.map((d, idx) => (
          <path
            key={idx}
            d={d}
            fill={fill}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeDasharray={ownershipClass === 'opponent' ? '4 2' : undefined}
          />
        ))}
        {routePath && (
          <path
            d={routePath}
            fill="none"
            stroke="#22d3ee"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
    </div>
  );
}
