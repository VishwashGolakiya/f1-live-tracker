import { describe, expect, it } from 'vitest';
import { buildTiming } from '../src/services/timing.js';

describe('timing calculations', () => {
  it('sorts by lap then cumulative time and computes gaps', () => {
    const out = buildTiming([
      {
        driverId: 'a',
        cumulativeSec: 120,
        lap: 2,
        lastLapSec: 60,
        bestLapSec: 59,
        pitStatus: 'NONE',
        tireCompound: 'SOFT',
      },
      {
        driverId: 'b',
        cumulativeSec: 118,
        lap: 2,
        lastLapSec: 61,
        bestLapSec: 60,
        pitStatus: 'NONE',
        tireCompound: 'MEDIUM',
      },
      {
        driverId: 'c',
        cumulativeSec: 90,
        lap: 1,
        lastLapSec: 90,
        bestLapSec: 90,
        pitStatus: 'NONE',
        tireCompound: 'HARD',
      },
    ]);
    expect(out[0].driverId).toBe('a');
    expect(out[1].gapToLeaderSec).toBe(-2);
    expect(out[2].position).toBe(3);
  });
});
