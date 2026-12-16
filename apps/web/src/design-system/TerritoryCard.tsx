import type { GeoJsonGeometry, TerritoryFeatureProperties, UnitsSystem } from '@perimeter/shared';
import { Shield, AlertTriangle, Crosshair, MapPin } from 'lucide-react';
import { cn } from '@/lib/a11y';
import { formatArea } from '@/lib/formatters';
import { Badge, type BadgeTone } from './Badge';
import { TerritoryMiniMap } from './TerritoryMiniMap';

export interface TerritoryCardProps {
  territory: TerritoryFeatureProperties;
  geometry?: GeoJsonGeometry | null;
  weeklyDeltaPct?: number;
  units?: UnitsSystem;
  selected?: boolean;
  onSelect?: (territory: TerritoryFeatureProperties) => void;
  className?: string;
}

const statusTone: Record<TerritoryFeatureProperties['status'], BadgeTone> = {
  active: 'player',
  protected: 'protected',
  under_attack: 'attack',
  decaying: 'capturing',
};

const statusLabel: Record<TerritoryFeatureProperties['status'], string> = {
  active: 'Active',
  protected: 'Protected',
  under_attack: 'Under Attack',
  decaying: 'Decaying',
};

export function TerritoryCard({
  territory,
  geometry,
  weeklyDeltaPct,
  units = 'metric',
  selected = false,
  onSelect,
  className,
}: TerritoryCardProps) {
  const isUnderAttack = territory.status === 'under_attack';
  const isProtected = territory.status === 'protected';

  return (
    <button
      type="button"
      onClick={() => onSelect?.(territory)}
      className={cn(
        'w-full rounded-lg border border-border-subtle bg-bg-surface p-4 text-left shadow-card transition-all duration-micro',
        'hover:border-border-strong hover:bg-bg-elevated active:scale-[0.99] min-h-[44px]',
        isUnderAttack && 'border-territory-attack/60',
        selected && 'border-territory-player ring-2 ring-territory-player',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <TerritoryMiniMap
          geometry={geometry}
          ownershipClass={territory.ownershipClass}
          className="h-14 w-16 shrink-0"
        />

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-territory-player" aria-hidden="true" />
                <p className="truncate text-sm font-semibold text-text-primary">
                  {territory.name}
                </p>
              </div>
              <p className="mt-0.5 text-xs text-text-muted">@{territory.ownerUsername}</p>
            </div>

            <Badge
              tone={statusTone[territory.status]}
              icon={
                isUnderAttack ? (
                  <AlertTriangle className="h-3 w-3" />
                ) : isProtected ? (
                  <Shield className="h-3 w-3" />
                ) : (
                  <Crosshair className="h-3 w-3" />
                )
              }
            >
              {statusLabel[territory.status]}
            </Badge>
          </div>

          <div className="mt-3 flex items-baseline justify-between border-t border-border-subtle pt-2.5">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-lg font-bold tabular-nums text-text-primary">
                {formatArea(territory.areaM2, units)}
              </span>
              {typeof weeklyDeltaPct === 'number' && (
                <span className="font-mono text-xs font-medium text-territory-player">
                  +{weeklyDeltaPct.toFixed(1)}% this week
                </span>
              )}
            </div>
            {territory.lastExpandedAt && (
              <span className="text-[11px] text-text-muted">
                {new Date(territory.lastExpandedAt).toLocaleDateString()}
              </span>
            )}
          </div>
        </div>
      </div>
    </button>
  );
}
