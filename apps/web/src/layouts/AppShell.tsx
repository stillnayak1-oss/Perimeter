import type { ReactNode } from 'react';
import { DesktopShell } from './DesktopShell';
import { MobileShell } from './MobileShell';
import { TabletShell } from './TabletShell';

export interface AppShellProps {
  header?: ReactNode;
  children: ReactNode;
  unreadNotifications?: number;
}

export function AppShell({ header, children, unreadNotifications = 0 }: AppShellProps) {
  return (
    <>
      <MobileShell header={header} unreadNotifications={unreadNotifications}>
        {children}
      </MobileShell>
      <TabletShell header={header}>{children}</TabletShell>
      <DesktopShell header={header} unreadNotifications={unreadNotifications}>
        {children}
      </DesktopShell>
    </>
  );
}
