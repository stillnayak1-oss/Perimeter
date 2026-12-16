import { ArrowLeft } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';

function resolveFallbackRoute(pathname: string): string {
  if (/^\/territories\/[^/]+\/history/.test(pathname)) return '/territories';
  if (pathname.startsWith('/privacy')) return '/settings';
  if (pathname.startsWith('/activity/result') || pathname.startsWith('/activity/active')) {
    return '/activities';
  }
  if (/^\/profile\/[^/]+/.test(pathname)) return '/players';
  if (pathname === '/register' || pathname === '/reset-password') return '/login';
  return '/home';
}

export interface BackButtonProps {
  fallbackTo?: string;
  className?: string;
}

export function BackButton({ fallbackTo, className = '' }: BackButtonProps) {
  const navigate = useNavigate();
  const location = useLocation();

  const handleBack = () => {
    const historyIdx = (window.history.state as { idx?: number } | null)?.idx;
    if (typeof historyIdx === 'number' && historyIdx > 0) {
      navigate(-1);
      return;
    }
    navigate(fallbackTo ?? resolveFallbackRoute(location.pathname));
  };

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label="Go back"
      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 text-xs font-medium text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary ${className}`}
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      <span>Back</span>
    </button>
  );
}
