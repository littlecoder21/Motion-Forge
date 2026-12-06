import type { TxConfig, TxGroup, TxLayer, TxTrack } from '../transitions/kit.js';

export type ComposeCtx = { finish(cfg: TxConfig): TxConfig; maxLayers: number; maxGroups: number };
export type GroupPatch = { name?: string; str?: number; w0?: number; w1?: number; env?: 'none' | 'bell' | 'rise' | 'fall' };
/** A group saved with its layers and keyframes so it can be inserted into any transition. */
export type Composition = { id: string; name: string; at: number; layers: TxLayer[]; tracks: TxTrack[]; hues: Record<string, number>; group: Partial<TxGroup> & { name: string } };
export function patchGroup(ctx: ComposeCtx, cfg: TxConfig, gid: string, patch: GroupPatch): TxConfig;
export function duplicateGroup(ctx: ComposeCtx, cfg: TxConfig, gid: string): { cfg: TxConfig; id: string };
export function moveGroup(ctx: ComposeCtx, cfg: TxConfig, gid: string, dir: -1 | 1): TxConfig;
export function extractComposition(cfg: TxConfig, gid: string, name?: string): Composition | null;
export function insertComposition(ctx: ComposeCtx, cfg: TxConfig, comp: Composition): { cfg: TxConfig; id: string };
export function cleanCompositions(raw: unknown, validModule?: (id: string) => boolean): Composition[];
