import { cn, getInitials } from '@/lib/a11y';

export interface AvatarProps {
  src?: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  className?: string;
}

const sizeClasses = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-16 w-16 text-lg',
};

export function Avatar({ src, name, size = 'md', online, className }: AvatarProps) {
  return (
    <div className={cn('relative inline-flex shrink-0', className)}>
      {src ? (
        <img
          src={src}
          alt={name}
          className={cn(
            'rounded-full object-cover border border-border-strong bg-bg-elevated',
            sizeClasses[size],
          )}
        />
      ) : (
        <div
          aria-label={name}
          className={cn(
            'flex items-center justify-center rounded-full border border-border-strong bg-bg-elevated font-semibold text-territory-player',
            sizeClasses[size],
          )}
        >
          {getInitials(name)}
        </div>
      )}
      {online !== undefined && (
        <span
          aria-label={online ? 'Active now' : 'Offline'}
          className={cn(
            'absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-bg-surface',
            online ? 'bg-status-success' : 'bg-slate-500',
          )}
        />
      )}
    </div>
  );
}
