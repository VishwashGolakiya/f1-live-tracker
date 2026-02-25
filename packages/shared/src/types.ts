export type PitStatus = 'NONE' | 'IN_PIT' | 'OUT_LAP';
export type TireCompound = 'SOFT' | 'MEDIUM' | 'HARD' | 'INTER' | 'WET';
export type FlagState = 'GREEN' | 'YELLOW' | 'SC' | 'RED' | 'VSC';

export interface Driver {
  driverId: string;
  code: string;
  firstName: string;
  lastName: string;
  number: number;
  teamName: string;
  teamColor: string;
}

export interface CarPosition {
  driverId: string;
  t: number;
  x: number;
  y: number;
  speedKph: number;
  lap: number;
  timestampMs: number;
}

export interface Timing {
  driverId: string;
  position: number;
  gapToLeaderSec: number;
  intervalSec: number;
  lastLapSec: number;
  bestLapSec: number;
  sector1Sec?: number;
  sector2Sec?: number;
  sector3Sec?: number;
  pitStatus: PitStatus;
  tireCompound: TireCompound;
}

export interface SessionState {
  sessionId: string;
  flag: FlagState;
  lap: number;
  totalLaps: number;
  elapsedSec: number;
}

export interface RaceState {
  drivers: Driver[];
  positions: Record<string, CarPosition>;
  timing: Record<string, Timing>;
  session: SessionState;
}

export type RaceEventType =
  | 'PIT_IN'
  | 'PIT_OUT'
  | 'FASTEST_LAP'
  | 'FLAG_CHANGE'
  | 'OVERTAKE';

export interface RaceEvent {
  type: RaceEventType;
  driverId?: string;
  message: string;
  timestampMs: number;
}

export interface DeltaPayload {
  positions?: CarPosition[];
  timing?: Timing[];
  session?: SessionState;
  events?: RaceEvent[];
}

export type OutboundMessage =
  | { type: 'snapshot'; data: RaceState }
  | { type: 'delta'; data: DeltaPayload }
  | { type: 'pong'; timestampMs: number };

export type InboundMessage =
  | { type: 'subscribe'; drivers?: string[]; rate?: 'LOW' | 'NORMAL' | 'HIGH' }
  | { type: 'ping'; timestampMs?: number };

export interface ReplayFrame {
  timestampMs: number;
  delta: DeltaPayload;
}
