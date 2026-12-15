import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/a11y';
import { PRIMARY_NAV_ITEMS, SECONDARY_NAV_ITEMS } from './navItems';

export interface TabletShellProps {
  header?: ReactNode;
  children: ReactNode;
}

export function TabletShell({ header, children }: TabletShellProps) {
  return (
    <div className="hidden min-h-screen bg-bg-canvas text-text-primary md:flex lg:hidden">
      <aside className="sticky top-0 flex h-screen w-20 shrink-0 flex-col items-center justify-between border-r border-border-subtle bg-bg-surface py-4">
        <div className="flex flex-col items-center gap-2">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-territory-player/15 font-mono text-sm font-bold text-territory-player">
            PM
          </div>
          {PRIMARY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                title={item.label}
                aria-label={item.label}
                className={({ isActive }) =>
                  cn(
                    'flex h-12 w-12 items-center justify-center rounded-lg transition-colors',
                    item.isPrimaryAction
                      ? 'bg-territory-player text-slate-950 shadow-glowPlayer'
                      : isActive
                        ? 'bg-bg-elevated text-territory-player'
                        : 'text-text-muted hover:bg-bg-elevated hover:text-text-primary',
                  )
                }
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </NavLink>
            );
          })}
        </div>

        <div className="flex flex-col items-center gap-2">
          {SECONDARY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                title={item.label}
                aria-label={item.label}
                className={({ isActive }) =>
                  cn(
                    'flex h-11 w-11 items-center justify-center rounded-lg transition-colors',
                    isActive
                      ? 'bg-bg-elevated text-territory-player'
                      : 'text-text-muted hover:bg-bg-elevated hover:text-text-primary',
                  )
                }
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </NavLink>
            );
          })}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {header && (
          <header className="sticky top-0 z-20 border-b border-border-subtle bg-bg-surface/95 px-6 py-3 backdrop-blur">
            {header}
          </header>
        )}
        <main className="flex-1 p-5">{children}</main>
      </div>
    </div>
  );
}
