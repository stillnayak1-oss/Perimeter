import type { TerritoryFeatureProperties } from '@perimeter/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, History, Pencil, Shield, Swords } from 'lucide-react';
import type maplibregl from 'maplibre-gl';
import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import { Badge, BottomSheet, Button, Skeleton, StatusIndicator } from '@/design-system';
import { formatArea } from '@/lib/formatters';
import { useAuthStore } from '@/features/auth/authStore';
import { MapLegend } from '@/map/MapLegend';
import { MapControls } from '@/map/controls/MapControls';
import { MOCK_NEARBY_PLAYERS, MOCK_TERRITORIES_COLLECTION } from '@/mocks/mockWorld';
import { useRealtime } from '@/realtime/useRealtime';

const LazyMapView = lazy(() => import('@/map/MapView').then((m) => ({ default: m.MapView })));

export function MapPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const viewer = useAuthStore((s) => s.user);
  const realtime = useRealtime();
  const mapRef = useRef<maplibregl.Map | null>(null);

  const [bbox, setBbox] = useState('77.57,12.92,77.66,13.00');
  const [zoom, setZoom] = useState(13.2);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterClass, setFilterClass] = useState('all');
  const [selectedTerritory, setSelectedTerritory] = useState<TerritoryFeatureProperties | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);

  const territoriesQuery = useQuery({
    queryKey: queryKeys.mapTerritories(bbox, zoom),
    placeholderData: keepPreviousData,
    queryFn: async () => {
      if (USE_MOCKS) return MOCK_TERRITORIES_COLLECTION;
      return apiClient.getMapTerritories({ bbox, zoom });
    },
  });

  const nearbyQuery = useQuery({
    queryKey: queryKeys.nearbyPlayers(12.972, 77.615),
    queryFn: async () => {
      if (USE_MOCKS) return MOCK_NEARBY_PLAYERS;
      return apiClient.getNearbyPlayers({ lat: 12.972, lng: 77.615, radius: 5000 });
    },
  });

  const renameMutation = useMutation({
    mutationFn: async (vars: { id: string; name: string }) => {
      if (USE_MOCKS && selectedTerritory) {
        return { ...selectedTerritory, name: vars.name };
      }
      return apiClient.renameTerritory(vars.id, { name: vars.name });
    },
    onSuccess: (updated) => {
      setSelectedTerritory(updated);
      setRenaming(false);
      void queryClient.invalidateQueries({ queryKey: ['map', 'territories'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.myTerritories() });
    },
  });

  const filteredCollection = useMemo(() => {
    const base = territoriesQuery.data ?? MOCK_TERRITORIES_COLLECTION;
    const q = searchQuery.trim().toLowerCase();
    return {
      ...base,
      features: base.features.filter((f) => {
        if (filterClass !== 'all' && f.properties.ownershipClass !== filterClass) return false;
        if (q) {
          const hay = `${f.properties.name} ${f.properties.ownerUsername}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      }),
    };
  }, [filterClass, searchQuery, territoriesQuery.data]);

  const isOwnSelected = selectedTerritory?.ownerId === viewer?.id;

  return (
    <div className="relative h-[calc(100vh-120px)] min-h-[520px] w-full overflow-hidden rounded-xl border border-border-subtle bg-bg-canvas lg:h-[calc(100vh-96px)]">
      {/* Top Floating Controls */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <div className="flex-1 max-w-xl">
          <MapControls
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            filterClass={filterClass}
            onFilterChange={setFilterClass}
            onZoomIn={() => mapRef.current?.zoomIn()}
            onZoomOut={() => mapRef.current?.zoomOut()}
            onResetNorth={() => mapRef.current?.resetNorth()}
            onLocate={() => {
              if ('geolocation' in navigator) {
                navigator.geolocation.getCurrentPosition((pos) => {
                  mapRef.current?.flyTo({
                    center: [pos.coords.longitude, pos.coords.latitude],
                    zoom: 14.5,
                  });
                });
              }
            }}
          />
        </div>

        <div className="pointer-events-auto flex items-start gap-2">
          {territoriesQuery.isFetching && <StatusIndicator status="syncing" label="Updating grid" />}
          {territoriesQuery.isError && !USE_MOCKS && (
            <StatusIndicator status="error" label="Map unavailable" />
          )}
          <MapLegend />
        </div>
      </div>

      {/* Lazy-loaded MapLibre Vector Map */}
      <Suspense fallback={<Skeleton className="h-full w-full" label="Loading tactical map" />}>
        <LazyMapView
          territories={filteredCollection}
          nearbyPlayers={nearbyQuery.data ?? []}
          mapRefOut={mapRef}
          onViewportChange={(nextBbox, nextZoom) => {
            setBbox(nextBbox);
            setZoom(nextZoom);
            realtime.subscribeMapBbox(nextBbox);
          }}
          onSelectTerritory={(prop) => {
            setSelectedTerritory(prop);
            setRenameValue(prop.name);
            setRenaming(false);
          }}
        />
      </Suspense>

      {/* Territory Details Sheet / Floating Desktop Panel */}
      <BottomSheet
        open={Boolean(selectedTerritory)}
        onOpenChange={(open) => !open && setSelectedTerritory(null)}
        title={selectedTerritory?.name || 'Perimeter Sector'}
        description={
          selectedTerritory
            ? `Controlled by @${selectedTerritory.ownerUsername}`
            : undefined
        }
      >
        {selectedTerritory && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={isOwnSelected ? 'player' : 'opponent'}>
                {isOwnSelected ? 'Your Territory' : 'Opponent Territory'}
              </Badge>
              {selectedTerritory.status === 'under_attack' && (
                <Badge tone="attack" icon={<AlertTriangle className="h-3 w-3" />}>
                  Under Attack
                </Badge>
              )}
              {selectedTerritory.status === 'protected' && (
                <Badge tone="protected" icon={<Shield className="h-3 w-3" />}>
                  Shielded
                </Badge>
              )}
            </div>

            <div className="rounded-lg border border-border-subtle bg-bg-elevated p-4">
              <p className="text-xs uppercase tracking-wider text-text-muted">Total Area</p>
              <p className="mt-1 font-mono text-2xl font-bold">
                {formatArea(selectedTerritory.areaM2)}
              </p>
            </div>

            {isOwnSelected && renaming ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  className="min-h-[44px] flex-1 rounded-md border border-border-strong bg-bg-elevated px-3 text-sm"
                  aria-label="New territory name"
                />
                <Button
                  variant="primary"
                  loading={renameMutation.isPending}
                  onClick={() =>
                    renameMutation.mutate({ id: selectedTerritory.id, name: renameValue })
                  }
                >
                  Save
                </Button>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2">
              <Link to={`/territories/${selectedTerritory.id}/history`}>
                <Button variant="secondary" className="w-full" leftIcon={<History className="h-4 w-4" />}>
                  History
                </Button>
              </Link>

              {isOwnSelected ? (
                <Button
                  variant="secondary"
                  leftIcon={<Pencil className="h-4 w-4" />}
                  onClick={() => setRenaming((v) => !v)}
                >
                  Rename
                </Button>
              ) : (
                <Button
                  variant="capture"
                  leftIcon={<Swords className="h-4 w-4" />}
                  onClick={() =>
                    navigate('/capture', { state: { targetTerritory: selectedTerritory } })
                  }
                >
                  Capture
                </Button>
              )}
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
