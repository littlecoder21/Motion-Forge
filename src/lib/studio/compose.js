/*
 * MotionForge Studio compositions: pure editing operations on groups, plus reusable compositions (a group saved with its layers).
 *
 * No imports. Every function takes a transition configuration and returns a new one (or the same object when nothing can change), and
 * works on the plain JSON the Studio document already is, so it is easy to test and has no effect on the renderer. The Studio binds
 * `ctx` once (see compose-api.ts): { finish, maxLayers, maxGroups } where finish re-normalises a configuration.
 */
const clone = (v) => JSON.parse(JSON.stringify(v));
const rid = (p, n) => p + Math.random().toString(36).slice(2, 2 + n);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const studioOf = (cfg) => (cfg.studio ||= { v: 1, tracks: [], meta: {}, groups: [], markers: [] });
const members = (cfg, gid) => cfg.layers.filter((l) => cfg.studio && cfg.studio.meta[l.id] && cfg.studio.meta[l.id].grp === gid).map((l) => l.id);

/** Changes a group's name or sub-timeline settings: { name, str 0..2, w0, w1, env 'none' | 'bell' | 'rise' | 'fall' }. Defaults are stored as "absent". */
export function patchGroup(ctx, cfg, gid, patch) {
  const next = clone(cfg), g = next.studio && next.studio.groups.find((x) => x.id === gid); if (!g) return cfg;
  if (typeof patch.name === 'string' && patch.name.trim()) g.name = patch.name.trim().slice(0, 40);
  if ('str' in patch) { const v = clamp(+patch.str, 0, 2); if (v === 1) delete g.str; else g.str = v; }
  if ('w0' in patch) { const v = clamp(+patch.w0, 0, 0.98); if (v === 0) delete g.w0; else g.w0 = v; }
  if ('w1' in patch) { const v = clamp(+patch.w1, 0.02, 1); if (v === 1) delete g.w1; else g.w1 = v; }
  if ('env' in patch) { if (patch.env === 'bell' || patch.env === 'rise' || patch.env === 'fall') g.env = patch.env; else delete g.env; }
  return ctx.finish(next);
}

/** Copies a group with its layers (new ids), their keyframes and colour tags, directly after the original block. Returns { cfg, id }. */
export function duplicateGroup(ctx, cfg, gid) {
  const src = cfg.studio && cfg.studio.groups.find((x) => x.id === gid), ids = members(cfg, gid);
  if (!src || !ids.length) return { cfg, id: '' };
  if (cfg.layers.length + ids.length > ctx.maxLayers || cfg.studio.groups.length >= ctx.maxGroups) return { cfg, id: '' };
  const next = clone(cfg), st = next.studio, newId = rid('g', 4), map = {};
  ids.forEach((id) => { map[id] = rid('l', 5); });
  const copy = Object.assign(clone(src), { id: newId, name: (src.name + ' copy').slice(0, 40) }); delete copy.fold;
  st.groups.push(copy);
  const last = Math.max(...ids.map((id) => next.layers.findIndex((l) => l.id === id)));
  const layers = ids.map((id) => Object.assign(clone(next.layers.find((l) => l.id === id)), { id: map[id] }));
  next.layers.splice(last + 1, 0, ...layers);
  ids.forEach((id) => {
    st.tracks.filter((t) => t.l === id).forEach((t) => st.tracks.push(Object.assign(clone(t), { l: map[id] })));
    const m = Object.assign({}, st.meta[id]); delete m.lock; delete m.gx; delete m.gy; m.grp = newId; st.meta[map[id]] = m;
  });
  return { cfg: ctx.finish(next), id: newId };
}

/** Moves a group's layers (as one block, keeping their order) one place up or down the stack. dir: -1 earlier, +1 later. */
export function moveGroup(ctx, cfg, gid, dir) {
  const ids = members(cfg, gid); if (!ids.length) return cfg;
  const set = new Set(ids), others = cfg.layers.filter((l) => !set.has(l.id)), block = cfg.layers.filter((l) => set.has(l.id));
  const first = cfg.layers.findIndex((l) => set.has(l.id)), before = cfg.layers.slice(0, first).filter((l) => !set.has(l.id)).length;
  const at = clamp(before + (dir < 0 ? -1 : 1), 0, others.length);
  if (at === before) return cfg;
  const ordered = [...others.slice(0, at), ...block, ...others.slice(at)];
  if (ordered.every((l, i) => l.id === cfg.layers[i].id)) return cfg;
  const next = clone(cfg); const by = new Map(next.layers.map((l) => [l.id, l])); next.layers = ordered.map((l) => by.get(l.id));
  return ctx.finish(next);
}

/** Packs a group into a reusable composition: its layers, their keyframes and the group's own settings. Ids are rebuilt when it is inserted. */
export function extractComposition(cfg, gid, name) {
  const g = cfg.studio && cfg.studio.groups.find((x) => x.id === gid), ids = members(cfg, gid); if (!g || !ids.length) return null;
  const layers = ids.map((id) => clone(cfg.layers.find((l) => l.id === id)));
  const tracks = cfg.studio.tracks.filter((t) => ids.includes(t.l)).map((t) => clone(t));
  const hues = {}; ids.forEach((id) => { const h = cfg.studio.meta[id] && cfg.studio.meta[id].hue; if (typeof h === 'number') hues[id] = h; });
  const group = { name: (name || g.name).slice(0, 40) }; ['str', 'w0', 'w1', 'env'].forEach((k) => { if (g[k] !== undefined) group[k] = g[k]; });
  return { id: rid('c', 6), name: group.name, at: Date.now(), layers, tracks, hues, group };
}

/** Adds a composition to a configuration as a new group at the end of the stack. Returns { cfg, id } (empty id when it does not fit). */
export function insertComposition(ctx, cfg, comp) {
  if (!comp || !Array.isArray(comp.layers) || !comp.layers.length) return { cfg, id: '' };
  if (cfg.layers.length + comp.layers.length > ctx.maxLayers || (cfg.studio ? cfg.studio.groups.length : 0) >= ctx.maxGroups) return { cfg, id: '' };
  const next = clone(cfg), st = studioOf(next), gid = rid('g', 4), map = {};
  comp.layers.forEach((l) => { map[l.id] = rid('l', 5); });
  st.groups.push(Object.assign({}, clone(comp.group || {}), { id: gid, name: (comp.group && comp.group.name) || comp.name || 'Composition' }));
  comp.layers.forEach((l) => { next.layers.push(Object.assign(clone(l), { id: map[l.id] })); st.meta[map[l.id]] = Object.assign({}, comp.hues && typeof comp.hues[l.id] === 'number' ? { hue: comp.hues[l.id] } : null, { grp: gid }); });
  (comp.tracks || []).forEach((t) => { if (map[t.l]) st.tracks.push(Object.assign(clone(t), { l: map[t.l] })); });
  return { cfg: ctx.finish(next), id: gid };
}

/** Validates compositions read from storage or a file; anything malformed is dropped. */
export function cleanCompositions(raw, validModule) {
  const out = [];
  (Array.isArray(raw) ? raw : []).forEach((c) => {
    if (out.length >= 40 || !c || typeof c !== 'object' || typeof c.id !== 'string' || !Array.isArray(c.layers) || !c.layers.length || c.layers.length > 8) return;
    if (!c.layers.every((l) => l && typeof l.id === 'string' && typeof l.m === 'string' && (!validModule || validModule(l.m)))) return;
    out.push({ id: c.id.slice(0, 24), name: typeof c.name === 'string' && c.name.trim() ? c.name.trim().slice(0, 40) : 'Composition', at: typeof c.at === 'number' ? c.at : 0, layers: c.layers, tracks: Array.isArray(c.tracks) ? c.tracks : [], hues: c.hues && typeof c.hues === 'object' ? c.hues : {}, group: c.group && typeof c.group === 'object' ? c.group : { name: c.name || 'Composition' } });
  });
  return out;
}
