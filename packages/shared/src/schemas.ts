import { z } from 'zod';

export const driverSchema = z.object({
  driverId: z.string(),
  code: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  number: z.number().int(),
  teamName: z.string(),
  teamColor: z.string().regex(/^#?[a-fA-F0-9]{6}$/),
});

export const carPositionSchema = z.object({
  driverId: z.string(),
  t: z.number().min(0).max(1),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  speedKph: z.number(),
  lap: z.number().int(),
  timestampMs: z.number().int(),
});

export const timingSchema = z.object({
  driverId: z.string(),
  position: z.number().int().positive(),
  gapToLeaderSec: z.number(),
  intervalSec: z.number(),
  lastLapSec: z.number(),
  bestLapSec: z.number(),
  sector1Sec: z.number().optional(),
  sector2Sec: z.number().optional(),
  sector3Sec: z.number().optional(),
  pitStatus: z.enum(['NONE', 'IN_PIT', 'OUT_LAP']),
  tireCompound: z.enum(['SOFT', 'MEDIUM', 'HARD', 'INTER', 'WET']),
});

export const sessionSchema = z.object({
  sessionId: z.string(),
  flag: z.enum(['GREEN', 'YELLOW', 'SC', 'RED', 'VSC']),
  lap: z.number().int(),
  totalLaps: z.number().int(),
  elapsedSec: z.number(),
});

export const raceEventSchema = z.object({
  type: z.enum(['PIT_IN', 'PIT_OUT', 'FASTEST_LAP', 'FLAG_CHANGE', 'OVERTAKE']),
  driverId: z.string().optional(),
  message: z.string(),
  timestampMs: z.number().int(),
});

export const raceStateSchema = z.object({
  drivers: z.array(driverSchema),
  positions: z.record(carPositionSchema),
  timing: z.record(timingSchema),
  session: sessionSchema,
});

export const deltaSchema = z.object({
  positions: z.array(carPositionSchema).optional(),
  timing: z.array(timingSchema).optional(),
  session: sessionSchema.optional(),
  events: z.array(raceEventSchema).optional(),
});

export const outboundSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('snapshot'), data: raceStateSchema }),
  z.object({ type: z.literal('delta'), data: deltaSchema }),
  z.object({ type: z.literal('pong'), timestampMs: z.number().int() }),
]);

export const inboundSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('subscribe'),
    drivers: z.array(z.string()).optional(),
    rate: z.enum(['LOW', 'NORMAL', 'HIGH']).optional(),
  }),
  z.object({ type: z.literal('ping'), timestampMs: z.number().int().optional() }),
]);
