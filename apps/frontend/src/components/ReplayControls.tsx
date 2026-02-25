import { useRaceStore } from '../store/raceStore';

export const ReplayControls = () => {
  const replay = useRaceStore((s) => s.replay);
  const setReplay = useRaceStore((s) => s.setReplay);

  const loadReplay = async (cursorMs: number) => {
    const now = Date.now();
    const fromMs = now - 600_000 + cursorMs;
    const toMs = fromMs + 10_000;
    const res = await fetch(`/api/replay?fromMs=${fromMs}&toMs=${toMs}`);
    const data = await res.json();
    for (const frame of data.frames ?? []) {
      useRaceStore.getState().applyDelta(frame.delta);
    }
  };

  if (replay.mode !== 'replay') return null;

  return (
    <div className="replay-controls">
      <input
        type="range"
        min={0}
        max={600000}
        step={1000}
        value={replay.cursorMs % 600000}
        onChange={(e) => {
          const cursor = Number(e.target.value);
          setReplay({ cursorMs: cursor });
          loadReplay(cursor);
        }}
      />
      <select value={replay.speed} onChange={(e) => setReplay({ speed: Number(e.target.value) as 0.5 | 1 | 2 })}>
        <option value={0.5}>0.5x</option>
        <option value={1}>1x</option>
        <option value={2}>2x</option>
      </select>
      <button onClick={() => setReplay({ mode: 'live' })}>Jump to Live</button>
    </div>
  );
};
