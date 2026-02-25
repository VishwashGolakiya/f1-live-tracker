import { clamp01 } from '@f1-tracker/shared';

export const pointAt = (t: number): { x: number; y: number } => {
  const a = Math.PI * 2 * clamp01(t);
  const r = 0.34 + 0.06 * Math.sin(3 * a);
  const x = 0.5 + r * Math.cos(a) * 1.1;
  const y = 0.5 + r * Math.sin(a) * 0.8;
  return { x: clamp01(x), y: clamp01(y) };
};
