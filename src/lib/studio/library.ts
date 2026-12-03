import { normalizeTx } from '../transitions/index';
import type { TxConfig } from '../transitions/kit.js';

export type LibraryItem = { id: string; name: string; cfg: TxConfig; at: number };
export const FORMAT = 'motionforge.transition';
const KEY = 'mf.studio.library.v1';

/** The file written by Export: wraps the configuration so future versions can recognise and migrate it. */
export const toFile = (name: string, cfg: TxConfig) => ({ format: FORMAT, v: 2, name, cfg });

/**
 * Reads a transition file. Accepts this version's wrapper, the older `{ name, cfg }` files the transition panel wrote, and a bare
 * configuration. Everything is sanitised; anything unusable returns null.
 */
export function parseFile(text: string): { name: string; cfg: TxConfig } | null {
  let raw: unknown; try { raw = JSON.parse(text); } catch { return null; }
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const body = o.cfg && typeof o.cfg === 'object' ? o.cfg : o.layers ? o : null;
  const cfg = body ? normalizeTx(body) : undefined; if (!cfg) return null;
  const name = typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 60) : cfg.name;
  return { name, cfg: { ...cfg, name } };
}

/** Reading `localStorage` itself can throw (sandboxed frames, some private modes), so the lookup is guarded. */
function browserStorage(): Storage | undefined { try { return typeof localStorage !== 'undefined' ? localStorage : undefined; } catch { return undefined; } }

export function loadLibrary(storage: Pick<Storage, 'getItem'> | undefined = browserStorage()): LibraryItem[] {
  try {
    const list = JSON.parse(storage?.getItem(KEY) ?? '[]'); if (!Array.isArray(list)) return [];
    return list.flatMap((x: Record<string, unknown>) => { const cfg = normalizeTx(x?.cfg); return cfg && typeof x.id === 'string' ? [{ id: x.id, name: String(x.name ?? cfg.name).slice(0, 60), cfg, at: Number(x.at) || 0 }] : []; });
  } catch { return []; }
}
export function saveLibrary(items: LibraryItem[], storage: Pick<Storage, 'setItem'> | undefined = browserStorage()): boolean {
  try { storage?.setItem(KEY, JSON.stringify(items.slice(0, 80))); return !!storage; } catch { return false; }
}
