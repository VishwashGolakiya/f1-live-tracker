import { describe, expect, it } from 'vitest';
import { useRaceStore } from '../src/store/raceStore';

describe('frontend store', () => {
  it('accepts snapshot and delta', () => {
    const store = useRaceStore.getState();
    store.setSnapshot({
      drivers: [],
      positions: {},
      timing: {},
      session: { sessionId: 'x', flag: 'GREEN', lap: 1, totalLaps: 1, elapsedSec: 0 },
    });
    store.applyDelta({ session: { sessionId: 'x', flag: 'YELLOW', lap: 1, totalLaps: 1, elapsedSec: 1 } });
    expect(useRaceStore.getState().raceState?.session.flag).toBe('YELLOW');
  });
});
