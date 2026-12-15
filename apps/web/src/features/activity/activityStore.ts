import { create } from 'zustand';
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

export const useActivityStore = create<ActivityStore>((set) => ({
  machine: initialActivityState,
  dispatch: (action) =>
    set((state) => ({
      machine: activityReducer(state.machine, action),
    })),
}));
