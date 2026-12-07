// The editor evaluates values with the very same runtime that ships in exports (never a second implementation).
import { runtimeSource } from '../export/runtime-bundle';
import type { Track, EasingSpec } from '../project/types';

type Runtime = { internals: { sampleTrack(track: unknown, p: number, ease: unknown): number | string | undefined; timingState(t: unknown, ms: number): { phase: string; progress: number | null } }; easing(spec: unknown): (t: number) => number; create: (project: unknown, opts: unknown) => unknown };
let cached: Runtime | null = null;
export function getRuntime(): Runtime {
  if (!cached) cached = new Function(`${runtimeSource()}\nreturn MotionForgeAnim;`)() as Runtime;
  return cached;
}
/** Value of a track at progress p, evaluated by the shipping runtime. */
export function sampleTrack(track: Track, p: number, defaultEase: EasingSpec = 'linear'): number | string | undefined {
  return getRuntime().internals.sampleTrack({ ...track, keyframes: track.keyframes.map((k) => ({ t: k.t, v: k.v, e: k.e, hold: k.hold })) }, p, defaultEase);
}
export const easingFn = (spec: EasingSpec) => getRuntime().easing(spec);
