import type {
  CarPosition,
  DeltaPayload,
  Driver,
  FlagState,
  RaceEvent,
  RaceState,
  Timing,
} from '@f1-tracker/shared';
import seedrandom from 'seedrandom';
import { pointAt } from '../services/track.js';
import { buildTiming, type DriverTimingInternal } from '../services/timing.js';
import type { Provider } from './types.js';

interface SimDriver {
  driver: Driver;
  t: number;
  speed: number;
  lap: number;
  cumulativeSec: number;
  lastLapSec: number;
  bestLapSec: number;
  tireCompound: Timing['tireCompound'];
  pitStatus: Timing['pitStatus'];
}

const TEAMS = [
  ['Red Bull', '#3671C6'],
  ['Ferrari', '#F91536'],
  ['Mercedes', '#27F4D2'],
  ['McLaren', '#FF8000'],
  ['Aston Martin', '#229971'],
  ['Alpine', '#0090FF'],
  ['Williams', '#64C4FF'],
  ['RB', '#6692FF'],
  ['Sauber', '#52E252'],
  ['Haas', '#B6BABD'],
];

export class SimulatorProvider implements Provider {
  readonly name = 'simulator';
  private posTimer?: NodeJS.Timeout;
  private timingTimer?: NodeJS.Timeout;
  private sessionTimer?: NodeJS.Timeout;
  private eventTimer?: NodeJS.Timeout;
  private simDrivers: SimDriver[];
  private session: RaceState['session'];
  private flag: FlagState = 'GREEN';

  constructor(private readonly seed: string) {
    this.simDrivers = this.createDrivers();
    this.session = {
      sessionId: 'sim-race-1',
      flag: 'GREEN',
      lap: 1,
      totalLaps: 58,
      elapsedSec: 0,
    };
  }

  private createDrivers(): SimDriver[] {
    const rng = seedrandom(this.seed);
    const compounds: Timing['tireCompound'][] = ['SOFT', 'MEDIUM', 'HARD'];
    return Array.from({ length: 20 }).map((_, idx) => {
      const team = TEAMS[Math.floor(idx / 2)];
      const driver: Driver = {
        driverId: `drv-${idx + 1}`,
        code: `D${String(idx + 1).padStart(2, '0')}`,
        firstName: `Driver`,
        lastName: `${idx + 1}`,
        number: idx + 1,
        teamName: team[0],
        teamColor: team[1],
      };
      return {
        driver,
        t: idx / 20,
        speed: 210 + rng() * 40,
        lap: 1,
        cumulativeSec: -idx * 0.3,
        lastLapSec: 92 + rng() * 4,
        bestLapSec: 92 + rng() * 4,
        tireCompound: compounds[idx % compounds.length],
        pitStatus: 'NONE',
      } satisfies SimDriver;
    });
  }

  getInitialState(): RaceState {
    const positions = Object.fromEntries(this.simDrivers.map((s) => [s.driver.driverId, this.toPosition(s, Date.now())]));
    const timings = Object.fromEntries(this.toTiming().map((t) => [t.driverId, t]));
    return { drivers: this.simDrivers.map((s) => s.driver), positions, timing: timings, session: this.session };
  }

  start(onDelta: (delta: DeltaPayload, timestampMs: number) => void): void {
    this.posTimer = setInterval(() => {
      const now = Date.now();
      for (const d of this.simDrivers) {
        const boost = this.flag === 'SC' || this.flag === 'YELLOW' ? 0.6 : 1;
        d.t += ((d.speed * boost) / 3600) * 0.02;
        d.cumulativeSec += 0.1;
        if (d.t >= 1) {
          d.t -= 1;
          d.lap += 1;
          d.lastLapSec = 88 + Math.random() * 8;
          d.bestLapSec = Math.min(d.bestLapSec, d.lastLapSec);
        }
      }
      const positions = this.simDrivers.map((d) => this.toPosition(d, now));
      onDelta({ positions }, now);
    }, 100);

    this.timingTimer = setInterval(() => {
      onDelta({ timing: this.toTiming() }, Date.now());
    }, 500);

    this.sessionTimer = setInterval(() => {
      this.session = {
        ...this.session,
        elapsedSec: this.session.elapsedSec + 1,
        lap: Math.max(...this.simDrivers.map((d) => d.lap)),
        flag: this.flag,
      };
      onDelta({ session: this.session }, Date.now());
    }, 1000);

    this.eventTimer = setInterval(() => {
      const events: RaceEvent[] = [];
      const r = Math.random();
      if (r < 0.18) {
        const driver = this.simDrivers[Math.floor(Math.random() * this.simDrivers.length)];
        driver.pitStatus = driver.pitStatus === 'NONE' ? 'IN_PIT' : 'OUT_LAP';
        events.push({
          type: driver.pitStatus === 'IN_PIT' ? 'PIT_IN' : 'PIT_OUT',
          driverId: driver.driver.driverId,
          message: `${driver.driver.code} ${driver.pitStatus === 'IN_PIT' ? 'enters pits' : 'exits pits'}`,
          timestampMs: Date.now(),
        });
      } else if (r < 0.28) {
        const flags: FlagState[] = ['GREEN', 'YELLOW', 'SC', 'VSC'];
        this.flag = flags[Math.floor(Math.random() * flags.length)];
        events.push({
          type: 'FLAG_CHANGE',
          message: `Flag changed to ${this.flag}`,
          timestampMs: Date.now(),
        });
      } else if (r < 0.45) {
        const fastest = [...this.simDrivers].sort((a, b) => a.bestLapSec - b.bestLapSec)[0];
        events.push({
          type: 'FASTEST_LAP',
          driverId: fastest.driver.driverId,
          message: `${fastest.driver.code} sets fastest lap ${fastest.bestLapSec.toFixed(3)}s`,
          timestampMs: Date.now(),
        });
      }
      if (events.length) onDelta({ events }, Date.now());
    }, 4000);
  }

  stop(): void {
    for (const timer of [this.posTimer, this.timingTimer, this.sessionTimer, this.eventTimer]) {
      if (timer) clearInterval(timer);
    }
  }

  private toPosition(d: SimDriver, now: number): CarPosition {
    const point = pointAt(d.t);
    return {
      driverId: d.driver.driverId,
      t: d.t,
      x: point.x,
      y: point.y,
      speedKph: d.speed,
      lap: d.lap,
      timestampMs: now,
    };
  }

  private toTiming(): Timing[] {
    const rows: DriverTimingInternal[] = this.simDrivers.map((d) => ({
      driverId: d.driver.driverId,
      cumulativeSec: d.cumulativeSec,
      lap: d.lap,
      lastLapSec: d.lastLapSec,
      bestLapSec: d.bestLapSec,
      pitStatus: d.pitStatus,
      tireCompound: d.tireCompound,
    }));
    return buildTiming(rows);
  }
}
