import { create } from 'zustand';
import type { PublicUserSummary } from '@perimeter/shared';

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: PublicUserSummary | null;
  hasCompletedOnboarding: boolean;
  setSession: (payload: {
    accessToken: string;
    refreshToken: string;
    user: PublicUserSummary;
  }) => void;
  setUser: (user: PublicUserSummary) => void;
  completeOnboarding: () => void;
  clearSession: () => void;
}

const STORAGE_KEY = 'perimeter_auth_session_v1';
const ONBOARDING_KEY = 'perimeter_onboarding_done_v1';

function loadInitialSession(): Pick<AuthState, 'accessToken' | 'refreshToken' | 'user'> {
  if (typeof window === 'undefined') {
    return { accessToken: null, refreshToken: null, user: null };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { accessToken: null, refreshToken: null, user: null };
    return JSON.parse(raw) as Pick<AuthState, 'accessToken' | 'refreshToken' | 'user'>;
  } catch {
    return { accessToken: null, refreshToken: null, user: null };
  }
}

function loadOnboarding(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(ONBOARDING_KEY) === 'true';
}

const initial = loadInitialSession();

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: initial.accessToken,
  refreshToken: initial.refreshToken,
  user: initial.user,
  hasCompletedOnboarding: loadOnboarding(),
  setSession: ({ accessToken, refreshToken, user }) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ accessToken, refreshToken, user }),
      );
    }
    set({ accessToken, refreshToken, user });
  },
  setUser: (user) => {
    set((state) => {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            accessToken: state.accessToken,
            refreshToken: state.refreshToken,
            user,
          }),
        );
      }
      return { user };
    });
  },
  completeOnboarding: () => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(ONBOARDING_KEY, 'true');
    }
    set({ hasCompletedOnboarding: true });
  },
  clearSession: () => {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(STORAGE_KEY);
    }
    set({ accessToken: null, refreshToken: null, user: null });
  },
}));
