import type { TxModule } from '../transitions/kit.js';
export const perfOf: (m: Pick<TxModule, 'kind' | 'deps' | 'perf'>) => 'light' | 'medium' | 'heavy';
export const isAdvanced: (m: Pick<TxModule, 'p'>) => boolean;
export function toggleFav(list: string[], id: string): string[];
export function pushRecent(list: string[], id: string): string[];
export function cleanIds(raw: unknown, valid: (id: string) => boolean, max?: number): string[];
export function suggest(mods: Record<string, Pick<TxModule, 'kind'>>, stackIds: string[], selectedId: string | undefined, n?: number): string[];
