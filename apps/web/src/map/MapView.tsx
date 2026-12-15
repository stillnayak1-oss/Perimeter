import type {
  GeoJsonGeometry,
  NearbyPlayerDto,
  TerritoryFeatureCollection,
  TerritoryFeatureProperties,
} from '@perimeter/shared';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import {
  PLAYERS_SOURCE_ID,
  ROUTE_SOURCE_ID,
  TERRITORY_SOURCE_ID,
  activeRouteLayer,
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
  center?: [number, number];
  zoom?: number;
  onViewportChange?: (bbox: string, zoom: number) => void;
  onSelectTerritory?: (territory: TerritoryFeatureProperties) => void;
  mapRefOut?: React.MutableRefObject<maplibregl.Map | null>;
}

const DEFAULT_STYLE =
  import.meta.env.VITE_MAP_STYLE_URL ||
  'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

export function MapView({
  territories,
  nearbyPlayers = [],
  activeRoute = null,
  center = [77.615, 12.972],
  zoom = 13.2,
  onViewportChange,
  onSelectTerritory,
  mapRefOut,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: DEFAULT_STYLE,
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

    map.on('load', () => {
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
        // Route layer always on top of territory layers
        map.addLayer(activeRouteLayer);
      }
    });

    map.on('click', 'territory-fill', (e) => {
      const feature = e.features?.[0];
      if (feature?.properties && onSelectTerritory) {
        onSelectTerritory(feature.properties as unknown as TerritoryFeatureProperties);
      }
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

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource(TERRITORY_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(territories as never);
    }
  }, [territories]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource(PLAYERS_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData({
        type: 'FeatureCollection',
        features: nearbyPlayers.map((p) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
          properties: { id: p.id, username: p.username },
        })),
      });
    }
  }, [nearbyPlayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource(ROUTE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(
        activeRoute
          ? {
              type: 'FeatureCollection',
              features: [{ type: 'Feature', geometry: activeRoute as never, properties: {} }],
            }
          : { type: 'FeatureCollection', features: [] },
      );
    }
  }, [activeRoute]);

  if (webglError) {
    // Graceful tactical fallback when WebGL is disabled (e.g., headless CI)
    return (
      <div
        role="region"
        aria-label="Tactical territory grid preview"
        className="flex h-full w-full flex-col justify-between bg-bg-canvas p-6"
      >
        <div className="rounded-lg border border-border-subtle bg-bg-surface p-4">
          <p className="font-mono text-xs text-territory-player">
            TACTICAL VECTOR FALLBACK ({territories.features.length} sectors loaded)
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {territories.features.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onSelectTerritory?.(f.properties)}
                className="rounded-md border border-border-subtle bg-bg-elevated p-3 text-left text-xs hover:border-territory-player"
              >
                <div className="font-semibold text-text-primary">{f.properties.name || f.id}</div>
                <div className="mt-1 text-text-muted">@{f.properties.ownerUsername}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return <div ref={containerRef} className="h-full w-full" aria-label="Interactive territory map" />;
}
