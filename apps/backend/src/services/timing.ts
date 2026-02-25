import type { Timing } from '@f1-tracker/shared';

export interface DriverTimingInternal {
  driverId: string;
  cumulativeSec: number;
  lap: number;
  lastLapSec: number;
  bestLapSec: number;
  tireCompound: Timing['tireCompound'];
  pitStatus: Timing['pitStatus'];
}

export const buildTiming = (rows: DriverTimingInternal[]): Timing[] => {
  const sorted = [...rows].sort((a, b) => (b.lap === a.lap ? b.cumulativeSec - a.cumulativeSec : b.lap - a.lap));
  const leader = sorted[0];

  return sorted.map((row, idx) => ({
    driverId: row.driverId,
    position: idx + 1,
    gapToLeaderSec: idx === 0 ? 0 : Number((row.cumulativeSec - leader.cumulativeSec).toFixed(3)),
    intervalSec:
      idx === 0 ? 0 : Number((row.cumulativeSec - sorted[idx - 1].cumulativeSec).toFixed(3)),
    lastLapSec: row.lastLapSec,
    bestLapSec: row.bestLapSec,
    pitStatus: row.pitStatus,
    tireCompound: row.tireCompound,
  }));
};
