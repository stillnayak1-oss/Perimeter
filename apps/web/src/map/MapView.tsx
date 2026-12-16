import type {
  GeoJsonGeometry,
  NearbyPlayerDto,
  TerritoryFeatureCollection,
  TerritoryFeatureProperties,
  TerritoryOwnershipClass,
} from '@perimeter/shared';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatArea } from '@/lib/formatters';
import {
  LOCATION_SOURCE_ID,
  PLAYERS_SOURCE_ID,
  ROUTE_SOURCE_ID,
  TERRITORY_SOURCE_ID,
  activeRouteLayer,
  currentLocationCoreLayer,
  currentLocationHaloLayer,
  nearbyPlayersLayer,
  territoryFillLayer,
  territoryLabelLayer,
  territoryOutlineAlertLayer,
  territoryOutlineDashedLayer,
  territoryOutlineOwnLayer,
} from './layers/territoryLayers';

export interface MapViewProps {
  territories: TerritoryFeatureCollection;
  nearbyPlayers?: NearbyPlayerDto[];
  activeRoute?: GeoJsonGeometry | null;
  currentLocation?: [number, number] | null;
  showTerritories?: boolean;
  showPlayers?: boolean;
  showRoute?: boolean;
  mapStyle?: 'tactical_dark' | 'obsidian' | 'satellite_hybrid';
  center?: [number, number];
  zoom?: number;
  onViewportChange?: (bbox: string, zoom: number) => void;
  onSelectTerritory?: (territory: TerritoryFeatureProperties) => void;
  onSelectPlayer?: (player: NearbyPlayerDto) => void;
  mapRefOut?: React.MutableRefObject<maplibregl.Map | null>;
}

const DEFAULT_STYLE =
  import.meta.env.VITE_MAP_STYLE_URL ||
  'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

function resolveMapStyleUrl(preset?: 'tactical_dark' | 'obsidian' | 'satellite_hybrid'): string {
  if (preset === 'obsidian') {
    return (
      import.meta.env.VITE_MAP_STYLE_OBSIDIAN_URL ||
      'https://basemaps.cartocdn.com/gl/dark-matter-nolabels-gl-style/style.json'
    );
  }
  if (preset === 'satellite_hybrid') {
    return (
      import.meta.env.VITE_MAP_STYLE_SATELLITE_URL ||
      'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json'
    );
  }
  return DEFAULT_STYLE;
}

const SVG_COLORS: Record<TerritoryOwnershipClass, { fill: string; stroke: string }> = {
  own: { fill: 'rgba(16, 185, 129, 0.28)', stroke: '#10b981' },
  opponent: { fill: 'rgba(249, 115, 22, 0.22)', stroke: '#f97316' },
  neutral: { fill: 'rgba(100, 116, 139, 0.24)', stroke: '#64748b' },
  under_attack: { fill: 'rgba(239, 68, 68, 0.32)', stroke: '#ef4444' },
  capturing: { fill: 'rgba(245, 158, 11, 0.30)', stroke: '#f59e0b' },
  captured: { fill: 'rgba(34, 211, 238, 0.28)', stroke: '#22d3ee' },
  protected: { fill: 'rgba(96, 165, 250, 0.22)', stroke: '#60a5fa' },
};

export function MapView({
  territories,
  nearbyPlayers = [],
  activeRoute = null,
  currentLocation = null,
  showTerritories = true,
  showPlayers = true,
  showRoute = true,
  mapStyle = 'tactical_dark',
  center = [77.615, 12.972],
  zoom = 13.2,
  onViewportChange,
  onSelectTerritory,
  onSelectPlayer,
  mapRefOut,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [webglError, setWebglError] = useState(false);

  const nearbyRef = useRef(nearbyPlayers);
  nearbyRef.current = nearbyPlayers;
  const selectTerritoryRef = useRef(onSelectTerritory);
  selectTerritoryRef.current = onSelectTerritory;
  const selectPlayerRef = useRef(onSelectPlayer);
  selectPlayerRef.current = onSelectPlayer;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: resolveMapStyleUrl(mapStyle),
        center,
        zoom,
        attributionControl: false,
      });
    } catch {
      setWebglError(true);
      return;
    }

    mapRef.current = map;
    if (mapRefOut) mapRefOut.current = map;

    map.on('error', (ev) => {
      // If style fails to load offline, keep interactive fallback gracefully
      if (ev?.error && String(ev.error).toLowerCase().includes('webgl')) {
        setWebglError(true);
      }
    });

    const addSourcesAndLayers = () => {
      if (!map.getSource(TERRITORY_SOURCE_ID)) {
        map.addSource(TERRITORY_SOURCE_ID, {
          type: 'geojson',
          data: territories as never,
        });
        map.addLayer(territoryFillLayer);
        map.addLayer(territoryOutlineOwnLayer);
        map.addLayer(territoryOutlineDashedLayer);
        map.addLayer(territoryOutlineAlertLayer);
        map.addLayer(territoryLabelLayer);
      }

      if (!map.getSource(PLAYERS_SOURCE_ID)) {
        map.addSource(PLAYERS_SOURCE_ID, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        map.addLayer(nearbyPlayersLayer);
      }

      if (!map.getSource(ROUTE_SOURCE_ID)) {
        map.addSource(ROUTE_SOURCE_ID, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        map.addLayer(activeRouteLayer);
      }

      if (!map.getSource(LOCATION_SOURCE_ID)) {
        map.addSource(LOCATION_SOURCE_ID, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        map.addLayer(currentLocationHaloLayer);
        map.addLayer(currentLocationCoreLayer);
      }
    };

    map.on('load', addSourcesAndLayers);
    map.on('style.load', addSourcesAndLayers);

    map.on('click', 'territory-fill', (e) => {
      const feature = e.features?.[0];
      if (feature?.properties && selectTerritoryRef.current) {
        selectTerritoryRef.current(feature.properties as unknown as TerritoryFeatureProperties);
      }
    });

    map.on('click', 'nearby-players-circle', (e) => {
      const feature = e.features?.[0];
      const pid = feature?.properties?.id as string | undefined;
      if (pid && selectPlayerRef.current) {
        const match = nearbyRef.current.find((p) => p.id === pid);
        if (match) selectPlayerRef.current(match);
      }
    });

    map.on('mouseenter', 'territory-fill', () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'territory-fill', () => {
      map.getCanvas().style.cursor = '';
    });
    map.on('mouseenter', 'nearby-players-circle', () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'nearby-players-circle', () => {
      map.getCanvas().style.cursor = '';
    });

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const emitBounds = () => {
      if (!onViewportChange) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        const b = map.getBounds();
        const bbox = `${b.getWest().toFixed(5)},${b.getSouth().toFixed(5)},${b.getEast().toFixed(5)},${b.getNorth().toFixed(5)}`;
        onViewportChange(bbox, map.getZoom());
      }, 220);
    };

    map.on('moveend', emitBounds);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      map.remove();
      mapRef.current = null;
      if (mapRefOut) mapRefOut.current = null;
    };
  }, []);

  const prevStyleRef = useRef(mapStyle);
  useEffect(() => {
    if (prevStyleRef.current === mapStyle) return;
    prevStyleRef.current = mapStyle;
    mapRef.current?.setStyle(resolveMapStyleUrl(mapStyle));
  }, [mapStyle]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource(TERRITORY_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(
        showTerritories
          ? (territories as never)
          : ({ type: 'FeatureCollection', features: [] } as never),
      );
    }
  }, [territories, showTerritories]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource(PLAYERS_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData({
        type: 'FeatureCollection',
        features: showPlayers
          ? nearbyPlayers.map((p) => ({
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
              properties: { id: p.id, username: p.username },
            }))
          : [],
      });
    }
  }, [nearbyPlayers, showPlayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource(ROUTE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(
        showRoute && activeRoute
          ? {
              type: 'FeatureCollection',
              features: [{ type: 'Feature', geometry: activeRoute as never, properties: {} }],
            }
          : { type: 'FeatureCollection', features: [] },
      );
    }
  }, [activeRoute, showRoute]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource(LOCATION_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(
        currentLocation
          ? {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: { type: 'Point', coordinates: currentLocation },
                  properties: {},
                },
              ],
            }
          : { type: 'FeatureCollection', features: [] },
      );
    }
  }, [currentLocation]);

  const fallbackSvg = useMemo(() => {
    const minLng = 77.575;
    const maxLng = 77.66;
    const minLat = 12.93;
    const maxLat = 12.998;
    const project = (lng: number, lat: number): [number, number] => [
      ((lng - minLng) / (maxLng - minLng)) * 1000,
      620 - ((lat - minLat) / (maxLat - minLat)) * 620,
    ];
    return { project };
  }, []);

  if (webglError) {
    // Rich interactive vector tactical map fallback when WebGL is unavailable
    const routeCoords: number[][] =
      showRoute && activeRoute?.type === 'LineString'
        ? (activeRoute.coordinates as number[][])
        : [];
    const routePath =
      routeCoords.length >= 2
        ? `M ${routeCoords
            .map((c) => fallbackSvg.project(c[0] ?? 0, c[1] ?? 0).join(' '))
            .join(' L ')}`
        : '';

    const locPos = currentLocation
      ? fallbackSvg.project(currentLocation[0], currentLocation[1])
      : null;

    return (
      <div
        role="region"
        aria-label="Interactive tactical territory map"
        className="relative h-full w-full overflow-hidden bg-bg-canvas"
      >
        <svg viewBox="0 0 1000 620" preserveAspectRatio="xMidYMid slice" className="h-full w-full">
          <defs>
            <pattern id="city-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="rgba(148, 163, 184, 0.08)"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width="1000" height="620" fill="#090d16" />
          <rect width="1000" height="620" fill="url(#city-grid)" />

          {/* Subtle stylized roads & water silhouettes */}
          <path
            d="M 40 310 Q 340 280 620 340 T 970 290"
            fill="none"
            stroke="rgba(148, 163, 184, 0.16)"
            strokeWidth="6"
          />
          <path
            d="M 420 20 L 460 600"
            fill="none"
            stroke="rgba(148, 163, 184, 0.12)"
            strokeWidth="5"
          />
          <ellipse cx="690" cy="190" rx="55" ry="30" fill="rgba(56, 189, 248, 0.1)" />

          {showTerritories &&
            territories.features.map((f) => {
              const rings: number[][][] =
                f.geometry.type === 'MultiPolygon'
                  ? (f.geometry.coordinates as number[][][][]).map((p) => p[0] ?? [])
                  : f.geometry.type === 'Polygon'
                    ? [(f.geometry.coordinates as number[][][])[0] ?? []]
                    : [];
              const d = rings
                .map(
                  (r) =>
                    `M ${r
                      .map((pt) => fallbackSvg.project(pt[0] ?? 0, pt[1] ?? 0).join(' '))
                      .join(' L ')} Z`,
                )
                .join(' ');
              const colors = SVG_COLORS[f.properties.ownershipClass];
              const [cx, cy] = fallbackSvg.project(
                f.properties.centroid[0],
                f.properties.centroid[1],
              );

              return (
                <g
                  key={f.id}
                  onClick={() => onSelectTerritory?.(f.properties)}
                  className="cursor-pointer transition-opacity hover:opacity-90"
                >
                  <path
                    d={d}
                    fill={colors.fill}
                    stroke={colors.stroke}
                    strokeWidth="2.5"
                    strokeDasharray={
                      f.properties.ownershipClass === 'opponent'
                        ? '6 4'
                        : f.properties.ownershipClass === 'under_attack'
                          ? '3 3'
                          : undefined
                    }
                  />
                  <text
                    x={cx}
                    y={cy}
                    textAnchor="middle"
                    className="fill-text-primary text-[11px] font-semibold"
                    style={{ paintOrder: 'stroke', stroke: '#090d16', strokeWidth: 3 }}
                  >
                    {f.properties.name}
                  </text>
                  <text
                    x={cx}
                    y={cy + 14}
                    textAnchor="middle"
                    className="fill-text-secondary font-mono text-[10px]"
                    style={{ paintOrder: 'stroke', stroke: '#090d16', strokeWidth: 3 }}
                  >
                    {formatArea(f.properties.areaM2)}
                  </text>
                </g>
              );
            })}

          {routePath && (
            <path
              d={routePath}
              fill="none"
              stroke="#22d3ee"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {showPlayers &&
            nearbyPlayers.map((p) => {
              const [px, py] = fallbackSvg.project(p.lng, p.lat);
              return (
                <g
                  key={p.id}
                  onClick={() => onSelectPlayer?.(p)}
                  className="cursor-pointer"
                >
                  <circle cx={px} cy={py} r="7" fill="#f97316" stroke="#090d16" strokeWidth="2.5" />
                </g>
              );
            })}

          {locPos && (
            <g>
              <circle cx={locPos[0]} cy={locPos[1]} r="16" fill="rgba(16, 185, 129, 0.25)" />
              <circle
                cx={locPos[0]}
                cy={locPos[1]}
                r="7"
                fill="#34d399"
                stroke="#f8fafc"
                strokeWidth="3"
              />
            </g>
          )}
        </svg>
      </div>
    );
  }

  return <div ref={containerRef} className="h-full w-full" aria-label="Interactive territory map" />;
}
