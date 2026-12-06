import type { TxConfig, TxGroup, TxLayerMeta, TxMarker, TxStudio } from '../transitions/kit.js';
import type { TxAnimKit } from './anim.js';

const isO = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === 'number' && v - v === 0;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const text = (v: unknown, d: string, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : d);

export const MAX_GROUPS = 12;
export const MAX_MARKERS = 24;

export const emptyStudio = (): TxStudio => ({ v: 1, tracks: [], meta: {}, groups: [], markers: [] });
export const isEmptyStudio = (s: TxStudio) => !s.tracks.length && !Object.keys(s.meta).length && !s.groups.length && !s.markers.length;

/**
 * Sanitises studio data against a normalised configuration: tracks and layer meta that point at layers or parameters that no
 * longer exist are dropped, numbers are clamped, lists are capped. Returns undefined when nothing is left, so projects that do
 * not use the studio keep their exact previous shape.
 */
export function cleanStudio(kit: TxAnimKit, raw: unknown, cfg: TxConfig): TxStudio | undefined {
  if (!isO(raw)) return undefined;
  const ids = new Set(cfg.layers.map((l) => l.id));
  const groups: TxGroup[] = [];
  (Array.isArray(raw.groups) ? raw.groups : []).forEach((g) => {
    if (groups.length >= MAX_GROUPS || !isO(g) || typeof g.id !== 'string' || !g.id || groups.some((x) => x.id === g.id)) return;
    const o: TxGroup = { id: g.id.slice(0, 24), name: text(g.name, 'Group', 40) }; if (g.fold === 1 || g.fold === true) o.fold = 1;
    // sub-timeline settings are written only when they differ from a plain folder, so projects without them keep their exact shape
    const str = fin(g.str) ? Math.round(clamp(g.str, 0, 2) * 100) / 100 : 1, w0 = fin(g.w0) ? Math.round(clamp(g.w0, 0, 0.98) * 100) / 100 : 0;
    const w1 = Math.max(fin(g.w1) ? Math.round(clamp(g.w1, 0.02, 1) * 100) / 100 : 1, Math.round((w0 + 0.02) * 100) / 100);
    if (str !== 1) o.str = str; if (w0 !== 0) o.w0 = w0; if (w1 !== 1) o.w1 = Math.min(w1, 1);
    if (g.env === 'bell' || g.env === 'rise' || g.env === 'fall') o.env = g.env;
    groups.push(o);
  });
  const meta: Record<string, TxLayerMeta> = {};
  if (isO(raw.meta)) {
    Object.keys(raw.meta).forEach((id) => {
      const m = raw.meta && (raw.meta as Record<string, unknown>)[id]; if (!ids.has(id) || !isO(m)) return;
      const o: TxLayerMeta = {};
      if (m.lock === 1 || m.lock === true) o.lock = 1;
      if (fin(m.hue)) o.hue = Math.round(clamp(m.hue, 0, 360));
      if (typeof m.grp === 'string' && groups.some((g) => g.id === m.grp)) o.grp = m.grp;
      if (fin(m.gx)) o.gx = Math.round(clamp(m.gx, -2000, 4000));
      if (fin(m.gy)) o.gy = Math.round(clamp(m.gy, -2000, 4000));
      if (Object.keys(o).length) meta[id] = o;
    });
  }
  const markers: TxMarker[] = [];
  (Array.isArray(raw.markers) ? raw.markers : []).forEach((m) => {
    if (markers.length >= MAX_MARKERS || !isO(m) || !fin(m.t)) return;
    markers.push({ t: Math.round(clamp(m.t, 0, 1) * 1000) / 1000, name: text(m.name, 'Marker', 30) });
  });
  markers.sort((a, b) => a.t - b.t);
  const out: TxStudio = { v: 1, tracks: kit.anim.clean(raw.tracks, cfg), meta, groups, markers };
  return isEmptyStudio(out) ? undefined : out;
}
