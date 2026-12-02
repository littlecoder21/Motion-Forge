import type { TxConfig } from './kit.js';
export type TxControl = { id: string; label: string; layer: number; param: string; adv?: boolean; also?: [number, string][] };
export type TxPreset = { id: string; name: string; cat: string; dur?: number; dir?: 'down' | 'up' | 'left' | 'right'; desc: string; tags: string[]; layers: Record<string, any>[]; ctl: TxControl[] };
export const CATEGORIES: { id: string; label: string }[];
export const PRESETS: TxPreset[];
export const PRESET_MAP: Record<string, TxPreset>;
export function presetConfig(preset: TxPreset, over?: Partial<TxConfig>): TxConfig;
