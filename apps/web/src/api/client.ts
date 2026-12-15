import { PerimeterApiClient } from '@perimeter/shared';
import { useAuthStore } from '@/features/auth/authStore';

export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true';

export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
export const WS_BASE_URL = import.meta.env.VITE_WS_URL || API_BASE_URL;

const refreshClient = new PerimeterApiClient({
  baseUrl: API_BASE_URL,
  getAccessToken: () => null,
});

export const apiClient: PerimeterApiClient = new PerimeterApiClient({
  baseUrl: API_BASE_URL,
  getAccessToken: () => useAuthStore.getState().accessToken,
  onRefreshToken: async (): Promise<string | null> => {
    const { refreshToken, setSession, clearSession } = useAuthStore.getState();
    if (!refreshToken) return null;
    try {
      const refreshed = await refreshClient.refresh({ refreshToken });
      setSession({
        accessToken: refreshed.accessToken,
        refreshToken: refreshed.refreshToken,
        user: refreshed.user,
      });
      return refreshed.accessToken;
    } catch {
      clearSession();
      return null;
    }
  },
});
