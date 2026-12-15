import { ChevronDown, ChevronUp, Layers } from 'lucide-react';
import { useState } from 'react';

const LEGEND_ITEMS = [
  { label: 'Own Zone', color: 'bg-territory-player', pattern: 'Solid border' },
  { label: 'Opponent Zone', color: 'bg-territory-opponent', pattern: 'Dashed border' },
  { label: 'Under Attack', color: 'bg-territory-attack', pattern: 'Alert dotted' },
  { label: 'Capturing', color: 'bg-territory-capture', pattern: 'Amber pulse' },
  { label: 'Protected Shield', color: 'bg-territory-protected', pattern: 'Shield dash' },
];

export function MapLegend() {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-lg border border-border-strong bg-bg-surface/95 text-xs shadow-floating backdrop-blur">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-2 font-medium text-text-primary"
      >
        <span className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-territory-player" aria-hidden="true" />
          <span>Legend</span>
        </span>
        {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>

      {open && (
        <ul className="space-y-2 border-t border-border-subtle px-3 py-2.5">
          {LEGEND_ITEMS.map((item) => (
            <li key={item.label} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-2 text-text-secondary">
                <span className={`h-3 w-3 rounded-sm ${item.color}`} />
                <span>{item.label}</span>
              </span>
              <span className="text-[11px] text-text-muted">{item.pattern}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
