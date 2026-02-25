import { useEffect } from 'react';
import { EventTicker } from './components/EventTicker';
import { Leaderboard } from './components/Leaderboard';
import { ReplayControls } from './components/ReplayControls';
import { SessionBar } from './components/SessionBar';
import { TrackMap } from './components/TrackMap';
import { startWsClient } from './lib/wsClient';
import { useRaceStore } from './store/raceStore';

const DriverDetails = () => {
  const state = useRaceStore((s) => s.raceState);
  const selected = useRaceStore((s) => s.selectedDriverId);
  if (!state || !selected) return <div className="card">Select a driver</div>;
  const driver = state.drivers.find((d) => d.driverId === selected);
  const timing = state.timing[selected];
  const pos = state.positions[selected];
  if (!driver || !timing || !pos) return null;
  return (
    <div className="card">
      <h3>{driver.firstName} {driver.lastName} ({driver.code})</h3>
      <p>Team: {driver.teamName}</p>
      <p>Position: {timing.position}</p>
      <p>Gap: {timing.gapToLeaderSec.toFixed(3)}s</p>
      <p>Last lap: {timing.lastLapSec.toFixed(3)}s</p>
      <p>Speed: {pos.speedKph.toFixed(1)} kph</p>
      <p>Tire: {timing.tireCompound}</p>
    </div>
  );
};

export default function App() {
  useEffect(() => startWsClient(), []);

  return (
    <div className="app-shell">
      <SessionBar />
      <ReplayControls />
      <main className="main-grid">
        <section>
          <TrackMap />
          <DriverDetails />
        </section>
        <section className="card"><Leaderboard /></section>
      </main>
      <EventTicker />
    </div>
  );
}
