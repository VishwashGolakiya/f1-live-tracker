import type { DeltaPayload, RaceState } from '@f1-tracker/shared';
import type { Provider } from './types.js';

export class OpenF1Provider implements Provider {
  readonly name = 'openf1';
  constructor(private readonly fallbackState: RaceState) {}
  getInitialState(): RaceState {
    return this.fallbackState;
  }
  start(_onDelta: (delta: DeltaPayload, timestampMs: number) => void): void {
    throw new Error('OpenF1 provider not enabled in this MVP build.');
  }
  stop(): void {}
}
