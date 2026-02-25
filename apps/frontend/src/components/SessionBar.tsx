import { useRaceStore } from '../store/raceStore';

export const SessionBar = () => {
  const session = useRaceStore((s) => s.raceState?.session);
  const connection = useRaceStore((s) => s.connectionStatus);
  const replay = useRaceStore((s) => s.replay);
  const setReplay = useRaceStore((s) => s.setReplay);

  if (!session) return null;

  return (
    <header className="session-bar">
      <div>Flag: <b>{session.flag}</b></div>
      <div>Lap {session.lap}/{session.totalLaps}</div>
      <div>Elapsed: {Math.floor(session.elapsedSec)}s</div>
      <div>Status: {connection}</div>
      <button onClick={() => setReplay({ mode: replay.mode === 'live' ? 'replay' : 'live' })}>
        {replay.mode === 'live' ? 'LIVE' : 'REPLAY'}
      </button>
    </header>
  );
};
