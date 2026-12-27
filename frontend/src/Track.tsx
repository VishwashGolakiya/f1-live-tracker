import { useEffect, useRef } from 'react';
import type { Car, Manifest } from './types';

export default function Track({ manifest, cars, selected, onSelect }: { manifest: Manifest; cars: Record<string, Car>; selected: string; onSelect: (n: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    canvas.width = width * dpr; canvas.height = height * dpr;
    ctx.scale(dpr, dpr);
    const [minX, maxX, minY, maxY] = manifest.bounds;
    const spanX = maxX - minX || 1, spanY = maxY - minY || 1;
    const rotate = spanY > spanX * 1.3 && width > height;
    const viewWidth = rotate ? spanY : spanX, viewHeight = rotate ? spanX : spanY;
    const scale = Math.min((width - 100) / viewWidth, (height - 100) / viewHeight);
    const offsetX = (width - viewWidth * scale) / 2, offsetY = (height - viewHeight * scale) / 2;
    const xy = (x: number, y: number) => rotate
      ? [offsetX + (y - minY) * scale, offsetY + (maxX - x) * scale] as const
      : [offsetX + (x - minX) * scale, offsetY + (y - minY) * scale] as const;
    ctx.fillStyle = '#101821'; ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(150,170,185,.055)'; ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 36) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke(); }
    for (let y = 0; y < height; y += 36) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke(); }
    if (manifest.track.length) {
      ctx.beginPath();
      manifest.track.forEach(([x, y], i) => { const [px, py] = xy(x, y); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
      ctx.closePath();
      ctx.strokeStyle = '#35424d'; ctx.lineWidth = 18; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
      ctx.strokeStyle = '#a1afb9'; ctx.lineWidth = 2; ctx.stroke();
    }
    for (const car of Object.values(cars)) {
      if (car.x == null || car.y == null) continue;
      const [px, py] = xy(car.x, car.y);
      ctx.beginPath(); ctx.arc(px, py, car.number === selected ? 9 : 5, 0, Math.PI * 2);
      ctx.fillStyle = '#' + car.color.replace('#', ''); ctx.fill();
      if (car.number === selected) { ctx.strokeStyle = 'white'; ctx.lineWidth = 2; ctx.stroke(); }
      if (car.number === selected || (car.position != null && car.position <= 3)) {
        ctx.fillStyle = '#e9edf2'; ctx.font = 'bold 11px sans-serif'; ctx.fillText(car.name, px + 10, py - 8);
      }
    }
    canvas.onclick = (event) => {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left, y = event.clientY - rect.top;
      const nearest = Object.values(cars).filter(c => c.x != null && c.y != null).map(c => ({n: c.number, dist: Math.hypot(xy(c.x!, c.y!)[0] - x, xy(c.x!, c.y!)[1] - y)})).sort((a, b) => a.dist - b.dist)[0];
      if (nearest && nearest.dist < 20) onSelect(nearest.n);
    };
  }, [manifest, cars, selected, onSelect]);
  return <canvas ref={ref} className="track" aria-label="Race track and car positions" />;
}
