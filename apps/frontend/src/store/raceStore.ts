import type { DeltaPayload, RaceEvent, RaceState } from '@f1-tracker/shared';
import { create } from 'zustand';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

interface ReplayState {
  mode: 'live' | 'replay';
  cursorMs: number;
  speed: 0.5 | 1 | 2;
}

interface AppState {
  raceState: RaceState | null;
  selectedDriverId?: string;
  connectionStatus: ConnectionStatus;
  events: RaceEvent[];
  replay: ReplayState;
  setSnapshot: (state: RaceState) => void;
  applyDelta: (delta: DeltaPayload) => void;
  selectDriver: (driverId?: string) => void;
  setConnectionStatus: (s: ConnectionStatus) => void;
  setReplay: (partial: Partial<ReplayState>) => void;
}

export const useRaceStore = create<AppState>((set) => ({
  raceState: null,
  connectionStatus: 'connecting',
  events: [],
  replay: { mode: 'live', cursorMs: Date.now(), speed: 1 },
  setSnapshot: (raceState) => set({ raceState }),
  applyDelta: (delta) =>
    set((state) => {
      if (!state.raceState) return {};
      const next = structuredClone(state.raceState);
      delta.positions?.forEach((p) => (next.positions[p.driverId] = p));
      delta.timing?.forEach((t) => (next.timing[t.driverId] = t));
      if (delta.session) next.session = delta.session;
      const events = [...(delta.events ?? []), ...state.events].slice(0, 10);
      return { raceState: next, events };
    }),
  selectDriver: (selectedDriverId) => set({ selectedDriverId }),
  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),
  setReplay: (partial) => set((s) => ({ replay: { ...s.replay, ...partial } })),
}));
