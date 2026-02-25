import type { DeltaPayload, RaceState } from '@f1-tracker/shared';
import { RingBuffer } from './ringBuffer.js';

export class RaceStore {
  private state: RaceState;
  private replay: RingBuffer;

  constructor(initialState: RaceState, replayMinutes: number) {
    this.state = initialState;
    this.replay = new RingBuffer(replayMinutes * 60_000);
  }

  getState(): RaceState {
    return this.state;
  }

  applyDelta(delta: DeltaPayload, timestampMs: number): void {
    if (delta.positions) {
      for (const p of delta.positions) this.state.positions[p.driverId] = p;
    }
    if (delta.timing) {
      for (const t of delta.timing) this.state.timing[t.driverId] = t;
    }
    if (delta.session) {
      this.state.session = delta.session;
    }
    this.replay.add({ timestampMs, delta });
  }

  replayRange(fromMs: number, toMs: number) {
    return this.replay.range(fromMs, toMs);
  }
}
