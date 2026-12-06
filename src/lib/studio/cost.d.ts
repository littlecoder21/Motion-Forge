import type { TxConfig, TxModule } from '../transitions/kit.js';
export type Cost = { score: number; level: 'light' | 'medium' | 'heavy'; notes: string[]; heaviest: string };
export function estimateCost(cfg: Pick<TxConfig, 'layers'>, mods: Record<string, Pick<TxModule, 'kind' | 'deps'> & { name?: string; id?: string }>, quality?: 'performance' | 'balanced' | 'high'): Cost;
