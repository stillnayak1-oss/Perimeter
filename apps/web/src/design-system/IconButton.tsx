import { Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { forwardRef } from 'react';
import { cn } from '@/lib/a11y';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  icon: ReactNode;
  variant?: 'default' | 'primary' | 'danger' | 'ghost';
  active?: boolean;
  loading?: boolean;
}

const variantClasses = {
  default: 'bg-bg-elevated border border-border-subtle text-text-primary hover:bg-slate-800',
  primary: 'bg-territory-player text-slate-950 hover:brightness-110 shadow-glowPlayer',
  danger: 'bg-territory-attack text-white hover:brightness-110',
  ghost: 'bg-transparent text-text-secondary hover:bg-bg-elevated hover:text-text-primary',
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    label,
    icon,
    variant = 'default',
    active = false,
    loading = false,
    disabled,
    className,
    type = 'button',
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      disabled={disabled || loading}
      aria-pressed={active || undefined}
      className={cn(
        'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md transition-all duration-micro',
        'active:scale-95 disabled:opacity-45 disabled:pointer-events-none',
        variantClasses[variant],
        active && 'ring-2 ring-territory-captured bg-slate-800 text-territory-captured',
        className,
      )}
      {...props}
    >
      {loading ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : icon}
    </button>
  );
});
