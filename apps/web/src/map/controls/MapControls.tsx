import { Compass, LocateFixed, Minus, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { IconButton } from '@/design-system';

export interface MapControlsProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  filterClass: string;
  onFilterChange: (cls: string) => void;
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
  onZoomIn,
  onZoomOut,
  onLocate,
  onResetNorth,
}: MapControlsProps) {
  return (
    <>
      <div className="pointer-events-auto flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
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
            className="min-h-[44px] w-full rounded-lg border border-border-strong bg-bg-surface/95 pl-9 pr-3 text-sm text-text-primary placeholder:text-text-muted shadow-floating backdrop-blur"
          />
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-border-strong bg-bg-surface/95 px-2 shadow-floating backdrop-blur">
          <SlidersHorizontal className="h-4 w-4 text-text-muted" aria-hidden="true" />
          <select
            aria-label="Filter territories"
            value={filterClass}
            onChange={(e) => onFilterChange(e.target.value)}
            className="min-h-[42px] bg-transparent text-xs font-medium text-text-primary focus:outline-none"
          >
            <option value="all">All Sectors</option>
            <option value="own">My Sectors</option>
            <option value="opponent">Opponents</option>
            <option value="under_attack">Under Attack</option>
          </select>
        </div>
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
