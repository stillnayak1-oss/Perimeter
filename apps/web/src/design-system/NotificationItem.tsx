import type { ReactNode } from 'react';
import type { NotificationDto } from '@perimeter/shared';
import { Bell, ShieldAlert, Swords, Trophy, UserPlus, Sparkles } from 'lucide-react';
import { cn } from '@/lib/a11y';

export interface NotificationItemProps {
  notification: NotificationDto;
  onMarkRead?: (id: string) => void;
  actions?: ReactNode;
}

const iconByType: Record<NotificationDto['type'], typeof Bell> = {
  territory_challenged: ShieldAlert,
  territory_captured: Swords,
  territory_expanded: Sparkles,
  capture_defended: ShieldAlert,
  achievement_unlocked: Trophy,
  friend_request: UserPlus,
};

export function NotificationItem({ notification, onMarkRead, actions }: NotificationItemProps) {
  const Icon = iconByType[notification.type] ?? Bell;
  const unread = !notification.readAt;

  return (
    <div
      className={cn(
        'w-full rounded-lg border p-3.5 text-left transition-all duration-micro',
        unread
          ? 'border-territory-captured/40 bg-bg-elevated'
          : 'border-border-subtle bg-bg-surface opacity-85 hover:opacity-100',
      )}
    >
      <button
        type="button"
        onClick={() => onMarkRead?.(notification.id)}
        className="flex w-full items-start gap-3 text-left min-h-[44px]"
      >
        <div
          className={cn(
            'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
            unread ? 'bg-cyan-500/15 text-territory-captured' : 'bg-bg-elevated text-text-muted',
          )}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-text-primary">{notification.title}</p>
            {unread && (
              <span className="h-2 w-2 shrink-0 rounded-full bg-territory-captured" aria-label="Unread" />
            )}
          </div>
          <p className="mt-1 text-xs text-text-secondary">{notification.body}</p>
          <p className="mt-1.5 text-[11px] text-text-muted">
            {new Date(notification.createdAt).toLocaleString()}
          </p>
        </div>
      </button>
      {actions && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-12">
          {actions}
        </div>
      )}
    </div>
  );
}
