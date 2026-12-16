import {
  Compass,
  Layers,
  LocateFixed,
  Minus,
  Plus,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { useState } from 'react';
import { IconButton } from '@/design-system';

export interface MapLayerVisibility {
  territories: boolean;
  players: boolean;
  route: boolean;
}

export interface MapControlsProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  filterClass: string;
  onFilterChange: (cls: string) => void;
  activityFilter?: string;
  onActivityFilterChange?: (mode: string) => void;
  layers?: MapLayerVisibility;
  onToggleLayer?: (key: keyof MapLayerVisibility) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onLocate: () => void;
  onResetNorth: () => void;
}

export function MapControls({
  searchQuery,
  onSearchChange,
  filterClass,
  onFilterChange,
  activityFilter = 'all',
  onActivityFilterChange,
  layers,
  onToggleLayer,
  onZoomIn,
  onZoomOut,
  onLocate,
  onResetNorth,
}: MapControlsProps) {
  const [layersOpen, setLayersOpen] = useState(false);

  return (
    <>
      <div className="pointer-events-auto flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search sectors or players..."
            aria-label="Search sectors or players"
            className="min-h-[44px] w-full rounded-lg border border-border-strong bg-bg-surface pl-9 pr-3 text-sm text-text-primary placeholder:text-text-muted shadow-floating"
          />
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-border-strong bg-bg-surface px-2 shadow-floating">
          <SlidersHorizontal className="h-4 w-4 text-text-muted" aria-hidden="true" />
          <select
            aria-label="Filter territories"
            value={filterClass}
            onChange={(e) => onFilterChange(e.target.value)}
            className="min-h-[42px] bg-bg-surface text-xs font-medium text-text-primary focus:outline-none"
          >
            <option value="all" className="bg-bg-surface">
              All Sectors
            </option>
            <option value="own" className="bg-bg-surface">
              My Sectors
            </option>
            <option value="opponent" className="bg-bg-surface">
              Opponents
            </option>
            <option value="capturing" className="bg-bg-surface">
              Capture Zone
            </option>
            <option value="under_attack" className="bg-bg-surface">
              Under Attack
            </option>
            <option value="neutral" className="bg-bg-surface">
              Neutral
            </option>
          </select>
        </div>

        {onActivityFilterChange && (
          <select
            aria-label="Filter by activity type"
            value={activityFilter}
            onChange={(e) => onActivityFilterChange(e.target.value)}
            className="min-h-[44px] rounded-lg border border-border-strong bg-bg-surface px-2.5 text-xs font-medium text-text-primary shadow-floating focus:outline-none"
          >
            <option value="all" className="bg-bg-surface">
              All Modes
            </option>
            <option value="run" className="bg-bg-surface">
              Run
            </option>
            <option value="walk" className="bg-bg-surface">
              Walk
            </option>
            <option value="ride" className="bg-bg-surface">
              Ride
            </option>
          </select>
        )}

        {layers && onToggleLayer && (
          <div className="relative">
            <IconButton
              label="Map layers"
              icon={<Layers className="h-4 w-4" />}
              active={layersOpen}
              onClick={() => setLayersOpen((v) => !v)}
            />
            {layersOpen && (
              <div className="absolute right-0 top-12 z-20 w-48 rounded-lg border border-border-strong bg-bg-surface p-2.5 text-xs shadow-floating backdrop-blur">
                <p className="mb-2 text-label">Map Layers</p>
                {(
                  [
                    { key: 'territories', label: 'Territories' },
                    { key: 'route', label: 'Your Route' },
                    { key: 'players', label: 'Nearby Players' },
                  ] as const
                ).map(({ key, label }) => (
                  <label
                    key={key}
                    className="flex min-h-[36px] cursor-pointer items-center justify-between rounded px-2 hover:bg-bg-elevated"
                  >
                    <span className="text-text-secondary">{label}</span>
                    <input
                      type="checkbox"
                      checked={layers[key]}
                      onChange={() => onToggleLayer(key)}
                      className="h-4 w-4 accent-territory-player"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="pointer-events-auto fixed bottom-28 right-4 z-10 flex flex-col gap-2 md:bottom-8 md:right-6">
        <IconButton label="Locate me" icon={<LocateFixed className="h-5 w-5" />} onClick={onLocate} />
        <IconButton label="Zoom in" icon={<Plus className="h-5 w-5" />} onClick={onZoomIn} />
        <IconButton label="Zoom out" icon={<Minus className="h-5 w-5" />} onClick={onZoomOut} />
        <IconButton label="Reset compass" icon={<Compass className="h-5 w-5" />} onClick={onResetNorth} />
      </div>
    </>
  );
}
