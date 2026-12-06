// Engine additions: layer timing (hold / repeat / ping-pong), step curves, gradient and curve parameters, group sub-timelines.
//   node --test tests/studio-pro-engine.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = (p) => import(pathToFileURL(path.join(root, p)).href);
const { default: factory } = await load('src/lib/transitions/kit.js');
const { default: animFactory } = await load('src/lib/studio/anim.js');
const base = await load('src/lib/transitions/modules.js');
const s3 = await load('src/lib/studio/modules-studio-3.js');
const s4 = await load('src/lib/studio/modules-studio-4.js');
const hp = await load('src/lib/studio/helpers-pro.js');
const MODS = { ...base.MODULES, ...s3.STUDIO3_MODULES, ...s4.STUDIO4_MODULES };
const kit = animFactory(factory(MODS, { ...base.HELPERS, ...hp.HELPERS_PRO }));
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} !== ${b}`);

test('timing: old layers keep their exact normalised shape, new keys appear only when used', () => {
  const l = kit.normalize({ on: true, layers: [{ m: 'd_wave' }] }).layers[0];
  assert.ok(!('hd' in l) && !('rp' in l) && !('pp' in l));
  const t = kit.normalize({ on: true, layers: [{ m: 'd_wave', hd: 0.2, rp: 3, pp: 1 }] }).layers[0];
  assert.equal(t.hd, 0.2); assert.equal(t.rp, 3); assert.equal(t.pp, 1);
  assert.equal(kit.normalize({ on: true, layers: [{ m: 'd_wave', hd: 9, rp: 99 }] }).layers[0].hd, 0.45);
  assert.equal(kit.normalize({ on: true, layers: [{ m: 'd_wave', hd: 9, rp: 99 }] }).layers[0].rp, 8);
  assert.ok(!('rp' in kit.normalize({ on: true, layers: [{ m: 'r_linear', rp: 4 }] }).layers[0]), 'masks never repeat, so they always end revealed');
  assert.deepEqual(kit.normalize(kit.normalize({ on: true, layers: [{ m: 'd_wave', hd: 0.2, rp: 3, pp: 1 }] })), kit.normalize({ on: true, layers: [{ m: 'd_wave', hd: 0.2, rp: 3, pp: 1 }] }));
});

test('timing: layerTime = window, then hold, then repeat, then reverse', () => {
  const L = (x) => kit.normalize({ on: true, layers: [{ m: 'd_wave', ...x }] }).layers[0];
  near(kit.layerTime(L({}), 0.25), 0.25); near(kit.layerTime(L({ win: [0.2, 0.6] }), 0.4), 0.5);
  near(kit.layerTime(L({ hd: 0.25 }), 0.1), 0); near(kit.layerTime(L({ hd: 0.25 }), 0.5), 0.5); near(kit.layerTime(L({ hd: 0.25 }), 0.9), 1);
  near(kit.layerTime(L({ rp: 2 }), 0.25), 0.5); near(kit.layerTime(L({ rp: 2 }), 0.75), 0.5); near(kit.layerTime(L({ rp: 2 }), 1), 1);
  near(kit.layerTime(L({ rp: 2, pp: 1 }), 0.25), 0.5); near(kit.layerTime(L({ rp: 2, pp: 1 }), 0.4), 0.8); near(kit.layerTime(L({ rp: 2, pp: 1 }), 0.6), 0.8); near(kit.layerTime(L({ rp: 2, pp: 1 }), 1), 0);
  near(kit.layerTime(L({ rev: true }), 0.25), 0.75);
  for (let i = 0; i <= 50; i++) { const v = kit.layerTime(L({ hd: 0.1, rp: 5, pp: 1, rev: true }), i / 50); assert.ok(v >= 0 && v <= 1); }
});

test('step curves quantise, reach 1 and are limited to layers (the whole-transition curve stays smooth)', () => {
  ['step', 'step3', 'step4', 'step6', 'step8', 'step12'].forEach((id) => assert.ok(kit.CURVE_IDS.includes(id), id));
  const c = (t) => kit.makeCurve(kit.normEase({ t }, false, 'linear'));
  near(c('step')(0.49), 0); near(c('step')(0.5), 1); near(c('step4')(0.1), 0); near(c('step4')(0.3), 1 / 3); near(c('step4')(0.6), 2 / 3); near(c('step4')(0.99), 1); near(c('step4')(1), 1); near(c('step4')(0), 0);
  assert.equal(kit.normEase({ t: 'step4' }, true, 'cubicInOut').t, 'cubicInOut');
  assert.equal(kit.normEase({ t: 'step4' }, false, 'linear').t, 'step4');
});

test('gradient and curve parameters: sanitised, never animatable, uniform-ready', () => {
  const g = kit.normalize({ on: true, layers: [{ m: 'fx_gradmap2', p: { g: [[0.9, '#FFFFFF'], [0.1, '#000000'], [2, 'nope'], [0.5, '#ff0000'], [0.2, '#00ff00'], [0.3, '#0000ff']] } }] }).layers[0].p.g;
  assert.equal(g.length, 4); assert.deepEqual(g.map((s) => s[0]), [0.1, 0.2, 0.5, 0.9]); assert.equal(g[3][1], '#ffffff');
  assert.deepEqual(kit.normalize({ on: true, layers: [{ m: 'fx_gradmap2', p: { g: 'x' } }] }).layers[0].p.g, MODS.fx_gradmap2.p[0].def);
  assert.deepEqual(kit.normalize({ on: true, layers: [{ m: 'fx_gradmap2', p: { g: [[0.5, '#ff0000']] } }] }).layers[0].p.g, MODS.fx_gradmap2.p[0].def, 'one stop is not a gradient');
  const cv = kit.normalize({ on: true, layers: [{ m: 'fx_curves', p: { cv: [[1.4, -3], [0.2, 0.9], [0.8, 0.1]] } }] }).layers[0].p.cv;
  assert.deepEqual(cv, [[0.2, 0.9], [0.8, 0.1], [1, 0]]);
  const cfg = kit.normalize({ on: true, layers: [{ m: 'fx_gradmap2', id: 'a' }, { m: 'fx_curves', id: 'b' }] });
  assert.equal(kit.anim.target(cfg.layers[0], 'g'), null); assert.equal(kit.anim.target(cfg.layers[1], 'cv'), null);
  assert.ok(!kit.anim.targets(cfg.layers[0]).some((t) => t[0] === 'g'));
  assert.deepEqual(kit.anim.clean([{ l: 'a', k: 'g', keys: [{ t: 0, v: 1 }] }], cfg), []);
  assert.deepEqual(kit.normalize(cfg), cfg);
});

// ---------------------------------------------------------------- groups
const grouped = (g) => {
  const cfg = kit.normalize({ on: true, layers: [{ m: 'r_linear', id: 'm' }, { m: 'd_wave', id: 'w', str: 1, win: [0.2, 0.8] }, { m: 'fx_edge', id: 'e', str: 0.5 }] });
  const studio = { v: 1, tracks: [], meta: { w: { grp: 'g1' }, e: { grp: 'g1' } }, groups: [{ id: 'g1', name: 'Look', ...g }], markers: [] };
  return { cfg, studio };
};
const run = (g, p, tracks = []) => { const { cfg, studio } = grouped(g); studio.tracks = tracks; const list = kit.anim.compile(kit.anim.clean(tracks, cfg), cfg, studio); kit.anim.apply(cfg, list, p); return { cfg, list }; };

test('groups: a plain folder changes nothing', () => {
  const { cfg } = run({}, 0.5); assert.equal(cfg.layers[1].str, 1); assert.deepEqual(cfg.layers[1].win, [0.2, 0.8]);
  assert.equal(kit.anim.compile([], cfg, grouped({}).studio).groups, undefined);
});
test('groups: intensity scales the strength of every layer in the group, and only those', () => {
  const { cfg } = run({ str: 0.5 }, 0.5); near(cfg.layers[1].str, 0.5); near(cfg.layers[2].str, 0.25); assert.equal(cfg.layers[0].str, 1);
});
test('groups: the timing range squeezes the layers\' own windows into it', () => {
  const { cfg } = run({ w0: 0.5, w1: 1 }, 0.7); near(cfg.layers[1].win[0], 0.6); near(cfg.layers[1].win[1], 0.9); assert.deepEqual(cfg.layers[0].win, [0, 1]);
});
test('groups: the envelope shapes intensity over the group range', () => {
  const at = (env, p) => run({ env, w0: 0.2, w1: 0.8 }, p).cfg.layers[1].str;
  near(at('bell', 0.5), 1); near(at('bell', 0.2), 0); near(at('bell', 0.8), 0, 1e-9); near(at('rise', 0.2), 0); near(at('rise', 0.8), 1); near(at('fall', 0.2), 1); near(at('fall', 0.8), 0);
});
test('groups: applying many frames never compounds, and a layer\'s own keyframes still win', () => {
  const { cfg, studio } = grouped({ str: 0.5, w0: 0.5, w1: 1 }); const list = kit.anim.compile([], cfg, studio);
  for (let i = 0; i < 30; i++) kit.anim.apply(cfg, list, 0.6);
  near(cfg.layers[1].str, 0.5); near(cfg.layers[1].win[0], 0.6);
  const tracks = [{ l: 'w', k: '@str', keys: [{ t: 0, v: 0 }, { t: 1, v: 2 }], loop: 'none', rev: 0, dl: 0, sp: 1 }];
  const r = run({ str: 0.5 }, 0.5, tracks); near(r.cfg.layers[1].str, 0.5, 1e-9); // keyframed 1.0 at p = .5, times the group's 0.5
  const r2 = run({ str: 0.5 }, 1, tracks); near(r2.cfg.layers[1].str, 1);
});
test('groups: window never collapses below the engine minimum', () => {
  const { cfg } = run({ w0: 0.98, w1: 1 }, 1); assert.ok(cfg.layers[1].win[1] - cfg.layers[1].win[0] >= 0.02 - 1e-9);
});

// ---------------------------------------------------------------- compositions (pure group operations)
const C = await load('src/lib/studio/compose.js');
const ctx = { finish: (c) => kit.normalize(c) && Object.assign(kit.normalize(c), c.studio ? { studio: c.studio } : {}), maxLayers: kit.MAXL, maxGroups: 12 };
const base3 = () => {
  const cfg = kit.normalize({ on: true, layers: [{ m: 'r_linear', id: 'm' }, { m: 'd_wave', id: 'w' }, { m: 'fx_edge', id: 'e' }, { m: 'b_blur', id: 'b' }] });
  cfg.studio = { v: 1, tracks: [{ l: 'w', k: 'amp', keys: [{ t: 0, v: 0.01 }, { t: 1, v: 0.05 }], loop: 'none', rev: 0, dl: 0, sp: 1 }], meta: { w: { grp: 'g1', hue: 200, lock: 1 }, e: { grp: 'g1' } }, groups: [{ id: 'g1', name: 'Look', str: 0.5 }, { id: 'g2', name: 'Other' }], markers: [] };
  return cfg;
};
test('compose: patchGroup stores only non-default settings and clamps', () => {
  let c = C.patchGroup(ctx, base3(), 'g1', { str: 1.5, w0: 0.2, w1: 0.9, env: 'bell', name: '  Liquid  ' });
  assert.deepEqual(c.studio.groups[0], { id: 'g1', name: 'Liquid', str: 1.5, w0: 0.2, w1: 0.9, env: 'bell' });
  c = C.patchGroup(ctx, c, 'g1', { str: 1, w0: 0, w1: 1, env: 'none' });
  assert.deepEqual(c.studio.groups[0], { id: 'g1', name: 'Liquid' });
  assert.equal(C.patchGroup(ctx, base3(), 'nope', { str: 2 }).studio.groups[0].str, 0.5);
  assert.equal(C.patchGroup(ctx, base3(), 'g1', { str: 99 }).studio.groups[0].str, 2);
});
test('compose: duplicateGroup copies layers, keyframes and tags with fresh ids, right after the original block', () => {
  const src = base3(), { cfg, id } = C.duplicateGroup(ctx, src, 'g1');
  assert.ok(id && id !== 'g1'); assert.equal(cfg.layers.length, 6);
  assert.deepEqual(cfg.layers.map((l) => l.m), ['r_linear', 'd_wave', 'fx_edge', 'd_wave', 'fx_edge', 'b_blur']);
  assert.equal(new Set(cfg.layers.map((l) => l.id)).size, 6);
  const copies = cfg.layers.filter((l) => cfg.studio.meta[l.id] && cfg.studio.meta[l.id].grp === id); assert.equal(copies.length, 2);
  assert.equal(cfg.studio.tracks.length, 2); assert.ok(cfg.studio.tracks.some((t) => t.l === copies[0].id));
  assert.equal(cfg.studio.meta[copies[0].id].hue, 200); assert.ok(!cfg.studio.meta[copies[0].id].lock, 'a copy is not locked');
  assert.equal(cfg.studio.groups.find((g) => g.id === id).name, 'Look copy'); assert.equal(cfg.studio.groups.find((g) => g.id === id).str, 0.5);
  assert.equal(src.layers.length, 4, 'the original is untouched');
  const full = kit.normalize({ on: true, layers: Array.from({ length: 7 }, (_, i) => ({ m: 'd_wave', id: 'x' + i })) }); full.studio = { v: 1, tracks: [], meta: { x0: { grp: 'g' }, x1: { grp: 'g' } }, groups: [{ id: 'g', name: 'G' }], markers: [] };
  assert.equal(C.duplicateGroup(ctx, full, 'g').id, '', 'does not exceed the layer limit');
});
test('compose: moveGroup moves the block as one and stops at the ends', () => {
  const c = base3(), order = (x) => x.layers.map((l) => l.id).join('');
  assert.equal(order(c), 'mweb');
  const down = C.moveGroup(ctx, c, 'g1', 1); assert.equal(order(down), 'mbwe');
  assert.equal(C.moveGroup(ctx, down, 'g1', 1), down, 'already last: unchanged');
  assert.equal(order(C.moveGroup(ctx, down, 'g1', -1)), 'mweb');
  assert.equal(order(C.moveGroup(ctx, c, 'g1', -1)), 'wemb');
  assert.equal(C.moveGroup(ctx, C.moveGroup(ctx, c, 'g1', -1), 'g1', -1).layers.length, 4);
  assert.equal(C.moveGroup(ctx, c, 'g2', 1), c, 'an empty group does nothing');
});
test('compose: a composition round-trips into another transition', () => {
  const comp = C.extractComposition(base3(), 'g1', 'Liquid reveal');
  assert.equal(comp.layers.length, 2); assert.equal(comp.tracks.length, 1); assert.equal(comp.group.name, 'Liquid reveal'); assert.equal(comp.group.str, 0.5); assert.deepEqual(comp.hues, { w: 200 });
  const target = kit.normalize({ on: true, layers: [{ m: 'r_fade', id: 'a' }] });
  const { cfg, id } = C.insertComposition(ctx, target, JSON.parse(JSON.stringify(comp)));
  assert.ok(id); assert.deepEqual(cfg.layers.map((l) => l.m), ['r_fade', 'd_wave', 'fx_edge']);
  assert.ok(cfg.layers.slice(1).every((l) => cfg.studio.meta[l.id].grp === id)); assert.equal(cfg.studio.tracks[0].l, cfg.layers[1].id);
  assert.equal(cfg.studio.groups[0].name, 'Liquid reveal'); assert.equal(cfg.studio.groups[0].str, 0.5);
  assert.equal(C.extractComposition(base3(), 'g2'), null);
  const list = C.cleanCompositions([comp, { id: 'x' }, { ...comp, id: 'bad', layers: [{ id: 'q', m: 'nope' }] }], (m) => m in MODS); assert.equal(list.length, 1);
});

// ---------------------------------------------------------------- cost model + library helpers
const { estimateCost } = await load('src/lib/studio/cost.js');
const meta = await load('src/lib/studio/effects-meta.js');
// the original formula (doc.ts estimateCost), kept here as the reference: transitions made of original effects must score exactly as before
const oldCost = (cfg, quality) => {
  const q = { performance: { oct: 2, taps: 5 }, balanced: { oct: 3, taps: 9 }, high: { oct: 5, taps: 14 } }[quality];
  let reads = 2, alu = 0, blur = 0, noise = 0, chroma = false;
  cfg.layers.filter((l) => l.on).forEach((l) => {
    const m = MODS[l.m]; if (!m) return;
    if (m.kind === 'blur') blur++; if (m.kind === 'chroma') chroma = true;
    if (m.deps.includes('noise')) { noise++; alu += q.oct * 1.5; } else alu += m.kind === 'color' ? 0.5 : m.kind === 'reveal' ? 0.6 : 1;
    if (l.m === 'd_displace') reads += 6; if (l.m === 'r_luma') reads += 2;
  });
  if (chroma) reads *= 3; if (blur) reads *= q.taps;
  return Math.round((reads + alu) * 10) / 10;
};
test('cost: original-effect transitions score exactly as before, at every quality', () => {
  const ids = Object.keys(base.MODULES);
  let seed = 3; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 120; i++) {
    const layers = Array.from({ length: 1 + Math.floor(rnd() * 6) }, () => ({ m: ids[Math.floor(rnd() * ids.length)] })), cfg = kit.normalize({ on: true, layers });
    for (const q of ['performance', 'balanced', 'high']) assert.equal(estimateCost(cfg, MODS, q).score, oldCost(cfg, q), layers.map((l) => l.m).join());
  }
});
test('cost: heavy Pro effects are counted from their settings and the quality level', () => {
  const c = (layers, q = 'balanced') => estimateCost(kit.normalize({ on: true, layers }), MODS, q);
  const light = c([{ m: 'r_linear' }, { m: 'd_vortex' }]).score, liquid = c([{ m: 'r_linear' }, { m: 'd_liquid' }]).score;
  assert.ok(liquid > light * 2, `${liquid} vs ${light}`);
  assert.ok(c([{ m: 'r_linear' }, { m: 'd_liquid', p: { st: 4 } }]).score > c([{ m: 'r_linear' }, { m: 'd_liquid', p: { st: 1 } }]).score);
  assert.ok(c([{ m: 'r_linear' }, { m: 'd_liquid' }], 'high').score > c([{ m: 'r_linear' }, { m: 'd_liquid' }], 'performance').score);
  assert.ok(c([{ m: 'r_linear' }, { m: 'd_turb', p: { curl: 0 } }]).score < c([{ m: 'r_linear' }, { m: 'd_turb', p: { curl: 0.5 } }]).score);
  assert.ok(c([{ m: 'r_linear' }, { m: 'ch_rgb' }]).score > c([{ m: 'r_linear' }, { m: 'd_vortex' }]).score, 'channel displacement triples the reads');
  assert.equal(c([{ m: 'r_linear' }, { m: 'd_liquid' }, { m: 'fx_metal' }, { m: 'r_pnoise' }, { m: 'ch_rgb' }, { m: 'b_aniso' }], 'high').level, 'heavy');
  assert.equal(c([{ m: 'r_fade' }]).level, 'light');
  assert.equal(c([{ m: 'r_linear' }, { m: 'd_liquid' }, { m: 'fx_metal' }]).heaviest, 'Liquid');
  assert.equal(c([{ m: 'r_linear', on: false }]).score, 2);
});
test('library: favourites, recents, ids, suggestions', () => {
  assert.deepEqual(meta.toggleFav(['a', 'b'], 'c'), ['c', 'a', 'b']); assert.deepEqual(meta.toggleFav(['a', 'b'], 'a'), ['b']);
  assert.deepEqual(meta.pushRecent(['a', 'b', 'c'], 'c'), ['c', 'a', 'b']); assert.equal(meta.pushRecent(Array.from({ length: 8 }, (_, i) => 'x' + i), 'n').length, 8);
  assert.deepEqual(meta.cleanIds(['d_wave', 'gone', 'd_wave', 3, 'r_fade'], (id) => id in MODS), ['d_wave', 'r_fade']);
  assert.equal(meta.perfOf(MODS.d_liquid), 'heavy'); assert.equal(meta.perfOf(MODS.r_fade), 'light'); assert.equal(meta.perfOf(MODS.b_blur), 'medium'); assert.equal(meta.perfOf(MODS.r_noise), 'medium');
  assert.equal(meta.isAdvanced(MODS.d_liquid), true); assert.equal(meta.isAdvanced(MODS.b_blur), false);
  const s = meta.suggest(MODS, ['r_pnoise'], 'r_pnoise', 5); assert.ok(s.includes('d_liquid') && !s.includes('r_pnoise') && s.length <= 5 && s.every((id) => id in MODS));
  assert.ok(meta.suggest(MODS, [], undefined, 5).includes('r_pnoise'), 'an empty stack is told it needs a mask');
  assert.ok(!meta.suggest(MODS, ['d_liquid', 'r_pnoise', 'ch_rgb', 'fx_edge'], 'd_liquid', 5).some((id) => ['d_liquid', 'r_pnoise', 'ch_rgb', 'fx_edge'].includes(id)));
  Object.keys(MODS).forEach((id) => assert.ok(['light', 'medium', 'heavy'].includes(meta.perfOf(MODS[id]))));
});
