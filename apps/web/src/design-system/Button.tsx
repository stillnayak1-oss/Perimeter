import { Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { forwardRef } from 'react';
import { cn } from '@/lib/a11y';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'capture';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  active?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-territory-player text-slate-950 hover:brightness-110 active:scale-[0.98] shadow-glowPlayer',
  secondary:
    'bg-bg-elevated text-text-primary border border-border-strong hover:bg-slate-800 active:scale-[0.98]',
  danger:
    'bg-territory-attack text-white hover:brightness-110 active:scale-[0.98] shadow-glowAttack',
  capture:
    'bg-territory-capture text-slate-950 hover:brightness-110 active:scale-[0.98] font-semibold',
  ghost:
    'bg-transparent text-text-secondary hover:bg-bg-elevated hover:text-text-primary active:scale-[0.98]',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] px-3 py-2 text-sm',
  md: 'min-h-[44px] px-4 py-2.5 text-sm',
  lg: 'min-h-[52px] px-6 py-3 text-base',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    active = false,
    disabled,
    leftIcon,
    rightIcon,
    children,
    className,
    type = 'button',
    ...props
  },
  ref,
) {
  const isDisabled = disabled || loading;

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      data-active={active || undefined}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-md font-medium transition-all duration-micro select-none',
        'disabled:opacity-45 disabled:pointer-events-none',
        variantClasses[variant],
        sizeClasses[size],
        active && 'ring-2 ring-territory-captured',
        className,
      )}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : leftIcon}
      <span>{children}</span>
      {!loading && rightIcon}
    </button>
  );
});
