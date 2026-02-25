import { formatLapTime } from '@f1-tracker/shared';
import { useMemo } from 'react';
import { useRaceStore } from '../store/raceStore';

export const Leaderboard = () => {
  const state = useRaceStore((s) => s.raceState);
  const selected = useRaceStore((s) => s.selectedDriverId);
  const select = useRaceStore((s) => s.selectDriver);

  const rows = useMemo(() => {
    if (!state) return [];
    return Object.values(state.timing)
      .sort((a, b) => a.position - b.position)
      .map((timing) => ({
        timing,
        driver: state.drivers.find((d) => d.driverId === timing.driverId),
      }));
  }, [state]);

  return (
    <table className="leaderboard">
      <thead>
        <tr><th>Pos</th><th>Driver</th><th>Gap</th><th>Int</th><th>Last</th><th>Best</th><th>Pit</th><th>Tire</th></tr>
      </thead>
      <tbody>
        {rows.map(({ timing, driver }) => (
          <tr
            key={timing.driverId}
            onClick={() => select(timing.driverId)}
            className={selected === timing.driverId ? 'selected' : ''}
          >
            <td>{timing.position}</td>
            <td><span style={{ color: driver?.teamColor }}>{driver?.code}</span> #{driver?.number}</td>
            <td>{timing.gapToLeaderSec.toFixed(3)}</td>
            <td>{timing.intervalSec.toFixed(3)}</td>
            <td>{formatLapTime(timing.lastLapSec)}</td>
            <td>{formatLapTime(timing.bestLapSec)}</td>
            <td>{timing.pitStatus}</td>
            <td>{timing.tireCompound}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};
