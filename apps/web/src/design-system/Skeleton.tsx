import { cn } from '@/lib/a11y';

export interface SkeletonProps {
  className?: string;
  label?: string;
}

export function Skeleton({ className, label = 'Loading content' }: SkeletonProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className={cn('animate-pulse rounded-md bg-slate-800/80', className)}
    />
  );
}
