// Types for the Motion Forge animation runtime (motionforge-runtime.js).
export type MotionForgeState = {
  time: number; duration: number; playing: boolean; speed: number; direction: 1 | -1;
  breakpoint: 'desktop' | 'tablet' | 'mobile'; reducedMotion: boolean;
  scroll: { y: number; max: number; progress: number };
  animations: Record<string, { driver: 'raf' | 'scroll'; elements: number; phase?: string; progress?: number | null; range?: { start: number; end: number }; inView?: boolean; pinned?: string | null; error?: string }>;
  targets: Record<string, { count: number; error: string | null }>;
  errors: string[]; warnings: string[];
};
export type MotionForgeOptions = {
  document?: Document; window?: Window;
  /** Selectors are resolved inside this element (default: the document). */
  root?: Document | Element;
  /** Start playing time-based timelines automatically (default true). */
  autoplay?: boolean;
  /** true / false force the reduced-motion state; 'auto' (default) follows the OS. */
  reducedMotion?: boolean | 'auto';
  onError?: (message: string) => void;
  raf?: (cb: (t: number) => void) => number; caf?: (h: number) => void; now?: () => number;
};
export interface MotionForgeEngine {
  play(timelineId?: string): this; pause(timelineId?: string): this; resume(timelineId?: string): this; stop(timelineId?: string): this;
  restart(timelineId?: string): this; reverse(timelineId?: string): this; seek(ms: number, timelineId?: string): this; setSpeed(speed: number, timelineId?: string): this;
  /** Re-measure the page after layout changes the runtime cannot see. */
  refresh(): this;
  /** Scroll to a 0..1 position of the page, or of one scroll animation's range. */
  scrollTo(progress: number, animationId?: string): this;
  update(config: unknown): this; setReducedMotion(value: boolean | 'auto'): this;
  getScrollRange(animationId: string): { start: number; end: number } | null;
  getState(): MotionForgeState;
  valueOf(targetId: string, property: string): number | string | undefined;
  elementsOf(targetId: string): Element[];
  on(type: 'frame' | 'playback' | 'refresh' | 'build' | 'error' | 'warning', fn: (data: any) => void): () => void;
  /** Stops everything and puts the page back exactly as it was. */
  destroy(): void;
}
declare const MotionForgeAnim: {
  version: number;
  create(config: unknown, options?: MotionForgeOptions): MotionForgeEngine;
  registerEasing(name: string, fn: (t: number) => number): void;
  easing(spec: unknown): (t: number) => number;
};
export default MotionForgeAnim;
export const create: typeof MotionForgeAnim.create;
