import { useEffect, useMemo, useRef } from 'react';
import { useRaceStore } from '../store/raceStore';

export const TrackMap = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const state = useRaceStore((s) => s.raceState);
  const selected = useRaceStore((s) => s.selectedDriverId);
  const selectDriver = useRaceStore((s) => s.selectDriver);

  const driversById = useMemo(() => new Map(state?.drivers.map((d) => [d.driverId, d]) ?? []), [state?.drivers]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !state) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const draw = () => {
      const ratio = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      canvas.width = w * ratio;
      canvas.height = h * ratio;
      ctx.scale(ratio, ratio);
      ctx.clearRect(0, 0, w, h);

      ctx.strokeStyle = '#334';
      ctx.lineWidth = 12;
      ctx.beginPath();
      for (let i = 0; i <= 120; i++) {
        const a = (Math.PI * 2 * i) / 120;
        const r = 0.34 + 0.06 * Math.sin(3 * a);
        const x = (0.5 + r * Math.cos(a) * 1.1) * w;
        const y = (0.5 + r * Math.sin(a) * 0.8) * h;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();

      Object.values(state.positions).forEach((p) => {
        const d = driversById.get(p.driverId);
        if (!d) return;
        const x = p.x * w;
        const y = p.y * h;
        ctx.fillStyle = d.teamColor;
        ctx.beginPath();
        ctx.arc(x, y, selected === p.driverId ? 11 : 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = '10px sans-serif';
        ctx.fillText(String(d.number), x - 5, y + 3);
      });

      raf = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(raf);
  }, [state, driversById, selected]);

  if (!state) return <div className="card">Loading track…</div>;

  return (
    <div className="card">
      <canvas
        ref={canvasRef}
        className="track-canvas"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const cx = event.clientX - rect.left;
          const cy = event.clientY - rect.top;
          let closest: { id: string; d: number } | null = null;
          Object.values(state.positions).forEach((p) => {
            const dx = cx - p.x * rect.width;
            const dy = cy - p.y * rect.height;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (!closest || dist < closest.d) closest = { id: p.driverId, d: dist };
          });
          if (closest && closest.d < 22) selectDriver(closest.id);
        }}
      />
    </div>
  );
};
