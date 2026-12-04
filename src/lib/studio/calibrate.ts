/** Turns the cost heuristic into something calibrated to the device in front of you, and decides when to warn or lower the preview resolution. */
export type Sample = { score: number; ms: number };
export type Fit = { msPerPoint: number; n: number };
export const QUALITY_NAMES = ['performance', 'balanced', 'high'] as const;
export type QualityName = (typeof QUALITY_NAMES)[number];

const ok = (s: Sample) => Number.isFinite(s.score) && Number.isFinite(s.ms) && s.score > 0 && s.ms > 0 && s.ms < 1000;
/** Appends a measurement (GPU milliseconds for a frame of a config with this cost score), keeping the newest `cap`. Bad samples are ignored. */
export const addSample = (list: Sample[], s: Sample, cap = 40): Sample[] => (ok(s) ? [...list, s].slice(-cap) : list);
/** Median milliseconds per cost point: robust against the odd slow frame. Needs three usable samples. */
export function fitCost(samples: Sample[]): Fit | undefined {
  const r = samples.filter(ok).map((s) => s.ms / s.score).sort((a, b) => a - b);
  if (r.length < 3) return undefined;
  const mid = r.length >> 1; return { msPerPoint: r.length % 2 ? r[mid] : (r[mid - 1] + r[mid]) / 2, n: r.length };
}
export const predictMs = (score: number, fit?: Fit): number | undefined => (fit && score > 0 ? Math.round(score * fit.msPerPoint * 100) / 100 : undefined);

/** A sentence for the cost panel, or undefined when there is nothing to say. `ms` is a measured or predicted GPU time per frame. */
export function budgetNote(o: { level: 'light' | 'medium' | 'heavy'; mobile: boolean; ms?: number }): string | undefined {
  if (o.mobile && (o.level === 'heavy' || (o.ms ?? 0) > 8)) return 'Heavy for phones: expect dropped frames on mid-range devices. Lower the quality, or remove a blur, an RGB split or a noise effect.';
  if (!o.mobile && (o.ms ?? 0) > 16) return 'Over 16 ms per frame on this device: the preview will drop below 60 fps.';
  if (o.mobile && o.level === 'medium') return 'Medium cost: fine on recent phones, check it on an older one.';
  return undefined;
}
/** Next preview resolution scale while playing: steps down when the frame rate is under target, never up on its own (the user can raise it). */
export function nextScale(scale: number, fps: number, o: { min?: number; target?: number } = {}): number {
  const min = o.min ?? 0.5, target = o.target ?? 30;
  return fps > 0 && fps < target ? Math.max(min, Math.round(scale * 0.8 * 100) / 100) : scale;
}
