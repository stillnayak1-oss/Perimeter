import { ChevronDown, ChevronUp, Layers } from 'lucide-react';
import { useState } from 'react';

const LEGEND_ITEMS = [
  { label: 'Your Territory', dotClass: 'bg-territory-player', pattern: 'Solid border' },
  { label: 'Opponent Territory', dotClass: 'bg-territory-opponent', pattern: 'Dashed border' },
  { label: 'Neutral', dotClass: 'bg-territory-neutral', pattern: 'Unclaimed' },
  { label: 'Capture Zone', dotClass: 'bg-territory-capture', pattern: 'Contested' },
  { label: 'Under Attack', dotClass: 'bg-territory-attack', pattern: 'Alert border' },
  { label: 'Protected Shield', dotClass: 'bg-territory-protected', pattern: 'Shielded' },
  { label: 'Your Route', lineClass: 'bg-map-route', pattern: 'Live trail' },
  { label: 'Your Location', ringClass: 'bg-map-location ring-2 ring-white', pattern: 'GPS beacon' },
];

export function MapLegend() {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-lg border border-border-strong bg-bg-surface text-xs shadow-floating">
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
                {item.lineClass ? (
                  <span className={`inline-block h-1 w-3.5 rounded-full ${item.lineClass}`} />
                ) : item.ringClass ? (
                  <span className={`inline-block h-2.5 w-2.5 rounded-full ${item.ringClass}`} />
                ) : (
                  <span className={`inline-block h-3 w-3 rounded-sm ${item.dotClass}`} />
                )}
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
