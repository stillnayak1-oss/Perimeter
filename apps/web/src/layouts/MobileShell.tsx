import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/a11y';
import { PRIMARY_NAV_ITEMS } from './navItems';

export interface MobileShellProps {
  header?: ReactNode;
  children: ReactNode;
  unreadNotifications?: number;
}

export function MobileShell({ header, children, unreadNotifications = 0 }: MobileShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-bg-canvas text-text-primary md:hidden">
      {header && (
        <header className="sticky top-0 z-30 border-b border-border-subtle bg-bg-surface/95 px-4 py-2.5 backdrop-blur">
          {header}
        </header>
      )}

      <main className="flex-1 pb-24">{children}</main>

      <nav
        aria-label="Primary mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border-strong bg-bg-surface/95 px-2 pb-safe backdrop-blur"
      >
        <ul className="mx-auto flex max-w-md items-center justify-around py-1.5">
          {PRIMARY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            if (item.isPrimaryAction) {
              return (
                <li key={item.to} className="-mt-5">
                  <NavLink
                    to={item.to}
                    aria-label="Start Activity"
                    className={({ isActive }) =>
                      cn(
                        'flex h-14 w-14 items-center justify-center rounded-full bg-territory-player text-slate-950 shadow-glowPlayer transition-transform duration-micro active:scale-95',
                        isActive && 'ring-2 ring-territory-captured',
                      )
                    }
                  >
                    <Icon className="h-6 w-6 stroke-[2.5]" aria-hidden="true" />
                  </NavLink>
                </li>
              );
            }

            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'relative flex min-h-[44px] min-w-[52px] flex-col items-center justify-center gap-0.5 rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
                      isActive ? 'text-territory-player' : 'text-text-muted hover:text-text-primary',
                    )
                  }
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.to === '/profile' && unreadNotifications > 0 && (
                    <span className="absolute right-2 top-1 h-2 w-2 rounded-full bg-territory-attack" />
                  )}
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
