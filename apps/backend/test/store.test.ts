import { describe, expect, it } from 'vitest';
import type { RaceState } from '@f1-tracker/shared';
import { RaceStore } from '../src/store/raceStore.js';

const baseState: RaceState = {
  drivers: [],
  positions: {},
  timing: {},
  session: { sessionId: 'x', flag: 'GREEN', lap: 1, totalLaps: 10, elapsedSec: 0 },
};

describe('race store', () => {
  it('merges delta and stores replay', () => {
    const store = new RaceStore(structuredClone(baseState), 10);
    store.applyDelta(
      {
        session: { sessionId: 'x', flag: 'YELLOW', lap: 2, totalLaps: 10, elapsedSec: 10 },
      },
      1000,
    );

    expect(store.getState().session.flag).toBe('YELLOW');
    expect(store.replayRange(0, 2000)).toHaveLength(1);
  });
});
