import { describe, expect, it } from 'vitest';
import { driverSchema, formatLapTime } from '../src';

describe('shared helpers', () => {
  it('formats lap time', () => {
    expect(formatLapTime(93.456)).toBe('01:33.456');
  });

  it('validates driver schema', () => {
    const parsed = driverSchema.parse({
      driverId: 'ver',
      code: 'VER',
      firstName: 'Max',
      lastName: 'Verstappen',
      number: 1,
      teamName: 'Red Bull',
      teamColor: '#1e5bc6',
    });
    expect(parsed.code).toBe('VER');
  });
});
