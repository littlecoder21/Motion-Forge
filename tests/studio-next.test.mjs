import test from 'node:test';
import assert from 'node:assert/strict';
import { STUDIO2_MODULE_LIST } from '../src/lib/studio/modules-studio-2.js';
import { STUDIO_PRESETS } from '../src/lib/studio/presets-studio.js';
import { MODULES, MODULE_LIST, PRESETS, PRESET_MAP, CATEGORIES, presetConfig, normalizeTx, txKit, isStudioModule } from '../src/lib/transitions/index';
import * as doc from '../src/lib/studio/doc';
import { createHistory } from '../src/lib/studio/history';
import { quickControls, readControl, writeControl, presetOf } from '../src/lib/studio/quick';
import { graphOf, compileGraph, applyGraph, connect, chainOf, kindOfModule } from '../src/lib/studio/graph';
import { addSample, fitCost, predictMs, budgetNote, nextScale } from '../src/lib/studio/calibrate';

const LEAD = { distort: 3, reveal: 2, color: 5 }, RET = { distort: 'vec2', reveal: 'float', color: 'vec3' }, GLT = { f: 'float', b: 'float', s: 'float', pt: 'vec2', c: 'vec3' };
const mk = (layers) => normalizeTx({ on: true, layers });
const L = (id, m, p = {}, x = {}) => ({ id, m, p, ...x });

// ------------------------------------------------------------------ new effect modules
test('studio modules 2: registry, GLSL contract and parameter schema', () => {
  assert.ok(STUDIO2_MODULE_LIST.length >= 6);
  const ids = MODULE_LIST.map((m) => m.id); assert.equal(new Set(ids).size, ids.length, 'ids are unique across all three module sets');
  for (const m of STUDIO2_MODULE_LIST) {
    assert.ok(MODULES[m.id] && isStudioModule(m.id), `${m.id} merged`);
    const sig = new RegExp(`${RET[m.kind]}\\s+${m.id}\\(([^)]*)\\)`).exec(m.glsl); assert.ok(sig, `${m.id}: entry function`);
    const args = sig[1].split(',').map((a) => a.trim().split(/\s+/)); assert.equal(args.length, LEAD[m.kind] + m.p.length, `${m.id}: argument count`);
    m.p.forEach((P, i) => assert.equal(args[LEAD[m.kind] + i][0], GLT[P.t], `${m.id}.${P.k}: GLSL type`));
    assert.ok(!/[\w)\s]%[\w(\s]/.test(m.glsl.replace(/\/\/.*$/gm, '')), `${m.id}: no % operator in GLSL ES 1.00`);
    [...m.glsl.matchAll(/smoothstep\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/g)].forEach((e) => assert.ok(parseFloat(e[1]) < parseFloat(e[2]), `${m.id}: smoothstep edges ascend`));
    m.deps.forEach((d) => assert.ok(['noise', 'fields', 'cells'].includes(d)));
    m.p.forEach((P) => { if (P.t === 'f') assert.ok(P.min < P.max && P.def >= P.min && P.def <= P.max, `${m.id}.${P.k}`); else if (P.t === 's') assert.ok(P.opts.some((o) => o[0] === P.def), `${m.id}.${P.k} default is an option`); });
    if (m.kind === 'reveal') assert.ok(m.glsl.includes('rv(') || m.glsl.includes('smoothstep('), `${m.id}: reveal goes through the front function or a smoothstep`);
  }
  const paired = (a, b, keys) => keys.forEach((k) => { assert.deepEqual(MODULES[a].p.find((P) => P.k === k)?.def, MODULES[b].p.find((P) => P.k === k)?.def, `${a}/${b} share ${k}`); });
  paired('r_tris', 'd_triangles', ['cols', 'rows', 'md', 'sp', 'sd']);
});

// ------------------------------------------------------------------ presets
test('studio presets: library shape, valid references, keyframes survive normalisation', () => {
  assert.ok(STUDIO_PRESETS.length >= 16 && STUDIO_PRESETS.filter((p) => p.tracks?.length).length >= 5);
  assert.ok(CATEGORIES.some((c) => c.id === 'studio'));
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length, 'ids unique across the whole library');
  for (const pr of STUDIO_PRESETS) {
    assert.equal(PRESET_MAP[pr.id], pr); assert.equal(pr.cat, 'studio'); assert.ok(pr.name && pr.desc && pr.tags.length, pr.id);
    pr.layers.forEach((l) => assert.ok(MODULES[l.m], `${pr.id}: module ${l.m}`));
    const cfg = presetConfig(pr); assert.equal(cfg.layers.length, pr.layers.length, `${pr.id}: no layer dropped`); assert.equal(cfg.preset, pr.id); assert.equal(cfg.on, true);
    cfg.layers.forEach((l, i) => { assert.equal(l.id, 'l' + i); Object.keys(pr.layers[i].p ?? {}).forEach((k) => assert.ok(MODULES[l.m].p.some((P) => P.k === k), `${pr.id}: l${i} param ${k} exists`)); });
    assert.equal(cfg.studio?.tracks.length ?? 0, pr.tracks?.length ?? 0, `${pr.id}: every keyframe track is valid and kept`);
    const ids = new Set(); const kinds = cfg.layers.map((l) => MODULES[l.m].kind);
    assert.ok(kinds.includes('reveal'), `${pr.id}: has a mask`);
    assert.ok(pr.ctl.length >= 3 && pr.ctl.length <= 6, `${pr.id}: 3-6 quick controls`);
    pr.ctl.forEach((c) => {
      assert.ok(!ids.has(c.id), `${pr.id}: duplicate control ${c.id}`); ids.add(c.id);
      const check = (i, k) => { const l = cfg.layers[i]; assert.ok(l, `${pr.id}.${c.id}: layer ${i}`); assert.ok(txKit.anim.target(l, k) || MODULES[l.m].p.some((P) => P.k === k && P.t === 's'), `${pr.id}.${c.id}: ${k} is a parameter or layer field of ${l.m}`); assert.ok(!pr.tracks?.some((t) => t.l === 'l' + i && t.k === k), `${pr.id}.${c.id}: a quick control must not fight a keyframe track`); };
      check(c.layer, c.param); (c.also ?? []).forEach(([i, k]) => check(i, k));
    });
    if (typeof txKit.buildShader === 'function') { const src = txKit.buildShader(txKit.prepare(cfg), txKit.QUALITY.balanced); assert.ok(src.includes('void main'), `${pr.id}: shader builds`); cfg.layers.forEach((l) => assert.ok(src.includes(l.m + '('), `${pr.id}: ${l.m} in shader`)); }
  }
  const star = presetConfig(PRESET_MAP['st-star-iris'], { on: false }); assert.equal(star.on, false, 'over wins');
});

// ------------------------------------------------------------------ quick mode
test('quick mode: controls come from the preset, write every linked target, respect keyframes and edits', () => {
  const tri = presetConfig(PRESET_MAP['st-triangle-shatter']); const cs = quickControls(tri);
  assert.ok(cs.length >= 4); const cols = cs.find((c) => c.id === 'cols'); assert.equal(cols.t, 'f'); assert.equal(cols.also.length, 1);
  const next = writeControl(tri, cols, 20); assert.equal(next.layers[0].p.cols, 20); assert.equal(next.layers[1].p.cols, 20, 'paired warp follows the mask');
  assert.equal(readControl(next, quickControls(next).find((c) => c.id === 'cols')), 20);
  assert.equal(next.layers.length, tri.layers.length, 'quick mode never changes the layer structure'); assert.equal(next.preset, 'st-triangle-shatter');
  const order = quickControls(tri).find((c) => c.id === 'order'); assert.equal(order.t, 's'); assert.equal(writeControl(tri, order, 2).layers[1].p.md, 2);
  assert.equal(readControl(tri, order), tri.layers[0].p.md, 'select controls can be read'); assert.equal(readControl(writeControl(tri, order, 3), quickControls(writeControl(tri, order, 3)).find((c) => c.id === 'order')), 3);
  PRESETS.filter((p) => p.studio).forEach((pr) => quickControls(presetConfig(pr)).forEach((c) => assert.notEqual(readControl(presetConfig(pr), c), undefined, `${pr.id}.${c.id} has a readable value`)));
  const col = quickControls(presetConfig(PRESET_MAP['st-duotone-ink'])).find((c) => c.id === 'shadow'); assert.equal(col.t, 'c'); assert.equal(writeControl(presetConfig(PRESET_MAP['st-duotone-ink']), col, '#112233').layers[1].p.c1, '#112233');
  const fld = quickControls(presetConfig(PRESET_MAP['st-melt-gradmap'])).find((c) => c.id === 'map'); assert.equal(fld.param, '@str'); assert.equal(writeControl(presetConfig(PRESET_MAP['st-melt-gradmap']), fld, 2).layers[2].str, 2, 'layer fields work');
  const keyed = doc.setKey(tri, 'l1', 'dist', 0, 0.1).cfg, kc = quickControls(keyed).find((c) => c.id === 'dist'); assert.equal(kc.animated, true); assert.equal(writeControl(keyed, kc, 1), keyed, 'animated controls are left to the timeline');
  const gone = doc.removeLayer(tri, 'l1'); assert.ok(!quickControls(gone).some((c) => c.id === 'dist'), 'controls of a deleted layer disappear');
  assert.equal(quickControls(mk([L('a', 'r_radial')])).length, 0, 'configs without a preset have no quick controls'); assert.equal(presetOf(mk([])), undefined);
  const swapped = doc.removeLayer(doc.addLayer(tri, 'r_radial'), 'l1'); assert.ok(quickControls(swapped).every((c) => c.layerId !== 'l1'));
});

// ------------------------------------------------------------------ undo labels
test('history: undo and redo name the step they act on, through coalescing and limits', () => {
  let t = 0; const h = createHistory(0, { now: () => t });
  assert.equal(h.undoLabel, ''); h.push(1, 'm', 'Mask: invert'); assert.equal(h.undoLabel, 'Mask: invert');
  t += 10; h.push(2, 'm', 'Mask: invert'); assert.equal(h.undoLabel, 'Mask: invert', 'coalesced step keeps one label');
  t += 5000; h.push(3, 'x', 'Group: rename'); assert.equal(h.undoLabel, 'Group: rename');
  h.undo(); assert.equal(h.undoLabel, 'Mask: invert'); assert.equal(h.redoLabel, 'Group: rename');
  h.redo(); assert.equal(h.undoLabel, 'Group: rename'); assert.equal(h.redoLabel, '');
  h.undo(); h.undo(); assert.equal(h.undoLabel, ''); assert.equal(h.canUndo, false); h.push(9); assert.equal(h.redoLabel, '');
  const lim = createHistory(0, { limit: 2 }); [1, 2, 3, 4].forEach((v) => lim.push(v, undefined, 'v' + v)); lim.undo(); assert.equal(lim.undoLabel, 'v3'); lim.undo(); assert.equal(lim.undoLabel, '');
  h.reset(0); assert.equal(h.undoLabel, ''); assert.equal(h.redoLabel, '');
});

// ------------------------------------------------------------------ markers and groups
const base3 = () => mk([L('a', 'd_kaleido'), L('b', 'r_polygon'), L('c', 'fx_duotone')]);
test('markers: add, rename, move (re-sorts), remove, snap', () => {
  let c = doc.addMarker(doc.addMarker(base3(), 0.7, 'Late'), 0.2, 'Early'); assert.deepEqual(c.studio.markers.map((m) => m.name), ['Early', 'Late']);
  c = doc.renameMarker(c, 0, 'Start'); assert.equal(c.studio.markers[0].name, 'Start');
  const mv = doc.moveMarker(c, 0, 0.9); assert.equal(mv.index, 1); assert.equal(mv.cfg.studio.markers[1].name, 'Start'); assert.ok(Math.abs(mv.cfg.studio.markers[1].t - 0.9) < 1e-9);
  assert.equal(doc.moveMarker(c, 9, 0.5).cfg, c);
  assert.equal(doc.snapTime(c, 0.21), 0.2, 'within tolerance snaps'); assert.equal(doc.snapTime(c, 0.4), 0.4, 'outside tolerance is untouched'); assert.equal(doc.snapTime(base3(), 0.3), 0.3);
  assert.equal(doc.snapTime(c, 0.205, 0.001), 0.205);
  assert.equal(doc.removeMarker(doc.removeMarker(c, 0), 0).studio, undefined);
});
test('groups: create, rename, fold, move layers, show/hide, remove, limits', () => {
  let r = doc.addGroup(base3(), '  Motion ', ['a', 'b', 'nope'], 'g1'); assert.equal(r.id, 'g1'); let c = r.cfg;
  assert.deepEqual(c.studio.groups, [{ id: 'g1', name: 'Motion' }]); assert.deepEqual(doc.groupMembers(c, 'g1'), ['a', 'b']); assert.equal(doc.groupOf(c, 'c'), undefined);
  assert.equal(doc.addGroup(c, 'x', [], 'g1').id, '', 'duplicate id refused');
  c = doc.renameGroup(c, 'g1', 'Opening'); assert.equal(c.studio.groups[0].name, 'Opening');
  c = doc.toggleGroupFold(c, 'g1'); assert.equal(c.studio.groups[0].fold, 1); c = doc.toggleGroupFold(c, 'g1'); assert.equal(c.studio.groups[0].fold, undefined);
  c = doc.setLayerGroup(c, 'c', 'g1'); assert.deepEqual(doc.groupMembers(c, 'g1'), ['a', 'b', 'c']); c = doc.setLayerGroup(c, 'c', undefined); assert.deepEqual(doc.groupMembers(c, 'g1'), ['a', 'b']);
  const off = doc.setGroupVisible(c, 'g1', false); assert.deepEqual(off.layers.map((l) => l.on), [false, false, true]); assert.deepEqual(doc.setGroupVisible(off, 'g1', true).layers.map((l) => l.on), [true, true, true]);
  assert.equal(doc.setGroupVisible(c, 'ghost', false), c);
  const hue = doc.setMeta(c, 'a', { hue: 120 }); assert.equal(hue.studio.meta.a.grp, 'g1'); assert.equal(hue.studio.meta.a.hue, 120);
  const gone = doc.removeGroup(hue, 'g1'); assert.equal(gone.studio.groups.length, 0); assert.equal(gone.studio.meta.a.grp, undefined); assert.equal(gone.studio.meta.a.hue, 120, 'ungrouping keeps the colour tag'); assert.equal(gone.studio.meta.b, undefined);
  assert.equal(doc.removeGroup(base3(), 'g1').studio, undefined);
  let many = base3(); for (let i = 0; i < 14; i++) many = doc.addGroup(many, 'G' + i).cfg; assert.equal(many.studio.groups.length, 12, 'twelve groups at most');
  const dup = doc.duplicateLayer(c, 'a'); assert.equal(doc.groupOf(dup, dup.layers[1].id), 'g1', 'a duplicate stays in its group');
  const stale = normalizeTx({ ...c, studio: { ...c.studio, meta: { a: { grp: 'ghost' } } } }); assert.equal(stale.studio?.meta.a?.grp, undefined, 'unknown group references are dropped on load');
});
test('setValue edits select parameters too (the inspector relies on it)', () => {
  const c = mk([L('h', 'r_hex', { md: 1 })]); assert.equal(doc.setValue(c, 'h', 'md', 2).layers[0].p.md, 2);
  assert.equal(doc.setValue(c, 'h', 'md', 99).layers[0].p.md, 1, 'values that are not an option fall back to the default');
  assert.equal(doc.setValue(c, 'h', 'nope', 1), c, 'unknown keys are still ignored');
  const keyed = doc.setKey(c, 'h', 'sp', 0, 0.3).cfg; assert.equal(doc.trackOf(doc.setValue(keyed, 'h', 'md', 0), 'h', 'sp').keys.length, 1);
});
test('order and graph positions', () => {
  const c = base3(); assert.equal(doc.setOrder(c, ['a', 'b', 'c']), c, 'unchanged order returns the same object'); assert.equal(doc.setOrder(c, []), c);
  const r = doc.setOrder(c, ['c', 'a']); assert.deepEqual(r.layers.map((l) => l.id), ['c', 'a', 'b']); assert.deepEqual(doc.setOrder(c, ['b', 'b', 'zzz']).layers.map((l) => l.id), ['b', 'a', 'c']);
  let p = doc.setNodePos(c, 'a', 300.4, -50); assert.deepEqual([p.studio.meta.a.gx, p.studio.meta.a.gy], [300, -50]);
  p = doc.setNodePos(p, 'a', 99999, -99999); assert.deepEqual([p.studio.meta.a.gx, p.studio.meta.a.gy], [4000, -2000], 'positions are clamped');
  assert.equal(doc.setNodePos(c, 'ghost', 1, 1), c); assert.equal(doc.clearNodePositions(p).studio, undefined); assert.equal(doc.clearNodePositions(c), c);
  const kept = doc.clearNodePositions(doc.setMeta(doc.setNodePos(c, 'a', 5, 5), 'a', { lock: 1 })); assert.deepEqual(kept.studio.meta.a, { lock: 1 });
  assert.equal(normalizeTx({ ...p, studio: { ...p.studio, meta: { a: { gx: 'x', gy: NaN } } } }).studio, undefined, 'non-numeric positions are ignored');
});

// ------------------------------------------------------------------ graph
const mixed = () => mk([L('w1', 'd_kaleido'), L('m1', 'r_polygon'), L('c1', 'fx_duotone'), L('w2', 'd_melt'), L('m2', 'r_hex'), L('c2', 'fx_posterize'), L('m3', 'r_rings')]);
test('graph: the view of any config compiles back to exactly that config', () => {
  [mixed(), base3(), mk([]), mk([L('x', 'r_polygon')]), presetConfig(PRESET_MAP['st-voronoi-shards']), presetConfig(PRESET_MAP['st-ring-bloom'])].forEach((cfg) => {
    const g = graphOf(cfg), r = compileGraph(g, cfg); assert.ok(r.ok, JSON.stringify(r.errors)); assert.deepEqual(r.order, cfg.layers.map((l) => l.id));
    const ap = applyGraph(cfg, g); assert.ok(ap.ok); assert.equal(ap.cfg, cfg, 'switching to Graph mode and back does not change the config object');
  });
  const g = graphOf(mixed()); assert.equal(g.nodes.filter((n) => n.kind !== 'term').length, 7); assert.equal(g.nodes.filter((n) => n.kind === 'term').length, 4);
  assert.deepEqual(chainOf(mixed(), 'mask'), ['m1', 'm2', 'm3']); assert.equal(kindOfModule('d_melt'), 'warp'); assert.equal(kindOfModule('c_split'), 'warp'); assert.equal(kindOfModule('b_zoom'), 'warp'); assert.equal(kindOfModule('fx_edge'), 'colour'); assert.equal(kindOfModule('nope'), undefined);
});
test('graph: node positions come from studio.meta, else from the automatic layout', () => {
  const c = doc.setNodePos(mixed(), 'm2', 500, 222), n = graphOf(c).nodes.find((x) => x.id === 'm2'); assert.deepEqual([n.x, n.y], [500, 222]);
  const auto = graphOf(mixed()).nodes, y = (id) => auto.find((x) => x.id === id).y; assert.ok(y('w1') < y('m1') && y('m1') < y('c1'), 'warps above masks above colour');
  assert.ok(auto.find((x) => x.id === 'm2').x > auto.find((x) => x.id === 'm1').x, 'chain order runs left to right');
});
test('graph: wiring reorders a chain, keeps layers of other kinds where they are', () => {
  const cfg = mixed(), g = graphOf(cfg);
  const a = connect(g, cfg, 'm3', 'm1'); assert.ok(a.ok); const r = applyGraph(cfg, a.graph); assert.ok(r.ok);
  assert.deepEqual(chainOf(r.cfg, 'mask'), ['m2', 'm3', 'm1'], 'm1 now follows m3'); assert.deepEqual(r.cfg.layers.filter((l) => kindOfModule(l.m) !== 'mask').map((l) => l.id), ['w1', 'c1', 'w2', 'c2']);
  assert.deepEqual(r.cfg.layers.map((l) => kindOfModule(l.m)), cfg.layers.map((l) => kindOfModule(l.m)), 'each kind keeps its array slots');
  const first = connect(g, cfg, 'm0', 'm3'); assert.ok(first.ok); assert.deepEqual(chainOf(applyGraph(cfg, first.graph).cfg, 'mask'), ['m3', 'm1', 'm2'], 'from the start node means first');
  const last = connect(g, cfg, 'm1', 'mix'); assert.ok(last.ok); assert.deepEqual(chainOf(applyGraph(cfg, last.graph).cfg, 'mask'), ['m2', 'm3', 'm1'], 'to the end node means last');
  const col = connect(g, cfg, 'mix', 'c2'); assert.ok(col.ok); assert.deepEqual(chainOf(applyGraph(cfg, col.graph).cfg, 'colour'), ['c2', 'c1']);
  const same = connect(g, cfg, 'm1', 'm2'); assert.ok(same.ok); assert.equal(applyGraph(cfg, same.graph).cfg, cfg, 'wiring what is already wired changes nothing');
  const bad = connect(g, cfg, 'm1', 'w2'); assert.ok(!bad.ok); assert.match(bad.errors[0], /masks combine with masks/);
  assert.ok(!connect(g, cfg, 'm1', 'out').ok); assert.ok(!connect(g, cfg, 'out', 'm1').ok); assert.ok(!connect(g, cfg, 'm1', 'm1').ok); assert.ok(!connect(g, cfg, 'ghost', 'm1').ok);
  assert.ok(!connect(g, cfg, 'm0', 'mix').ok, 'cannot skip existing layers');
  const lone = mk([L('w', 'd_kaleido')]), gl = graphOf(lone); assert.ok(connect(gl, lone, 'pics', 'mix').ok === false);
  const empty = mk([L('c', 'fx_duotone')]); assert.ok(connect(graphOf(empty), empty, 'm0', 'mix').ok, 'an empty chain can be wired straight through');
});
test('graph: invalid graphs are rejected with plain-language reasons', () => {
  const cfg = base3(), good = graphOf(cfg), errs = (g) => { const r = compileGraph(g, cfg); assert.ok(!r.ok); return r.errors.join(' | '); };
  const edit = (f) => { const g = JSON.parse(JSON.stringify(good)); f(g); return g; };
  { const c3 = mixed(), g3 = graphOf(c3); g3.edges = g3.edges.filter((e) => !(e.from === 'm3' && e.to === 'mix')); g3.edges.push({ from: 'm3', to: 'm1' }); const r3 = compileGraph(g3, c3); assert.ok(!r3.ok); assert.match(r3.errors.join(' | '), /cycle/); }
  assert.match(errs(edit((g) => { g.edges.push({ from: 'pics', to: 'a' }); g.edges.push({ from: 'a', to: 'b' }); })), /more than one node|cannot sit/);
  assert.match(errs(edit((g) => { g.edges = g.edges.filter((e) => e.to !== 'b' && e.from !== 'a'); g.edges.push({ from: 'a', to: 'b' }); })), /cannot sit in the warp chain/);
  assert.match(errs(edit((g) => { g.edges = g.edges.filter((e) => e.from !== 'a'); })), /stops at/);
  assert.match(errs(edit((g) => { g.edges = g.edges.filter((e) => e.from !== 'pics' && e.to !== 'a'); g.edges.push({ from: 'pics', to: 'mix' }); })), /not connected/);
  assert.match(errs(edit((g) => { g.edges = g.edges.filter((e) => !(e.from === 'm0')); g.edges.push({ from: 'm0', to: 'out' }); })), /cannot feed Output/);
  assert.match(errs(edit((g) => { g.edges.push({ from: 'a', to: 'ghost' }); })), /does not exist/);
  assert.match(errs(edit((g) => { g.nodes = g.nodes.filter((n) => n.id !== 'c'); })), /missing from the graph/);
  assert.match(errs(edit((g) => { g.nodes.push({ id: 'zz', kind: 'mask', label: 'Stray', x: 0, y: 0 }); })), /Stray is not connected|not a layer/);
  assert.equal(applyGraph(cfg, edit((g) => { g.edges = []; })).ok, false);
});

// ------------------------------------------------------------------ calibration
test('calibration: fit, predict, budget notes and adaptive scale', () => {
  let s = []; [[10, 2], [20, 4.2], [30, 5.9], [40, 8.1], [0, 5], [-1, 3], [10, NaN], [10, 5000]].forEach(([score, ms]) => { s = addSample(s, { score, ms }); }); assert.equal(s.length, 4, 'unusable samples are ignored');
  const fit = fitCost(s); assert.ok(Math.abs(fit.msPerPoint - 0.2) < 0.02); assert.equal(fit.n, 4); assert.equal(fitCost(s.slice(0, 2)), undefined, 'needs three samples');
  assert.equal(predictMs(50, fit), Math.round(50 * fit.msPerPoint * 100) / 100); assert.equal(predictMs(50), undefined); assert.equal(predictMs(0, fit), undefined);
  const capped = Array.from({ length: 60 }, (_, i) => ({ score: 10, ms: 1 + i * 0.01 })).reduce((l, x) => addSample(l, x), []); assert.equal(capped.length, 40); assert.ok(Math.abs(capped[39].ms - 1.59) < 1e-9, 'the newest samples are kept');
  assert.match(budgetNote({ level: 'heavy', mobile: true }), /phones/); assert.match(budgetNote({ level: 'light', mobile: false, ms: 20 }), /16 ms/);
  assert.equal(budgetNote({ level: 'light', mobile: false, ms: 3 }), undefined); assert.equal(budgetNote({ level: 'light', mobile: true, ms: 2 }), undefined); assert.match(budgetNote({ level: 'medium', mobile: true }), /Medium/);
  assert.equal(nextScale(1, 60), 1); assert.equal(nextScale(1, 20), 0.8); assert.equal(nextScale(0.52, 10), 0.5); assert.equal(nextScale(0.5, 10), 0.5, 'floor'); assert.equal(nextScale(1, 0), 1, 'no frame rate yet means no change');
});
