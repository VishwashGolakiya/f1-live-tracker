import type { DeltaPayload, RaceState } from '@f1-tracker/shared';

export interface Provider {
  readonly name: string;
  start(onDelta: (delta: DeltaPayload, timestampMs: number) => void): void;
  stop(): void;
  getInitialState(): RaceState;
}
