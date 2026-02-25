import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SessionBar } from '../src/components/SessionBar';
import { useRaceStore } from '../src/store/raceStore';

describe('SessionBar', () => {
  it('renders lap and flag', () => {
    useRaceStore.getState().setSnapshot({
      drivers: [],
      positions: {},
      timing: {},
      session: { sessionId: 'x', flag: 'GREEN', lap: 2, totalLaps: 10, elapsedSec: 5 },
    });
    render(<SessionBar />);
    expect(screen.getByText(/Lap 2\/10/)).toBeTruthy();
  });
});
