import type { TxPreset } from '../transitions/presets.js';
/** A Studio preset: an ordinary preset plus optional keyframes (`tracks`, layer ids l0, l1 ...) and the `studio` marker. */
export type TxStudioPreset = TxPreset & { studio?: true; tracks?: { l: string; k: string; keys: { t: number; v: number | string | [number, number]; e?: { t: string }; h?: 1 }[]; loop?: string; rev?: number; dl?: number; sp?: number }[] };
export const STUDIO_CATEGORY: { id: string; label: string };
export const STUDIO_PRESETS: TxStudioPreset[];
export const STUDIO_PRESET_MAP: Record<string, TxStudioPreset>;
