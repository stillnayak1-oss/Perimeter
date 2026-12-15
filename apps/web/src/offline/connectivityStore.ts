import { create } from 'zustand';

export type SyncBannerState = 'offline' | 'syncing' | 'synced';

interface ConnectivityState {
  isOnline: boolean;
  syncState: SyncBannerState;
  pendingCount: number;
  setOnline: (online: boolean) => void;
  setSyncState: (state: SyncBannerState) => void;
  setPendingCount: (count: number) => void;
}

const initialOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

export const useConnectivityStore = create<ConnectivityState>((set) => ({
  isOnline: initialOnline,
  syncState: initialOnline ? 'synced' : 'offline',
  pendingCount: 0,
  setOnline: (isOnline) =>
    set((s) => ({
      isOnline,
      syncState: !isOnline ? 'offline' : s.pendingCount > 0 ? 'syncing' : 'synced',
    })),
  setSyncState: (syncState) => set({ syncState }),
  setPendingCount: (pendingCount) => set({ pendingCount }),
}));
