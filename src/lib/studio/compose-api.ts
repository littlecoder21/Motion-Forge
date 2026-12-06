import { normalizeTx, txKit, type TxConfig } from '../transitions/index';
import { MAX_GROUPS } from './extras';
import * as C from './compose.js';
import type { Composition, GroupPatch } from './compose.js';

/**
 * Group and composition operations bound to the Studio's own normaliser and limits (the logic lives in compose.js, which is pure and
 * has its own tests). Compositions are kept in this browser's storage and can be inserted into any transition.
 */
const ctx = { finish: (cfg: TxConfig) => normalizeTx(cfg) ?? cfg, maxLayers: txKit.MAXL, maxGroups: MAX_GROUPS };
export type { Composition, GroupPatch };
export const patchGroup = (cfg: TxConfig, gid: string, patch: GroupPatch) => C.patchGroup(ctx, cfg, gid, patch);
export const duplicateGroup = (cfg: TxConfig, gid: string) => C.duplicateGroup(ctx, cfg, gid);
export const moveGroup = (cfg: TxConfig, gid: string, dir: -1 | 1) => C.moveGroup(ctx, cfg, gid, dir);
export const extractComposition = C.extractComposition;
export const insertComposition = (cfg: TxConfig, comp: Composition) => C.insertComposition(ctx, cfg, comp);

const KEY = 'mf.studio.compositions.v1';
export const loadCompositions = (): Composition[] => {
  try { return C.cleanCompositions(JSON.parse(window.localStorage.getItem(KEY) || '[]'), (id) => id in txKit.MODS); } catch { return []; }
};
export const saveCompositions = (list: Composition[]): boolean => { try { window.localStorage.setItem(KEY, JSON.stringify(list.slice(0, 40))); return true; } catch { return false; } };
