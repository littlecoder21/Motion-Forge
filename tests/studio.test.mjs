import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import mfTxFactory from '../src/lib/transitions/kit.js';
import mfTxAnim from '../src/lib/studio/anim.js';
import { MODULES as BASE } from '../src/lib/transitions/modules.js';
import { STUDIO_MODULE_LIST } from '../src/lib/studio/modules-studio.js';
import { MODULES, txKit, normalizeTx } from '../src/lib/transitions/index';
import * as doc from '../src/lib/studio/doc';
import { createHistory } from '../src/lib/studio/history';
import { toFile, parseFile } from '../src/lib/studio/library';
import { transitionExport } from '../src/lib/transitions/export';

const LEAD = { distort: 3, reveal: 2, color: 5 };
const RET = { distort: 'vec2', reveal: 'float', color: 'vec3' };
const GLT = { f: 'float', b: 'float', s: 'float', pt: 'vec2', c: 'vec3' };
const HEX = /^#[0-9a-f]{6}$/i;

// ------------------------------------------------------------------ registry
test('studio modules: unique ids, merged into the one registry', () => {
  const ids = STUDIO_MODULE_LIST.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
  ids.forEach((id) => { assert.ok(!(id in BASE), `${id} collides with a base module`); assert.ok(MODULES[id], `${id} missing from merged registry`); });
  Object.keys(BASE).forEach((id) => assert.ok(MODULES[id], `${id} dropped from merged registry`));
  assert.ok(STUDIO_MODULE_LIST.length >= 20);
});

test('studio modules: GLSL signature matches the kit contract and the parameter schema', () => {
  for (const m of STUDIO_MODULE_LIST) {
    assert.ok(['distort', 'reveal', 'color'].includes(m.kind), m.id);
    const sig = new RegExp(`${RET[m.kind]}\\s+${m.id}\\(([^)]*)\\)`).exec(m.glsl);
    assert.ok(sig, `${m.id}: entry function "${RET[m.kind]} ${m.id}(" not found`);
    const args = sig[1].split(',').map((a) => a.trim().split(/\s+/));
    assert.equal(args.length, LEAD[m.kind] + m.p.length, `${m.id}: argument count`);
    m.p.forEach((P, i) => assert.equal(args[LEAD[m.kind] + i][0], GLT[P.t], `${m.id}.${P.k}: GLSL type`));
    ['noise', 'fields', 'cells'].length; m.deps.forEach((d) => assert.ok(['noise', 'fields', 'cells'].includes(d), `${m.id}: dep ${d}`));
    assert.ok(m.name && m.desc && m.cat, `${m.id}: label, description and category`);
    const edges = [...m.glsl.matchAll(/smoothstep\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/g)];
    edges.forEach((e) => assert.ok(parseFloat(e[1]) < parseFloat(e[2]), `${m.id}: smoothstep edges must ascend`));
    const keys = new Set();
    m.p.forEach((P) => {
      assert.match(P.k, /^[a-z][a-z0-9]*$/i, `${m.id}: key ${P.k}`); assert.ok(!keys.has(P.k), `${m.id}: duplicate ${P.k}`); keys.add(P.k);
      assert.ok(P.label, `${m.id}.${P.k}: label`);
      if (P.t === 'f') { assert.ok(P.min < P.max && P.def >= P.min && P.def <= P.max && P.step > 0, `${m.id}.${P.k}: range`); }
      else if (P.t === 'b') assert.ok(P.def === 0 || P.def === 1);
      else if (P.t === 's') assert.ok(P.opts.length > 1 && P.opts.some((o) => o[0] === P.def), `${m.id}.${P.k}: select default`);
      else if (P.t === 'pt') assert.ok(Array.isArray(P.def) && P.def.length === 2);
      else if (P.t === 'c') assert.match(P.def, HEX);
      else assert.fail(`${m.id}.${P.k}: unknown type ${P.t}`);
    });
  }
});

// ------------------------------------------------------------------ keyframes
const base = () => txKit.normalize({
  on: true,
  layers: [
    { id: 'rot', m: 'd_rotate', p: { ang: 25, zoom: 1.3, fol: 1 } },
    { id: 'duo', m: 'fx_duotone', p: { c1: '#000000', c2: '#ffffff', con: 1, amt: 1 } },
    { id: 'pol', m: 'r_polygon', p: { n: 6 } },
  ],
});
const trackFor = (extra = {}) => ({ l: 'rot', k: 'ang', keys: [{ t: 0, v: 0 }, { t: 1, v: 100 }], ...extra });
const run = (cfg, tracks, p) => { const list = txKit.anim.compile(txKit.anim.clean(tracks, cfg), cfg); txKit.anim.apply(cfg, list, p); return cfg; };

test('clean: drops what cannot be animated, clamps, sorts and de-duplicates', () => {
  const cfg = base(), A = txKit.anim;
  const out = A.clean([
    { l: 'rot', k: 'ang', keys: [{ t: 1, v: 9999 }, { t: 0, v: -9999 }, { t: 0.5, v: 'x' }, { t: 0.5, v: 10 }, { t: 0.5, v: 20 }] },
    { l: 'ghost', k: 'ang', keys: [{ t: 0, v: 1 }] },
    { l: 'rot', k: 'nope', keys: [{ t: 0, v: 1 }] },
    { l: 'pol', k: 'n', keys: [] },
    { l: 'rot', k: 'ang', keys: [{ t: 0, v: 5 }] }, // duplicate track
  ], cfg);
  assert.equal(out.length, 1);
  const P = MODULES.d_rotate.p.find((x) => x.k === 'ang');
  assert.deepEqual(out[0].keys.map((k) => k.t), [0, 0.5, 1]);
  assert.equal(out[0].keys[0].v, P.min); assert.equal(out[0].keys[2].v, P.max); assert.equal(out[0].keys[1].v, 20);
  assert.equal(A.clean('nope', cfg).length, 0);
  assert.equal(A.clean([{ l: 'rot', k: 'fol', keys: [{ t: 0, v: 0 }] }], cfg).length, 1, 'toggles can be animated');
  const sel = STUDIO_MODULE_LIST.find((m) => m.p.some((P) => P.t === 's'));
  const sc = txKit.normalize({ on: true, layers: [{ id: 's1', m: sel.id }] });
  assert.equal(A.clean([{ l: 's1', k: sel.p.find((P) => P.t === 's').k, keys: [{ t: 0, v: 1 }] }], sc).length, 0, 'select parameters are compile-time and cannot be animated');
});

test('sample: linear, eased, hold, points, colours and toggles', () => {
  const cfg = base(), A = txKit.anim;
  const v = (tracks, p) => { const l = A.compile(A.clean(tracks, cfg), cfg); return A.sample(l[0], p); };
  assert.equal(v([trackFor()], 0.25), 25); assert.equal(v([trackFor()], 0), 0); assert.equal(v([trackFor()], 1), 100); assert.equal(v([trackFor()], 5), 100);
  assert.ok(Math.abs(v([trackFor({ keys: [{ t: 0, v: 0, e: { t: 'quadIn' } }, { t: 1, v: 100 }] })], 0.5) - 25) < 1e-6, 'segment easing comes from the left key');
  assert.equal(v([trackFor({ keys: [{ t: 0, v: 0, h: 1 }, { t: 1, v: 100 }] })], 0.9), 0, 'hold keeps the left value');
  assert.equal(v([trackFor({ keys: [{ t: 0.4, v: 40 }, { t: 0.6, v: 60 }] })], 0.1), 40, 'before the first key holds it');
  const pt = v([{ l: 'rot', k: 'c', keys: [{ t: 0, v: [0, 0] }, { t: 1, v: [1, 0.5] }] }], 0.5); assert.deepEqual([pt[0], pt[1]], [0.5, 0.25]);
  assert.equal(v([{ l: 'duo', k: 'c2', keys: [{ t: 0, v: '#000000' }, { t: 1, v: '#ffffff' }] }], 0.5), '#808080');
  assert.equal(v([{ l: 'rot', k: 'fol', keys: [{ t: 0, v: 0 }, { t: 1, v: 1 }] }], 0.5), 0);
});

test('localTime: delay, speed, loop, ping-pong and reverse', () => {
  const lt = (o, p) => txKit.anim.localTime({ loop: 'none', rev: 0, dl: 0, sp: 1, ...o }, p);
  assert.equal(lt({ dl: 0.5 }, 0.25), 0); assert.equal(lt({ dl: 0.5 }, 0.75), 0.25);
  assert.equal(lt({ sp: 2 }, 0.25), 0.5); assert.equal(lt({ sp: 2 }, 0.9), 1);
  assert.ok(Math.abs(lt({ loop: 'loop', sp: 2 }, 0.75) - 0.5) < 1e-9); assert.equal(lt({ loop: 'loop', sp: 2 }, 1), 1);
  assert.ok(Math.abs(lt({ loop: 'pingpong', sp: 2 }, 0.75) - 0.5) < 1e-9); assert.ok(Math.abs(lt({ loop: 'pingpong', sp: 3 }, 0.5) - 0.5) < 1e-9);
  assert.equal(lt({ rev: 1 }, 0.25), 0.75);
});

test('apply: writes into the live config and respects parameter ranges', () => {
  const cfg = run(base(), [trackFor()], 0.5); assert.equal(cfg.layers[0].p.ang, 50);
  const lo = run(base(), [trackFor({ keys: [{ t: 0, v: 0 }, { t: 1, v: 100, e: { t: 'spring' } }] })], 0.5);
  assert.ok(lo.layers[0].p.ang >= -360 && lo.layers[0].p.ang <= 360);
  const c2 = base(); run(c2, [{ l: 'rot', k: 'c', keys: [{ t: 0, v: [0.1, 0.2] }, { t: 1, v: [0.9, 0.8] }] }], 0.5);
  assert.deepEqual(c2.layers[0].p.c, [0.5, 0.5]);
});

test('layer fields: strength, window and mask operations', () => {
  const cfg = base(), A = txKit.anim;
  assert.equal(run(cfg, [{ l: 'rot', k: '@str', keys: [{ t: 0, v: 0 }, { t: 1, v: 2 }] }], 0.5).layers[0].str, 1);
  const w = base(); run(w, [{ l: 'rot', k: '@w0', keys: [{ t: 0, v: 0.97 }] }], 0.5);
  assert.ok(w.layers[0].win[1] - w.layers[0].win[0] >= 0.02 - 1e-9, 'window keeps its minimum length');
  assert.equal(A.clean([{ l: 'rot', k: '@moff', keys: [{ t: 0, v: 0.2 }] }], cfg).length, 0, 'mask offset only exists on reveal layers');
  const m = base(); run(m, [{ l: 'pol', k: '@moff', keys: [{ t: 0, v: -0.5 }, { t: 1, v: 0.5 }] }], 0.5); assert.equal(m.layers[2].mk.off, 0);
  assert.equal(A.valueAt(base(), undefined, 'rot', 'ang', 0.5), 25, 'valueAt without a track is the base value');
  assert.equal(A.valueAt(base(), { tracks: [trackFor()] }, 'rot', 'ang', 0.5), 50);
});

test('controller wrapper: keyframes are applied before each inner frame, with the right progress', () => {
  const real = mfTxFactory(MODULES, {});
  const seen = [];
  const fake = { ...real, controller() {
    let cfg = null; const st = { live: false, host: -1, other: -1 };
    return { state: st, configure(raw) { cfg = real.normalize(raw); }, config: () => cfg, frame() { seen.push(cfg.layers[0] ? cfg.layers[0].p.ang : null); st.live = true; return st; }, on: () => true };
  } };
  const c = mfTxAnim(fake).controller({});
  const animated = () => ({ on: true, layers: [{ id: 'rot', m: 'd_rotate' }], studio: { v: 1, tracks: [trackFor()] } });
  c.configure(animated());
  c.frame(0.25, 1, false); assert.equal(seen.pop(), 25, 'next: progress is the fraction travelled');
  c.state.live = false; c.frame(0.25, -1, false); assert.equal(seen.pop(), 75, 'previous: progress still runs 0 to 1');
  // once a session is drawing, its own progress is exact (an interrupted transition remaps it)
  c.configure(animated()); c.state.live = true; c.state.p = 0.8; c.frame(0.1, 1, false); assert.equal(seen.pop(), 80);
  // no studio data: the inner controller's values are left alone
  c.configure({ on: true, layers: [{ id: 'rot', m: 'd_rotate' }] }); c.state.live = false; c.frame(0.5, 1, false); assert.equal(seen.pop(), 25);
  // switching a transition off must not throw
  c.configure({ on: false, layers: [] }); c.frame(0.5, 1, false);
});

test('wrapped normalize hands studio data through; base normalize does not invent it', () => {
  const raw = { on: true, layers: [{ id: 'rot', m: 'd_rotate' }], studio: { v: 1, tracks: [trackFor()] } };
  assert.equal(txKit.normalize(raw).studio, raw.studio);
  assert.equal(txKit.normalize({ on: true, layers: [] }).studio, undefined);
});

// ------------------------------------------------------------------ project model
test('normalizeTx keeps valid studio data and removes it when nothing is left', () => {
  const raw = { ...base(), studio: { v: 1, tracks: [trackFor()], meta: { rot: { lock: 1, hue: 999, grp: 'nope' }, gone: { lock: 1 } }, groups: [{ id: 'g1', name: 'Motion' }], markers: [{ t: 2, name: 'End' }] } };
  const n = normalizeTx(raw);
  assert.equal(n.studio.tracks.length, 1); assert.deepEqual(n.studio.meta, { rot: { lock: 1, hue: 360 } });
  assert.equal(n.studio.markers[0].t, 1); assert.equal(n.studio.groups[0].name, 'Motion');
  const empty = normalizeTx({ ...base(), studio: { v: 1, tracks: [{ l: 'ghost', k: 'x', keys: [{ t: 0, v: 1 }] }] } });
  assert.equal(empty.studio, undefined, 'projects without usable studio data keep their previous shape');
  assert.equal(normalizeTx(null), undefined);
});

// ------------------------------------------------------------------ editing operations
const tx = () => normalizeTx(base());
test('layers: add, duplicate with keyframes, move, remove', () => {
  let c = doc.setKey(tx(), 'rot', 'ang', 0, 0).cfg; c = doc.setKey(c, 'rot', 'ang', 1, 90).cfg;
  const n0 = c.layers.length;
  c = doc.addLayer(c, 'r_hex'); assert.equal(c.layers.length, n0 + 1); assert.equal(c.layers[n0].m, 'r_hex');
  assert.equal(doc.addLayer(c, 'not_a_module').layers.length, n0 + 1);
  const d = doc.duplicateLayer(c, 'rot'); assert.equal(d.layers.length, n0 + 2);
  const copy = d.layers[1]; assert.notEqual(copy.id, 'rot'); assert.equal(doc.trackOf(d, copy.id, 'ang').keys.length, 2, 'duplicate carries its keyframes');
  const mv = doc.moveLayer(d, 'rot', 3); assert.equal(mv.layers[3].id, 'rot');
  const rm = doc.removeLayer(d, 'rot'); assert.ok(!rm.layers.some((l) => l.id === 'rot')); assert.equal(doc.trackOf(rm, 'rot', 'ang'), undefined, 'removing a layer removes its tracks');
  let full = tx(); for (let i = 0; i < 20; i++) full = doc.addLayer(full, 'r_hex'); assert.equal(full.layers.length, txKit.MAXL);
  const before = JSON.stringify(c); doc.addLayer(c, 'r_hex'); doc.removeLayer(c, 'rot'); assert.equal(JSON.stringify(c), before, 'inputs are never mutated');
});

test('keys: add, replace in place, patch, move, remove, clear', () => {
  let r = doc.setKey(tx(), 'rot', 'ang', 0.5, 10); assert.equal(r.index, 0);
  r = doc.setKey(r.cfg, 'rot', 'ang', 0.25, 5); assert.equal(r.index, 0); assert.equal(doc.trackOf(r.cfg, 'rot', 'ang').keys.length, 2);
  r = doc.setKey(r.cfg, 'rot', 'ang', 0.5, 99); assert.equal(doc.trackOf(r.cfg, 'rot', 'ang').keys.length, 2, 'same time replaces');
  const p = doc.patchKey(r.cfg, 'rot', 'ang', 0, { t: 0.9 }); assert.equal(p.index, 1, 'moving past a neighbour re-sorts and reports the new index');
  const e = doc.patchKey(p.cfg, 'rot', 'ang', 0, { e: { t: 'quadIn', os: 1, z: 0.55, b: [0.4, 0, 0.2, 1] } });
  assert.equal(doc.trackOf(e.cfg, 'rot', 'ang').keys[0].e.t, 'quadIn');
  assert.equal(doc.trackOf(doc.patchKey(e.cfg, 'rot', 'ang', 0, { e: null }).cfg, 'rot', 'ang').keys[0].e, undefined);
  const lp = doc.patchTrack(e.cfg, 'rot', 'ang', { loop: 'pingpong', sp: 2 }); assert.equal(doc.trackOf(lp, 'rot', 'ang').loop, 'pingpong');
  const k1 = doc.removeKey(e.cfg, 'rot', 'ang', 0); assert.equal(doc.trackOf(k1, 'rot', 'ang').keys.length, 1);
  assert.equal(doc.trackOf(doc.removeKey(k1, 'rot', 'ang', 0), 'rot', 'ang'), undefined, 'last key removes the track');
  assert.equal(doc.trackOf(doc.clearTrack(e.cfg, 'rot', 'ang'), 'rot', 'ang'), undefined);
  assert.equal(doc.currentValue(tx(), 'rot', 'ang', 0.3), 25);
});

test('meta and markers', () => {
  let c = doc.setMeta(tx(), 'rot', { lock: 1, hue: 200 }); assert.ok(doc.isLocked(c, 'rot'));
  c = doc.setMeta(c, 'rot', { lock: undefined }); assert.ok(!doc.isLocked(c, 'rot')); assert.equal(c.studio.meta.rot.hue, 200);
  c = doc.setMeta(c, 'rot', { hue: undefined }); assert.equal(c.studio, undefined, 'empty studio data disappears');
  c = doc.addMarker(tx(), 0.4, 'Peak'); assert.equal(c.studio.markers[0].name, 'Peak'); assert.equal(doc.removeMarker(c, 0).studio, undefined);
});

test('mutate: deterministic, in range, structure preserved', () => {
  const c = tx(), a = doc.mutate(c, 7, 0.3), b = doc.mutate(c, 7, 0.3), o = doc.mutate(c, 8, 0.3);
  assert.deepEqual(a, b); assert.notDeepEqual(a.layers, o.layers);
  assert.deepEqual(a.layers.map((l) => l.m), c.layers.map((l) => l.m));
  a.layers.forEach((l) => MODULES[l.m].p.forEach((P) => { if (P.t === 'f') assert.ok(l.p[P.k] >= P.min && l.p[P.k] <= P.max); }));
  assert.equal(a.layers[1].p.c1, c.layers[1].p.c1, 'colours are kept');
  assert.equal(doc.mutate(c, 0, 0).layers[0].p.ang, c.layers[0].p.ang, 'amount 0 changes nothing');
});

test('cost estimate and checks', () => {
  const light = tx(); let heavy = doc.addLayer(light, 'b_blur'); heavy = doc.addLayer(heavy, 'c_split');
  const has = (id) => !!MODULES[id];
  if (has('b_blur') && has('c_split')) assert.ok(doc.estimateCost(heavy).score > doc.estimateCost(light).score);
  assert.ok(doc.estimateCost(light, 'high').score >= doc.estimateCost(light, 'performance').score);
  assert.ok(['light', 'medium', 'heavy'].includes(doc.estimateCost(light).level));
  assert.ok(doc.checkConfig(txKit.normalize({ on: true, layers: [] })).length > 0);
  assert.equal(doc.checkConfig(light).filter((s) => s.startsWith('No ')).length, 0);
});

test('history: undo, redo, coalescing and limit', () => {
  let t = 0; const h = createHistory(0, { now: () => t, limit: 3 });
  h.push(1); h.push(2, 'drag'); t += 100; h.push(3, 'drag'); t += 100; h.push(4, 'drag');
  assert.equal(h.value, 4); assert.equal(h.undo(), 1, 'a drag is one step'); assert.equal(h.redo(), 4);
  t += 5000; h.push(5, 'drag'); assert.equal(h.undo(), 4, 'a pause starts a new step');
  h.push(9); assert.equal(h.canRedo, false); h.reset(0); assert.equal(h.canUndo, false);
  const lim = createHistory(0, { limit: 2 }); [1, 2, 3, 4].forEach((v) => lim.push(v)); lim.undo(); lim.undo(); assert.equal(lim.canUndo, false);
});

test('library files: round trip, older formats, garbage', () => {
  let c = doc.setKey(tx(), 'rot', 'ang', 0, 0).cfg; c = doc.setKey(c, 'rot', 'ang', 1, 90).cfg;
  const back = parseFile(JSON.stringify(toFile('My transition', c)));
  assert.equal(back.name, 'My transition'); assert.equal(back.cfg.studio.tracks[0].keys.length, 2);
  assert.ok(parseFile(JSON.stringify({ name: 'old', cfg: base() })), 'older panel files import');
  assert.ok(parseFile(JSON.stringify(base())), 'bare configs import');
  assert.equal(parseFile('{nope'), null); assert.equal(parseFile('[]'), null); assert.equal(parseFile('{"cfg":5}'), null);
});

// ------------------------------------------------------------------ export
const project = (cfg) => ({ tx: cfg, slides: [], active: 0 });
test('export: no keyframes means no driver; keyframes embed it and it runs', () => {
  const plain = transitionExport(project({ ...tx(), on: true }), true);
  assert.ok(plain && !plain.js.includes('mfTxAnim'), 'transitions without keyframes export exactly as before');
  let c = doc.setKey({ ...tx(), on: true }, 'rot', 'ang', 0, 0).cfg; c = doc.setKey(c, 'rot', 'ang', 1, 90).cfg;
  const out = transitionExport(project({ ...c, on: true }), true);
  assert.ok(out.js.includes('mfTxAnim') && out.bytes > plain.bytes);
  assert.ok(out.modules.includes('d_rotate') && !out.modules.includes('r_hex'), 'only used modules are embedded');
  const mfTx = new Function(out.js + '\nreturn mfTx;')();
  assert.equal(typeof mfTx.controller, 'function'); assert.equal(typeof mfTx.anim.sample, 'function');
  const cfg = mfTx.normalize({ ...c, on: true }); const list = mfTx.anim.compile(mfTx.anim.clean(c.studio.tracks, cfg), cfg);
  assert.equal(mfTx.anim.sample(list[0], 0.5), 45, 'the embedded driver evaluates the same keyframes');
  assert.equal(transitionExport(project({ ...c, on: false }), true), null); assert.equal(transitionExport(project(undefined), true), null);
});

test('setValue edits parameters and layer fields without touching keyframes', () => {
  let c = doc.setKey(tx(), 'rot', 'ang', 0, 0).cfg;
  const v = doc.setValue(c, 'rot', 'ang', 77); assert.equal(v.layers[0].p.ang, 77); assert.equal(doc.trackOf(v, 'rot', 'ang').keys.length, 1);
  assert.equal(doc.setValue(c, 'rot', '@str', 2).layers[0].str, 2);
  assert.deepEqual(doc.setValue(c, 'rot', 'c', [0.2, 0.7]).layers[0].p.c, [0.2, 0.7]);
  assert.equal(doc.setValue(c, 'rot', 'nope', 1), c, 'unknown targets are ignored');
  assert.equal(doc.setValue(c, 'pol', '@moff', 0.25).layers[2].mk.off, 0.25);
});

test('patchConfig: whole-transition settings are sanitised', () => {
  const c = doc.patchConfig(tx(), { duration: 99999, name: 'Renamed' });
  assert.equal(c.name, 'Renamed'); assert.ok(c.duration <= 20000 && c.duration > 0, 'duration is clamped by the kit');
  assert.equal(doc.patchConfig(tx(), { duration: 1200 }).duration, 1200);
});
