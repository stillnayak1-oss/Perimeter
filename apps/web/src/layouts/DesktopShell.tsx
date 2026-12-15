import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/a11y';
import { PRIMARY_NAV_ITEMS, SECONDARY_NAV_ITEMS } from './navItems';

export interface DesktopShellProps {
  header?: ReactNode;
  children: ReactNode;
  unreadNotifications?: number;
}

export function DesktopShell({
  header,
  children,
  unreadNotifications = 0,
}: DesktopShellProps) {
  return (
    <div className="hidden min-h-screen bg-bg-canvas text-text-primary lg:flex">
      <aside className="sticky top-0 flex h-screen w-64 shrink-0 flex-col justify-between border-r border-border-subtle bg-bg-surface p-4">
        <div>
          <div className="mb-6 flex items-center gap-3 px-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-territory-player/15 font-mono text-sm font-bold text-territory-player border border-territory-player/30">
              PM
            </div>
            <div>
              <p className="text-sm font-bold tracking-wide text-text-primary">PERIMETER</p>
              <p className="text-[11px] text-text-muted">Territory Control</p>
            </div>
          </div>

          <nav aria-label="Primary desktop navigation" className="space-y-1">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                      item.isPrimaryAction
                        ? 'my-2 bg-territory-player text-slate-950 shadow-glowPlayer hover:brightness-110'
                        : isActive
                          ? 'bg-bg-elevated text-territory-player border border-border-subtle'
                          : 'text-text-secondary hover:bg-bg-elevated hover:text-text-primary',
                    )
                  }
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{item.isPrimaryAction ? 'Start Activity' : item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="my-4 border-t border-border-subtle pt-4">
            <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              Operations
            </p>
            <nav aria-label="Secondary desktop navigation" className="space-y-1">
              {SECONDARY_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      cn(
                        'flex min-h-[44px] items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-bg-elevated text-territory-player border border-border-subtle'
                          : 'text-text-secondary hover:bg-bg-elevated hover:text-text-primary',
                      )
                    }
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {item.to === '/notifications' && unreadNotifications > 0 && (
                      <span className="rounded-full bg-territory-attack px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                        {unreadNotifications}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </nav>
          </div>
        </div>

        <div className="rounded-lg border border-border-subtle bg-bg-elevated/70 p-3 text-xs text-text-muted">
          <p className="font-semibold text-text-secondary">MOVE → CAPTURE → OWN</p>
          <p className="mt-0.5">Server-verified PostGIS territory control</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {header && (
          <header className="sticky top-0 z-20 border-b border-border-subtle bg-bg-surface/95 px-6 py-3 backdrop-blur">
            {header}
          </header>
        )}
        <main className="mx-auto w-full max-w-[1600px] flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
