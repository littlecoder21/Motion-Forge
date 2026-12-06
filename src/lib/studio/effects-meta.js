/*
 * MotionForge Studio effect library helpers (pure; no imports): favourites, recently used, cost class, Basic / Advanced label and
 * "works well with" suggestions. The picker component keeps the lists in browser storage; this file only decides what they contain.
 */
const MAX_FAV = 60, MAX_RECENT = 8;

/** Cost class shown beside an effect: the module's own `perf`, else a guess from what it is made of. */
export const perfOf = (m) => m.perf || (m.kind === 'blur' || (m.deps || []).indexOf('noise') >= 0 ? 'medium' : 'light');
/** Advanced when the effect has controls tucked into the Advanced section (or a long list of them). */
export const isAdvanced = (m) => m.p.some((P) => P.adv) || m.p.length > 8;

/** Adds the id to the list, or removes it when it is there. Returns a new list. */
export function toggleFav(list, id) { return list.indexOf(id) >= 0 ? list.filter((x) => x !== id) : [id, ...list].slice(0, MAX_FAV); }
/** Puts the id first, without duplicates, keeping the list short. Returns a new list. */
export function pushRecent(list, id) { return [id, ...list.filter((x) => x !== id)].slice(0, MAX_RECENT); }
/** Keeps only ids that still exist, once each. */
export function cleanIds(raw, valid, max) { const out = []; (Array.isArray(raw) ? raw : []).forEach((x) => { if (typeof x === 'string' && valid(x) && out.indexOf(x) < 0 && out.length < (max || MAX_FAV)) out.push(x); }); return out; }

// hand-picked companions for the heavier effects: what usually sits next to them in a good transition
const PAIRS = {
  d_liquid: ['r_pnoise', 'ch_rgb', 'fx_edge', 'b_aniso', 'fx_lgg'], d_turb: ['r_pnoise', 'ch_rgb', 'fx_lgg'], d_xy: ['ch_rgb', 'r_checker', 'fx_chromnoise'], d_vortex: ['r_radial', 'b_rot', 'fx_burst'],
  d_mfield: ['b_vel', 'r_pnoise', 'ch_rgb'], d_vfield: ['b_vel', 'r_pnoise', 'ch_rgb'], d_dmap: ['ch_rgb', 'fx_sweep', 'r_linear'], d_pan: ['b_dir', 'd_barrel', 'fx_sweep'], d_barrel: ['ch_rgb', 'b_zoomx'],
  d_tiles: ['r_checker', 'r_cells', 'fx_edge'], d_block: ['r_cells', 'ch_rgb', 'fx_chromnoise'], d_scatter: ['r_dissolve', 'fx_glow'], d_haze: ['r_fade', 'fx_lgg'], d_fabric: ['r_linear', 'fx_edge'],
  r_pnoise: ['d_liquid', 'd_turb', 'fx_edge', 'ch_rgb'], r_meta: ['d_liquid', 'fx_edge'], r_checker: ['d_tiles', 'fx_neon'], r_tear: ['fx_edge', 'fx_grain'], r_channel: ['fx_gradmap'],
  fx_neon: ['fx_arc', 'fx_burst', 'ch_rgb'], fx_arc: ['fx_neon', 'fx_burst'], fx_laser: ['r_linear', 'ch_rgb'], fx_plasma: ['r_linear', 'd_turb'], fx_frost: ['r_pnoise', 'd_dmap', 'fx_lgg'], fx_metal: ['r_pnoise', 'd_liquid'],
  fx_gradmap: ['fx_curves', 'r_fade'], fx_gradmap2: ['fx_curves', 'r_fade'], fx_curves: ['fx_gradmap2'], fx_flare: ['r_linear', 'fx_lgg'], ch_rgb: ['b_zoomx', 'd_barrel', 'fx_chromnoise'], c_split: ['b_dir', 'd_glitch'],
  b_focus: ['r_fade', 'fx_lgg'], b_vel: ['d_mfield', 'd_vortex'],
};
const FILL = { reveal: ['r_pnoise', 'r_linear', 'r_checker'], distort: ['d_liquid', 'd_turb', 'd_xy'], colorsplit: ['ch_rgb', 'c_split'], color: ['fx_edge', 'fx_neon', 'fx_lgg'] };

/**
 * Up to `n` effects worth adding next. Companions of the selected effect come first, then whatever the stack is missing (a mask, a warp,
 * a colour split, light), never an effect that is already in the stack and never an id that no longer exists.
 */
export function suggest(mods, stackIds, selectedId, n) {
  const have = new Set(stackIds), out = [], kinds = new Set(stackIds.map((id) => mods[id] && mods[id].kind));
  const add = (id) => { if (mods[id] && !have.has(id) && out.indexOf(id) < 0 && out.length < (n || 5)) out.push(id); };
  (PAIRS[selectedId] || []).forEach(add);
  if (!kinds.has('reveal')) FILL.reveal.forEach(add);
  if (!kinds.has('distort')) FILL.distort.forEach(add);
  if (kinds.has('distort') && !kinds.has('chroma') && !kinds.has('chan')) FILL.colorsplit.forEach(add);
  if (kinds.has('reveal') && !kinds.has('color')) FILL.color.forEach(add);
  return out;
}
