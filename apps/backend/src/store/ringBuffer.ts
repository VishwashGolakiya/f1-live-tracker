import type { ReplayFrame } from '@f1-tracker/shared';

export class RingBuffer {
  private frames: ReplayFrame[] = [];
  constructor(private readonly maxAgeMs: number) {}

  add(frame: ReplayFrame): void {
    this.frames.push(frame);
    const cutoff = frame.timestampMs - this.maxAgeMs;
    while (this.frames.length && this.frames[0].timestampMs < cutoff) {
      this.frames.shift();
    }
  }

  range(fromMs: number, toMs: number): ReplayFrame[] {
    return this.frames.filter((f) => f.timestampMs >= fromMs && f.timestampMs <= toMs);
  }
}
