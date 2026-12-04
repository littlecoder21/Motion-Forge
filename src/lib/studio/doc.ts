import { MODULES, normalizeTx, txKit } from '../transitions/index';
import type { TxConfig, TxEase, TxKey, TxLayer, TxLayerMeta, TxParamValue, TxStudio, TxTrack } from '../transitions/kit.js';
import { MAX_GROUPS, emptyStudio } from './extras';

/**
 * Pure editing operations on a transition. Each takes a configuration and returns a new, normalised one; nothing mutates its input,
 * so the editor can keep them in an undo stack. The Studio's document IS the project's `tx` plus `tx.studio`, so everything here
 * also applies to presets and to what the carousel runtime reads.
 */
export const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const KEY_EPS = 0.004;
const finish = (cfg: TxConfig): TxConfig => normalizeTx(cfg) ?? cfg;
const withStudio = (cfg: TxConfig): TxStudio => (cfg.studio ??= emptyStudio());
const newId = () => 'l' + Math.random().toString(36).slice(2, 7);

// ------------------------------------------------------------------ layers
export function addLayer(cfg: TxConfig, moduleId: string, at?: number): TxConfig {
  if (cfg.layers.length >= txKit.MAXL) return cfg;
  const layer = txKit.newLayer(moduleId, { id: newId() }); if (!layer) return cfg;
  const next = clone(cfg); const i = at === undefined ? next.layers.length : Math.max(0, Math.min(next.layers.length, at));
  next.layers.splice(i, 0, layer); return finish(next);
}
export function removeLayer(cfg: TxConfig, id: string): TxConfig {
  const next = clone(cfg); next.layers = next.layers.filter((l) => l.id !== id); return finish(next);
}
export function duplicateLayer(cfg: TxConfig, id: string): TxConfig {
  if (cfg.layers.length >= txKit.MAXL) return cfg;
  const i = cfg.layers.findIndex((l) => l.id === id); if (i < 0) return cfg;
  const next = clone(cfg), copy = clone(next.layers[i]); copy.id = newId(); copy.name = copy.name + ' copy';
  next.layers.splice(i + 1, 0, copy);
  if (next.studio) {
    next.studio.tracks.filter((t) => t.l === id).forEach((t) => next.studio!.tracks.push({ ...clone(t), l: copy.id }));
    if (next.studio.meta[id]) next.studio.meta[copy.id] = clone(next.studio.meta[id]);
  }
  return finish(next);
}
export function moveLayer(cfg: TxConfig, id: string, to: number): TxConfig {
  const i = cfg.layers.findIndex((l) => l.id === id); if (i < 0) return cfg;
  const next = clone(cfg), [l] = next.layers.splice(i, 1); next.layers.splice(Math.max(0, Math.min(next.layers.length, to)), 0, l); return finish(next);
}
export function patchLayer(cfg: TxConfig, id: string, patch: Partial<Omit<TxLayer, 'id' | 'm' | 'p'>>): TxConfig {
  const next = clone(cfg), l = next.layers.find((x) => x.id === id); if (!l) return cfg; Object.assign(l, patch); return finish(next);
}
export function setParam(cfg: TxConfig, id: string, key: string, value: TxParamValue): TxConfig {
  const next = clone(cfg), l = next.layers.find((x) => x.id === id); if (!l) return cfg; l.p[key] = value; return finish(next);
}
/** Sets the base value of a module parameter (selects included) or of a layer field ('@str', '@w0', '@moff' ...); keyframes are not touched. */
export function setValue(cfg: TxConfig, id: string, key: string, value: TxParamValue): TxConfig {
  const next = clone(cfg), l = next.layers.find((x) => x.id === id); if (!l) return cfg;
  const T = txKit.anim.target(l, key);
  if (T) T.set(l, value);
  else if (MODULES[l.m]?.p.some((P) => P.k === key && P.t === 's')) l.p[key] = value; // select parameters are compile-time: they have no animation target but are editable
  else return cfg;
  return finish(next);
}
export function setMeta(cfg: TxConfig, id: string, patch: { lock?: 1 | undefined; hue?: number | undefined; grp?: string | undefined }): TxConfig {
  const next = clone(cfg), st = withStudio(next), merged: Record<string, unknown> = { ...st.meta[id], ...patch };
  Object.keys(merged).forEach((k) => { if (merged[k] === undefined) delete merged[k]; });
  if (Object.keys(merged).length) st.meta[id] = merged as TxLayerMeta; else delete st.meta[id];
  return finish(next);
}
export const isLocked = (cfg: TxConfig, id: string) => cfg.studio?.meta[id]?.lock === 1;

// ------------------------------------------------------------------ keyframes
export const trackOf = (cfg: TxConfig, id: string, key: string): TxTrack | undefined => cfg.studio?.tracks.find((t) => t.l === id && t.k === key);
export const tracksOf = (cfg: TxConfig, id: string): TxTrack[] => cfg.studio?.tracks.filter((t) => t.l === id) ?? [];
const findKey = (tr: TxTrack, t: number) => tr.keys.findIndex((k) => Math.abs(k.t - t) < KEY_EPS);

/** Adds a key at progress t (or replaces the one already there). Returns the new config and the key's index. */
export function setKey(cfg: TxConfig, id: string, key: string, t: number, value: TxKey['v'], extra: { e?: TxEase; h?: boolean } = {}): { cfg: TxConfig; index: number } {
  const next = clone(cfg), st = withStudio(next);
  let tr = st.tracks.find((x) => x.l === id && x.k === key);
  if (!tr) { tr = { l: id, k: key, keys: [], loop: 'none', rev: 0, dl: 0, sp: 1 }; st.tracks.push(tr); }
  const at = clamp01(t), i = findKey(tr, at), old = i >= 0 ? tr.keys[i] : undefined;
  const k: TxKey = { t: old ? old.t : at, v: value };
  const e = extra.e ?? old?.e; if (e && e.t !== 'linear') k.e = e;
  if (extra.h ?? !!old?.h) k.h = 1;
  if (i >= 0) tr.keys[i] = k; else tr.keys.push(k);
  const out = finish(next), after = trackOf(out, id, key);
  return { cfg: out, index: after ? Math.max(0, after.keys.findIndex((x) => Math.abs(x.t - k.t) < KEY_EPS)) : 0 };
}
export function patchKey(cfg: TxConfig, id: string, key: string, index: number, patch: Partial<Omit<TxKey, 'e'>> & { e?: TxEase | null }): { cfg: TxConfig; index: number } {
  const next = clone(cfg), tr = next.studio?.tracks.find((x) => x.l === id && x.k === key); if (!tr || !tr.keys[index]) return { cfg, index };
  const k = tr.keys[index], { e, ...rest } = patch; Object.assign(k, rest);
  if (e === null) delete k.e; else if (e) k.e = e;
  if (!k.h) delete k.h;
  const stamp = k.t, out = finish(next), after = trackOf(out, id, key);
  return { cfg: out, index: after ? Math.max(0, after.keys.findIndex((x) => Math.abs(x.t - stamp) < KEY_EPS)) : index };
}
export function removeKey(cfg: TxConfig, id: string, key: string, index: number): TxConfig {
  const next = clone(cfg), tr = next.studio?.tracks.find((x) => x.l === id && x.k === key); if (!tr) return cfg;
  tr.keys.splice(index, 1); if (!tr.keys.length) next.studio!.tracks = next.studio!.tracks.filter((x) => x !== tr); return finish(next);
}
export function patchTrack(cfg: TxConfig, id: string, key: string, patch: Partial<Pick<TxTrack, 'loop' | 'rev' | 'dl' | 'sp'>>): TxConfig {
  const next = clone(cfg), tr = next.studio?.tracks.find((x) => x.l === id && x.k === key); if (!tr) return cfg; Object.assign(tr, patch); return finish(next);
}
export function clearTrack(cfg: TxConfig, id: string, key: string): TxConfig {
  const next = clone(cfg); if (!next.studio) return cfg; next.studio.tracks = next.studio.tracks.filter((x) => !(x.l === id && x.k === key)); return finish(next);
}
export function addMarker(cfg: TxConfig, t: number, name = 'Marker'): TxConfig {
  const next = clone(cfg), st = withStudio(next); st.markers.push({ t: clamp01(t), name }); return finish(next);
}
export function removeMarker(cfg: TxConfig, index: number): TxConfig {
  const next = clone(cfg); if (!next.studio) return cfg; next.studio.markers.splice(index, 1); return finish(next);
}
/** The value a keyframe should start with when added at progress p: whatever the parameter currently evaluates to. */
export function currentValue(cfg: TxConfig, id: string, key: string, p: number): TxParamValue | undefined {
  return txKit.anim.valueAt(cfg, cfg.studio, id, key, p);
}

// ------------------------------------------------------------------ variation
const mulberry = (a: number) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/**
 * A related variation of a transition: every continuous parameter moves by up to `amount` of its range, points drift, seeds reroll.
 * Same seed, same result. Toggles, selects, colours, curves and structure are kept, so the variation stays recognisably the same idea.
 */
export function mutate(cfg: TxConfig, seed: number, amount = 0.25): TxConfig {
  const rnd = mulberry(Math.floor(seed) + 1), next = clone(cfg);
  next.layers.forEach((l) => {
    const mod = MODULES[l.m]; if (!mod) return;
    mod.p.forEach((P) => {
      if (P.t === 'f' && P.min !== undefined && P.max !== undefined) {
        const v = l.p[P.k] as number, span = P.max - P.min;
        l.p[P.k] = P.k === 'sd' ? Math.floor(rnd() * 999) : Math.min(P.max, Math.max(P.min, v + (rnd() - 0.5) * 2 * amount * span));
      } else if (P.t === 'pt') {
        const v = l.p[P.k] as [number, number]; l.p[P.k] = [v[0] + (rnd() - 0.5) * amount, v[1] + (rnd() - 0.5) * amount];
      }
    });
  });
  next.seed = Math.floor(rnd() * 999); next.name = cfg.name.replace(/ \(var \d+\)$/, '') + ` (var ${Math.floor(seed) % 1000})`; next.preset = '';
  return finish(next);
}

// ------------------------------------------------------------------ cost + checks
export type Cost = { score: number; level: 'light' | 'medium' | 'heavy'; notes: string[] };
/**
 * A rough GPU cost estimate from the effect mix, not a measurement: texture reads per pixel (blur multiplies them, RGB split triples
 * them, luma-driven effects add more) plus noise octaves. Use it to compare variants; the live frame time in the preview is the truth.
 */
export function estimateCost(cfg: TxConfig, quality: 'performance' | 'balanced' | 'high' = 'balanced'): Cost {
  const q = { performance: { oct: 2, taps: 5 }, balanced: { oct: 3, taps: 9 }, high: { oct: 5, taps: 14 } }[quality];
  let reads = 2, alu = 0, blur = 0, noise = 0, chroma = false; const notes: string[] = [];
  cfg.layers.filter((l) => l.on).forEach((l) => {
    const m = MODULES[l.m]; if (!m) return;
    if (m.kind === 'blur') blur++;
    if (m.kind === 'chroma') chroma = true;
    if (m.deps.includes('noise')) { noise++; alu += q.oct * 1.5; } else alu += m.kind === 'color' ? 0.5 : m.kind === 'reveal' ? 0.6 : 1;
    if (l.m === 'd_displace') reads += 6; if (l.m === 'r_luma') reads += 2;
  });
  if (chroma) reads *= 3; if (blur) reads *= q.taps;
  const score = Math.round((reads + alu) * 10) / 10;
  if (blur) notes.push(`Blur reads each picture ${q.taps} times per pixel at this quality.`);
  if (chroma) notes.push('RGB split triples the texture reads.');
  if (noise > 2) notes.push(`${noise} noise-based effects: each adds ${q.oct} noise octaves per pixel.`);
  return { score, level: score < 16 ? 'light' : score < 60 ? 'medium' : 'heavy', notes };
}
export function checkConfig(cfg: TxConfig): string[] {
  const out: string[] = [];
  if (!cfg.layers.length) out.push('No layers: the transition is a plain cut.');
  else if (!cfg.layers.some((l) => l.on)) out.push('Every layer is switched off.');
  else if (!cfg.layers.some((l) => l.on && (MODULES[l.m]?.kind === 'reveal'))) out.push('No reveal layer: nothing decides when the incoming picture appears, so it switches at the midpoint.');
  cfg.layers.forEach((l) => { if (l.on && l.str === 0) out.push(`${l.name} has strength 0, so it does nothing.`); });
  return out;
}

// ------------------------------------------------------------------ whole-transition settings
export function patchConfig(cfg: TxConfig, patch: Partial<Pick<TxConfig, 'name' | 'duration' | 'ease' | 'dir' | 'seed' | 'edge' | 'quality' | 'text' | 'on'>>): TxConfig {
  return finish({ ...clone(cfg), ...patch });
}

// ------------------------------------------------------------------ markers: rename, move, snap
export function renameMarker(cfg: TxConfig, index: number, name: string): TxConfig {
  const next = clone(cfg); const m = next.studio?.markers[index]; if (!m) return cfg; m.name = name; return finish(next);
}
/** Moves a marker (markers stay sorted by time, so the index can change). */
export function moveMarker(cfg: TxConfig, index: number, t: number): { cfg: TxConfig; index: number } {
  const next = clone(cfg); const m = next.studio?.markers[index]; if (!m) return { cfg, index };
  m.t = clamp01(t); const stamp = m.t, name = m.name, out = finish(next), ms = out.studio?.markers ?? [];
  let best = 0; ms.forEach((x, i) => { if (x.name === name && Math.abs(x.t - stamp) <= Math.abs(ms[best].t - stamp)) best = i; });
  return { cfg: out, index: best };
}
/** The nearest marker time within `tol` of t, or t itself. The editor snaps the playhead and dragged keys with it (Alt turns snapping off). */
export function snapTime(cfg: TxConfig, t: number, tol = 0.02): number {
  let best = t, d = tol;
  (cfg.studio?.markers ?? []).forEach((m) => { const e = Math.abs(m.t - t); if (e <= d) { d = e; best = m.t; } });
  return best;
}

// ------------------------------------------------------------------ groups (the layer list's folders; `meta.grp` names a group)
export const groupOf = (cfg: TxConfig, layerId: string): string | undefined => cfg.studio?.meta[layerId]?.grp;
export const groupMembers = (cfg: TxConfig, gid: string): string[] => cfg.layers.filter((l) => cfg.studio?.meta[l.id]?.grp === gid).map((l) => l.id);
/** Creates a group and puts `ids` in it. `id` is optional (tests pass one). Returns an empty id when the group limit is reached. */
export function addGroup(cfg: TxConfig, name = 'Group', ids: string[] = [], id?: string): { cfg: TxConfig; id: string } {
  if ((cfg.studio?.groups.length ?? 0) >= MAX_GROUPS) return { cfg, id: '' };
  const next = clone(cfg), st = withStudio(next), gid = id ?? 'g' + Math.random().toString(36).slice(2, 6);
  if (st.groups.some((g) => g.id === gid)) return { cfg, id: '' };
  st.groups.push({ id: gid, name: name.trim() || 'Group' });
  ids.forEach((lid) => { if (next.layers.some((l) => l.id === lid)) st.meta[lid] = { ...st.meta[lid], grp: gid }; });
  return { cfg: finish(next), id: gid };
}
export function renameGroup(cfg: TxConfig, gid: string, name: string): TxConfig {
  const next = clone(cfg), g = next.studio?.groups.find((x) => x.id === gid); if (!g) return cfg; g.name = name; return finish(next);
}
/** Removes the group; its layers stay, ungrouped. */
export function removeGroup(cfg: TxConfig, gid: string): TxConfig {
  const next = clone(cfg); if (!next.studio) return cfg;
  next.studio.groups = next.studio.groups.filter((g) => g.id !== gid);
  Object.keys(next.studio.meta).forEach((id) => { const m = next.studio!.meta[id]; if (m.grp === gid) { delete m.grp; if (!Object.keys(m).length) delete next.studio!.meta[id]; } });
  return finish(next);
}
export function toggleGroupFold(cfg: TxConfig, gid: string): TxConfig {
  const next = clone(cfg), g = next.studio?.groups.find((x) => x.id === gid); if (!g) return cfg;
  if (g.fold) delete g.fold; else g.fold = 1; return finish(next);
}
/** Puts a layer in a group, or takes it out when gid is undefined. */
export function setLayerGroup(cfg: TxConfig, layerId: string, gid: string | undefined): TxConfig { return setMeta(cfg, layerId, { grp: gid }); }
/** Shows or hides every layer of a group in one step. */
export function setGroupVisible(cfg: TxConfig, gid: string, on: boolean): TxConfig {
  const ids = new Set(groupMembers(cfg, gid)); if (!ids.size) return cfg;
  const next = clone(cfg); next.layers.forEach((l) => { if (ids.has(l.id)) l.on = on; }); return finish(next);
}

// ------------------------------------------------------------------ order and graph positions
/** Reorders the layers to follow `ids` (layers not listed keep their relative order after them). Returns the same object when nothing moves. */
export function setOrder(cfg: TxConfig, ids: string[]): TxConfig {
  const byId = new Map(cfg.layers.map((l) => [l.id, l] as const)), seen = new Set<string>(), out: TxLayer[] = [];
  ids.forEach((id) => { const l = byId.get(id); if (l && !seen.has(id)) { seen.add(id); out.push(l); } });
  cfg.layers.forEach((l) => { if (!seen.has(l.id)) out.push(l); });
  if (out.every((l, i) => l === cfg.layers[i])) return cfg;
  const next = clone(cfg); next.layers = out.map((l) => clone(l)); return finish(next);
}
/** Remembers where a layer's node sits in Graph mode (editor data only; it never affects the transition). */
export function setNodePos(cfg: TxConfig, id: string, x: number, y: number): TxConfig {
  if (!cfg.layers.some((l) => l.id === id)) return cfg;
  const next = clone(cfg), st = withStudio(next); st.meta[id] = { ...st.meta[id], gx: x, gy: y }; return finish(next);
}
export function clearNodePositions(cfg: TxConfig): TxConfig {
  if (!cfg.studio) return cfg; const next = clone(cfg);
  Object.keys(next.studio!.meta).forEach((id) => { const m = next.studio!.meta[id]; delete m.gx; delete m.gy; if (!Object.keys(m).length) delete next.studio!.meta[id]; });
  return finish(next);
}
