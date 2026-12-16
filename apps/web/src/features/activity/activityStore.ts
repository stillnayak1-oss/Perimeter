import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  activityReducer,
  initialActivityState,
  type ActivityMachineAction,
  type ActivityMachineState,
} from './activityMachine';

interface ActivityStore {
  machine: ActivityMachineState;
  dispatch: (action: ActivityMachineAction) => void;
}

export const useActivityStore = create<ActivityStore>()(
  persist(
    (set) => ({
      machine: initialActivityState,
      dispatch: (action) =>
        set((state) => ({
          machine: activityReducer(state.machine, action),
        })),
    }),
    {
      name: 'perimeter_active_activity_v1',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => {
        const { phase } = state.machine;
        if (phase !== 'recording' && phase !== 'paused' && phase !== 'finishing') {
          return { machine: initialActivityState };
        }
        return {
          machine: {
            ...state.machine,
            phase: phase === 'finishing' ? 'paused' : phase,
            points: state.machine.points.slice(-1800),
          },
        };
      },
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        const m = state.machine;
        if (m.phase === 'recording') {
          state.dispatch({ type: 'TICK_SECOND', nowMs: Date.now() });
        }
      },
    },
  ),
);
