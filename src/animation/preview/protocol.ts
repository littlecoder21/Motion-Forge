import type { MotionForgeState } from '../runtime/index';

export type PickInfo = { selector: string; tag: string; id: string; classes: string[]; text: string; rect: { x: number; y: number; w: number; h: number } };
export type OutlineNode = { selector: string; tag: string; depth: number; label: string };
export type HighlightItem = { selector: string; kind: '' | 'sel' | 'trig'; label: string };

/** Messages from the preview iframe to the editor. */
export type FrameMessage =
  | { mf: true; type: 'hello' }
  | { mf: true; type: 'state'; state: MotionForgeState; picking: boolean }
  | { mf: true; type: 'pick'; info: PickInfo }
  | { mf: true; type: 'outline'; nodes: OutlineNode[] }
  | { mf: true; type: 'error'; message: string };

export function isFrameMessage(data: unknown): data is FrameMessage {
  return typeof data === 'object' && data !== null && (data as { mf?: unknown }).mf === true && typeof (data as { type?: unknown }).type === 'string';
}
