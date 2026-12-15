export type BreakpointTier = 'mobile' | 'tablet' | 'desktop' | 'large';

export function resolveBreakpointTier(width: number): BreakpointTier {
  if (width >= 1920) return 'large';
  if (width >= 1024) return 'desktop';
  if (width >= 768) return 'tablet';
  return 'mobile';
}

export function prefersReducedMotion(userReducedMotion?: boolean): boolean {
  if (userReducedMotion) return true;
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
