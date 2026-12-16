import type {
  NearbyPlayerDto,
  TerritoryFeatureCollection,
  TerritoryFeatureProperties,
} from '@perimeter/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  History,
  Pencil,
  Shield,
  Swords,
  User,
} from 'lucide-react';
import type maplibregl from 'maplibre-gl';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient, USE_MOCKS } from '@/api/client';
import { queryKeys } from '@/api/queryKeys';
import {
  Badge,
  BottomSheet,
  Button,
  PlayerCard,
  Skeleton,
  StatusIndicator,
  TerritoryMiniMap,
} from '@/design-system';
import { formatArea } from '@/lib/formatters';
import { bboxAround, getCurrentPositionWithFallback, getSavedLocation, saveLocation } from '@/lib/geo';
import { useActivityStore } from '@/features/activity/activityStore';
import { useAuthStore } from '@/features/auth/authStore';
import { MapLegend } from '@/map/MapLegend';
import { MapControls, type MapLayerVisibility } from '@/map/controls/MapControls';
import {
  MOCK_CURRENT_LOCATION,
  MOCK_LIVE_ROUTE,
  MOCK_NEARBY_PLAYERS,
  MOCK_SETTINGS,
  MOCK_TERRITORIES_COLLECTION,
  MOCK_TERRITORY_META,
} from '@/mocks/mockWorld';
import { useRealtime } from '@/realtime/useRealtime';

const LazyMapView = lazy(() => import('@/map/MapView').then((m) => ({ default: m.MapView })));

const EMPTY_COLLECTION: TerritoryFeatureCollection = {
  type: 'FeatureCollection',
  features: [],
  meta: { zoom: 13.2, simplifiedTolerance: 0.0001, truncated: false },
};

function getFeatureBbox(
  geom?: { type: string; coordinates: unknown } | null,
): [number, number, number, number] | null {
  if (!geom || !Array.isArray(geom.coordinates)) return null;
  const pts: Array<[number, number]> = [];
  const collect = (node: unknown) => {
    if (!Array.isArray(node)) return;
    if (typeof node[0] === 'number' && typeof node[1] === 'number') {
      pts.push([node[0], node[1]]);
    } else {
      for (const child of node) collect(child);
    }
  };
  collect(geom.coordinates);
  if (pts.length === 0) return null;
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of pts) {
    if (lng < minLng) minLng = lng;
    if (lat < minLat) minLat = lat;
    if (lng > maxLng) maxLng = lng;
    if (lat > maxLat) maxLat = lat;
  }
  return [minLng, minLat, maxLng, maxLat];
}

function findOverlappingTerritories(
  primary: TerritoryFeatureProperties,
  features: TerritoryFeatureCollection['features'],
): TerritoryFeatureProperties[] {
  const primaryFeature = features.find((f) => f.id === primary.id);
  const primaryBbox = getFeatureBbox(primaryFeature?.geometry ?? primary.geometry);
  if (!primaryBbox) return [primary];
  const [aMinX, aMinY, aMaxX, aMaxY] = primaryBbox;

  const hits: TerritoryFeatureProperties[] = [];
  for (const f of features) {
    if (f.id === primary.id) {
      hits.push(f.properties);
      continue;
    }
    if (f.properties.ownerId === primary.ownerId) continue;
    const b = getFeatureBbox(f.geometry);
    if (!b) continue;
    const [bMinX, bMinY, bMaxX, bMaxY] = b;
    const intersects = aMinX <= bMaxX && aMaxX >= bMinX && aMinY <= bMaxY && aMaxY >= bMinY;
    if (intersects) hits.push(f.properties);
  }
  return hits.length > 1 ? hits : [primary];
}

function centerFromBbox(bboxStr: string): [number, number] {
  const [minLng = 76.337, minLat = 27.943, maxLng = 76.427, maxLat = 28.033] = bboxStr
    .split(',')
    .map(Number);
  return [(minLng + maxLng) / 2, (minLat + maxLat) / 2];
}

export function MapPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const viewer = useAuthStore((s) => s.user);
  const activityPoints = useActivityStore((s) => s.machine.points);
  const realtime = useRealtime();
  const mapRef = useRef<maplibregl.Map | null>(null);

  const initialLocation = useMemo<[number, number] | null>(() => {
    if (USE_MOCKS) return MOCK_CURRENT_LOCATION;
    const lastPt = activityPoints[activityPoints.length - 1];
    if (lastPt) return [lastPt.lng, lastPt.lat];
    return getSavedLocation();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [userLocation, setUserLocation] = useState<[number, number] | null>(initialLocation);
  const [locationStatus, setLocationStatus] = useState<'ready' | 'locating' | 'denied'>(
    initialLocation || USE_MOCKS ? 'ready' : 'locating',
  );
  const [bbox, setBbox] = useState<string | null>(() => {
    if (USE_MOCKS) return '76.355,27.968,76.415,28.008';
    return initialLocation ? bboxAround(initialLocation[0], initialLocation[1]) : null;
  });
  const [zoom, setZoom] = useState(13.8);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterClass, setFilterClass] = useState('all');
  const [activityFilter, setActivityFilter] = useState('all');
  const [layers, setLayers] = useState<MapLayerVisibility>({
    territories: true,
    players: true,
    route: true,
  });

  const [selectedTerritory, setSelectedTerritory] = useState<TerritoryFeatureProperties | null>(null);
  const [overlappingTerritories, setOverlappingTerritories] = useState<
    TerritoryFeatureProperties[]
  >([]);
  const [selectedPlayer, setSelectedPlayer] = useState<NearbyPlayerDto | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);

  // Center map on user's live location on load & track movement when not in mock mode
  useEffect(() => {
    if (USE_MOCKS || typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      if (!USE_MOCKS) {
        setLocationStatus('denied');
        setBbox((prev) => prev ?? bboxAround(76.382, 27.988));
      }
      return;
    }

    let firstFixApplied = Boolean(initialLocation);
    const applyCoords = (coords: [number, number]) => {
      saveLocation(coords);
      setUserLocation(coords);
      setLocationStatus('ready');
      if (!firstFixApplied) {
        firstFixApplied = true;
        const nextBbox = bboxAround(coords[0], coords[1]);
        setBbox(nextBbox);
        realtime.subscribeMapBbox(nextBbox);
        mapRef.current?.flyTo({ center: coords, zoom: 14.2 });
      }
    };

    const onError = () => {
      setLocationStatus((prev) => (prev === 'ready' ? 'ready' : 'denied'));
      setBbox((prev) => prev ?? bboxAround(76.382, 27.988));
    };

    void getCurrentPositionWithFallback(10_000)
      .then((pos) => applyCoords([pos.coords.longitude, pos.coords.latitude]))
      .catch(onError);

    const watchId = navigator.geolocation.watchPosition(
      (pos) => applyCoords([pos.coords.longitude, pos.coords.latitude]),
      () => {},
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10_000 },
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const settingsQuery = useQuery({
    queryKey: queryKeys.settings,
    queryFn: async () => (USE_MOCKS ? MOCK_SETTINGS : apiClient.getSettings()),
  });

  const territoriesQuery = useQuery({
    queryKey: queryKeys.mapTerritories(bbox ?? 'pending', zoom),
    enabled: USE_MOCKS || Boolean(bbox),
    placeholderData: keepPreviousData,
    queryFn: async () => {
      if (USE_MOCKS) return MOCK_TERRITORIES_COLLECTION;
      return apiClient.getMapTerritories({ bbox: bbox!, zoom });
    },
  });

  const [mapCenterLng, mapCenterLat] = useMemo(() => {
    if (userLocation) return userLocation;
    if (bbox) return centerFromBbox(bbox);
    return [76.382, 27.988];
  }, [bbox, userLocation]);

  const nearbyQuery = useQuery({
    queryKey: queryKeys.nearbyPlayers(mapCenterLat, mapCenterLng),
    enabled: USE_MOCKS || Boolean(bbox),
    queryFn: async () => {
      if (USE_MOCKS) return MOCK_NEARBY_PLAYERS;
      return apiClient.getNearbyPlayers({ lat: mapCenterLat, lng: mapCenterLng, radius: 5000 });
    },
  });

  const searchTrimmed = searchQuery.trim();
  const mapSearchQuery = useQuery({
    queryKey: ['map', 'search', searchTrimmed],
    enabled: !USE_MOCKS && searchTrimmed.length >= 2,
    queryFn: () => apiClient.searchMap(searchTrimmed),
  });

  const selectedStatsQuery = useQuery({
    queryKey: queryKeys.territoryStats(selectedTerritory?.id ?? 'none'),
    enabled: !USE_MOCKS && Boolean(selectedTerritory?.id),
    queryFn: () => apiClient.getTerritoryStats(selectedTerritory!.id),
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
    const base = territoriesQuery.data ?? (USE_MOCKS ? MOCK_TERRITORIES_COLLECTION : EMPTY_COLLECTION);
    const q = searchTrimmed.toLowerCase();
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
  }, [filterClass, searchTrimmed, territoriesQuery.data]);

  const activeRouteGeoJson = useMemo(() => {
    if (activityPoints.length >= 2) {
      return {
        type: 'LineString' as const,
        coordinates: activityPoints.map((p) => [p.lng, p.lat]),
      };
    }
    return USE_MOCKS ? MOCK_LIVE_ROUTE : null;
  }, [activityPoints]);

  const isOwnSelected = selectedTerritory?.ownerId === viewer?.id;
  const selectedFeature = selectedTerritory
    ? filteredCollection.features.find((f) => f.id === selectedTerritory.id)
    : null;
  const selectedMockMeta =
    USE_MOCKS && selectedTerritory ? MOCK_TERRITORY_META[selectedTerritory.id] : undefined;

  const handleSelectTerritory = (
    primary: TerritoryFeatureProperties,
    clickedList?: TerritoryFeatureProperties[],
  ) => {
    setSelectedPlayer(null);
    setSelectedTerritory(primary);
    setRenameValue(primary.name);
    setRenaming(false);
    if (clickedList && clickedList.length > 1) {
      const hydrated = clickedList.map(
        (item) => filteredCollection.features.find((f) => f.id === item.id)?.properties ?? item,
      );
      setOverlappingTerritories(hydrated);
    } else {
      setOverlappingTerritories(findOverlappingTerritories(primary, filteredCollection.features));
    }
  };

  const captureOpportunity = useMemo(
    () =>
      filteredCollection.features.find(
        (f) => f.properties.ownershipClass === 'capturing',
      )?.properties,
    [filteredCollection.features],
  );

  const searchResults = mapSearchQuery.data;
  const showSearchDropdown =
    !USE_MOCKS &&
    searchTrimmed.length >= 2 &&
    searchResults &&
    (searchResults.territories.length > 0 || searchResults.players.length > 0);

  return (
    <div className="relative h-[calc(100vh-128px)] min-h-[540px] w-full overflow-hidden rounded-xl border border-border-subtle bg-bg-canvas lg:h-[calc(100vh-96px)]">
      <h1 className="sr-only">Live Territory Map</h1>
      {/* Top Floating Controls */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <div className="relative max-w-2xl flex-1">
          <MapControls
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            filterClass={filterClass}
            onFilterChange={setFilterClass}
            activityFilter={activityFilter}
            onActivityFilterChange={setActivityFilter}
            layers={layers}
            onToggleLayer={(key) => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
            onZoomIn={() => mapRef.current?.zoomIn()}
            onZoomOut={() => mapRef.current?.zoomOut()}
            onResetNorth={() => mapRef.current?.resetNorth()}
            onLocate={() => {
              if (USE_MOCKS) {
                mapRef.current?.flyTo({ center: MOCK_CURRENT_LOCATION, zoom: 14.2 });
                return;
              }
              if ('geolocation' in navigator) {
                setLocationStatus('locating');
                void getCurrentPositionWithFallback(10_000)
                  .then((pos) => {
                    const coords: [number, number] = [pos.coords.longitude, pos.coords.latitude];
                    saveLocation(coords);
                    setUserLocation(coords);
                    setLocationStatus('ready');
                    setBbox(bboxAround(coords[0], coords[1]));
                    mapRef.current?.flyTo({ center: coords, zoom: 14.5 });
                  })
                  .catch(() => setLocationStatus('denied'));
              }
            }}
          />

          {showSearchDropdown && (
            <div className="pointer-events-auto mt-1.5 max-h-60 overflow-y-auto rounded-lg border border-border-strong bg-bg-surface p-2 shadow-floating">
              {searchResults.territories.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    mapRef.current?.flyTo({ center: t.centroid, zoom: 14.5 });
                    handleSelectTerritory(t);
                    setRenameValue(t.name);
                    setSearchQuery('');
                  }}
                  className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs hover:bg-bg-elevated"
                >
                  <span className="font-medium text-text-primary">{t.name}</span>
                  <span className="text-text-muted">@{t.ownerUsername}</span>
                </button>
              ))}
              {searchResults.players.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    navigate(`/profile/${p.username}`);
                  }}
                  className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs hover:bg-bg-elevated"
                >
                  <span className="font-medium text-territory-player">{p.displayName}</span>
                  <span className="text-text-muted">@{p.username} · Lv {p.level}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex items-start gap-2">
          {!USE_MOCKS && locationStatus === 'locating' && (
            <StatusIndicator status="syncing" label="Locating GPS" />
          )}
          {!USE_MOCKS && locationStatus === 'denied' && (
            <StatusIndicator status="gps_weak" label="GPS permission needed" />
          )}
          {territoriesQuery.isFetching && <StatusIndicator status="syncing" label="Updating grid" />}
          {territoriesQuery.isError && !USE_MOCKS && (
            <StatusIndicator status="error" label="Map unavailable" />
          )}
          <MapLegend />
        </div>
      </div>

      {/* Contextual Capture Opportunity Pill (Map State D) */}
      {captureOpportunity && !selectedTerritory && (
        <div className="pointer-events-auto absolute bottom-4 left-3 right-16 z-10 max-w-sm rounded-xl border border-territory-capture/60 bg-bg-surface p-3.5 shadow-floating">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-territory-capture">
                CAPTURE AVAILABLE
              </p>
              <p className="truncate text-sm font-semibold text-text-primary">
                {captureOpportunity.name} · {formatArea(captureOpportunity.areaM2)}
              </p>
              <p className="text-xs text-text-muted">Enter territory to begin</p>
            </div>
            <Button
              variant="capture"
              size="sm"
              leftIcon={<Swords className="h-4 w-4" />}
              onClick={() =>
                navigate('/capture', { state: { targetTerritory: captureOpportunity } })
              }
            >
              Contest
            </Button>
          </div>
        </div>
      )}

      {/* Interactive Map */}
      <Suspense fallback={<Skeleton className="h-full w-full" label="Loading tactical map" />}>
        <LazyMapView
          territories={filteredCollection}
          nearbyPlayers={nearbyQuery.data ?? []}
          activeRoute={activeRouteGeoJson}
          currentLocation={userLocation}
          center={userLocation ?? undefined}
          zoom={zoom}
          showTerritories={layers.territories}
          showPlayers={layers.players}
          showRoute={layers.route}
          mapStyle={settingsQuery.data?.mapStyle}
          mapRefOut={mapRef}
          onViewportChange={(nextBbox, nextZoom) => {
            setBbox(nextBbox);
            setZoom(nextZoom);
            realtime.subscribeMapBbox(nextBbox);
          }}
          onSelectTerritory={handleSelectTerritory}
          onSelectPlayer={(player) => {
            setSelectedTerritory(null);
            setOverlappingTerritories([]);
            setSelectedPlayer(player);
          }}
        />
      </Suspense>

      {/* Territory Details Bottom Sheet / Floating Desktop Panel */}
      <BottomSheet
        open={Boolean(selectedTerritory)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedTerritory(null);
            setOverlappingTerritories([]);
          }
        }}
        title={selectedTerritory?.name || 'Perimeter Sector'}
        description={
          selectedTerritory
            ? `Owned by ${selectedTerritory.ownerDisplayName} (@${selectedTerritory.ownerUsername})`
            : undefined
        }
      >
        {selectedTerritory && (
          <div className="space-y-4">
            {overlappingTerritories.length > 1 && (
              <div className="rounded-xl border border-border-strong bg-bg-elevated p-3">
                <p className="text-label mb-2 text-text-muted">
                  Separate Owners at This Spot ({overlappingTerritories.length})
                </p>
                <div className="flex flex-wrap gap-2">
                  {overlappingTerritories.map((item) => {
                    const active = item.id === selectedTerritory.id;
                    const isMine = item.ownerId === viewer?.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSelectedTerritory(item);
                          setRenameValue(item.name);
                          setRenaming(false);
                        }}
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-all ${
                          active
                            ? isMine
                              ? 'border-territory-player bg-emerald-500/15 text-text-primary'
                              : 'border-territory-opponent bg-orange-500/15 text-text-primary'
                            : 'border-border-subtle bg-bg-surface text-text-secondary hover:border-border-strong'
                        }`}
                      >
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                            isMine ? 'bg-territory-player' : 'bg-territory-opponent'
                          }`}
                        />
                        <span className="font-semibold">@{item.ownerUsername}</span>
                        <span className="font-mono text-[11px] text-text-muted">
                          {formatArea(item.areaM2)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                tone={
                  selectedTerritory.ownershipClass === 'neutral'
                    ? 'neutral'
                    : isOwnSelected
                      ? 'player'
                      : 'opponent'
                }
              >
                {selectedTerritory.ownershipClass === 'neutral'
                  ? 'Neutral Zone'
                  : isOwnSelected
                    ? 'Your Territory'
                    : 'Opponent Territory'}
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
              {selectedTerritory.ownershipClass === 'capturing' && (
                <Badge tone="capturing" icon={<Swords className="h-3 w-3" />}>
                  Capture Available
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-4 rounded-xl border border-border-subtle bg-bg-elevated p-4">
              <TerritoryMiniMap
                geometry={selectedFeature?.geometry ?? selectedTerritory.geometry}
                ownershipClass={selectedTerritory.ownershipClass}
                className="h-20 w-24 shrink-0"
              />
              <div className="grid flex-1 grid-cols-2 gap-3">
                <div>
                  <p className="text-label">Territory</p>
                  <p className="text-metric mt-1 text-xl">
                    {formatArea(selectedTerritory.areaM2)}
                  </p>
                </div>
                <div>
                  <p className="text-label">Created</p>
                  <p className="mt-1 text-sm font-semibold text-text-primary">
                    {selectedStatsQuery.data
                      ? `${selectedStatsQuery.data.ageDays} days ago`
                      : selectedMockMeta
                        ? `${selectedMockMeta.createdDaysAgo} days ago`
                        : '—'}
                  </p>
                </div>
              </div>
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
              {isOwnSelected ? (
                <>
                  <Button
                    variant="secondary"
                    leftIcon={<Pencil className="h-4 w-4" />}
                    onClick={() => setRenaming((v) => !v)}
                  >
                    Rename Territory
                  </Button>
                  <Link to={`/territories/${selectedTerritory.id}/history`}>
                    <Button
                      variant="secondary"
                      className="w-full"
                      leftIcon={<History className="h-4 w-4" />}
                    >
                      Territory History
                    </Button>
                  </Link>
                  <Link to="/territories" className="col-span-2">
                    <Button variant="primary" className="w-full">
                      View Stats
                    </Button>
                  </Link>
                </>
              ) : (
                <>
                  <Link to={`/profile/${selectedTerritory.ownerUsername}`}>
                    <Button
                      variant="secondary"
                      className="w-full"
                      leftIcon={<User className="h-4 w-4" />}
                    >
                      View Profile
                    </Button>
                  </Link>
                  <Link to={`/territories/${selectedTerritory.id}/history`}>
                    <Button
                      variant="secondary"
                      className="w-full"
                      leftIcon={<History className="h-4 w-4" />}
                    >
                      View History
                    </Button>
                  </Link>
                  <Button
                    variant="capture"
                    className="col-span-2"
                    leftIcon={<Swords className="h-4 w-4" />}
                    onClick={() =>
                      navigate('/capture', { state: { targetTerritory: selectedTerritory } })
                    }
                  >
                    Start Capture
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Nearby Player Details Sheet */}
      <BottomSheet
        open={Boolean(selectedPlayer)}
        onOpenChange={(open) => !open && setSelectedPlayer(null)}
        title={selectedPlayer?.displayName || 'Nearby Player'}
        description={selectedPlayer ? `@${selectedPlayer.username} · Coarsened grid beacon` : undefined}
      >
        {selectedPlayer && (
          <div className="space-y-4">
            <PlayerCard
              player={{
                ...selectedPlayer,
                xp: selectedPlayer.level * 520,
                streakDays: 0,
              }}
              territoryAreaM2={selectedPlayer.territoryAreaM2}
              isActive={selectedPlayer.isActive}
            />
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="primary"
                leftIcon={<User className="h-4 w-4" />}
                onClick={() => navigate(`/profile/${selectedPlayer.username}`)}
              >
                View Profile
              </Button>
              <Button variant="secondary" onClick={() => navigate('/leaderboard')}>
                Leaderboard
              </Button>
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
