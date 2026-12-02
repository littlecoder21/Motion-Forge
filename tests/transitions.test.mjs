// Run with: node --test tests/transitions.test.mjs   (pure logic only; the WebGL path is covered by the browser lab described in docs/TRANSITION_ENGINE.md)
import test from 'node:test';
import assert from 'node:assert/strict';
import mfTxFactory from '../src/lib/transitions/kit.js';
import { MODULES, MODULE_LIST, HELPERS } from '../src/lib/transitions/modules.js';
import { CATEGORIES, PRESETS, PRESET_MAP, presetConfig } from '../src/lib/transitions/presets.js';

const kit = mfTxFactory(MODULES, HELPERS);
const LEAD = { distort: 3, chroma: 3, blur: 3, reveal: 2, color: 5 };
const RET = { distort: 'vec2', chroma: 'vec2', blur: 'vec3', reveal: 'float', color: 'vec3' };
const balanced = (s, a, b) => s.split(a).length === s.split(b).length;

test('normalize: rejects non-objects, fills defaults, clamps, drops unknown modules, caps layers', () => {
  assert.equal(kit.normalize(null), null);
  assert.equal(kit.normalize([]), null);
  const c = kit.normalize({ on: true, duration: 99999, seed: -5, layers: [{ m: 'nope' }, { m: 'd_wave', p: { amp: 9, freq: 'x' } }] });
  assert.equal(c.duration, 4000); assert.equal(c.seed, 0); assert.equal(c.layers.length, 1);
  assert.equal(c.layers[0].p.amp, MODULES.d_wave.p.find((p) => p.k === 'amp').max);
  assert.equal(c.layers[0].p.freq, MODULES.d_wave.p.find((p) => p.k === 'freq').def);
  assert.equal(kit.normalize({ on: true, layers: Array.from({ length: 20 }, () => ({ m: 'r_fade' })) }).layers.length, kit.MAXL);
  assert.equal(kit.normalize({}).on, false);
});
test('normalize is idempotent and JSON-safe for every preset', () => {
  for (const p of PRESETS) {
    const a = kit.normalize(presetConfig(p)), b = kit.normalize(JSON.parse(JSON.stringify(a)));
    assert.deepEqual(b, a, p.id);
  }
});
test('parameter types are validated: select, colour, point', () => {
  const l = kit.normalize({ on: true, layers: [{ m: 'd_field', p: { ft: 99, c: [9, -9] } }, { m: 'fx_flash', p: { c: 'red' } }] }).layers;
  assert.equal(l[0].p.ft, MODULES.d_field.p.find((p) => p.k === 'ft').def);
  assert.deepEqual(l[0].p.c, [1.5, -0.5]);
  assert.equal(l[1].p.c, '#ffffff');
});
test('curves hit 0 and 1 and the global set is monotone', () => {
  for (const id of kit.CURVE_IDS) {
    const f = kit.makeCurve(kit.normEase({ t: id, b: [0.4, 0, 0.2, 1] }, false, 'linear'));
    assert.equal(f(0), 0, id); assert.equal(f(1), 1, id);
  }
  for (const id of kit.MONO) {
    const f = kit.makeCurve(kit.normEase({ t: id }, true, 'linear'));
    let prev = 0; const bounce = id.startsWith('bounce');
    for (let i = 1; i <= 200; i++) { const v = f(i / 200); assert.ok(v >= -1e-9 && v <= 1 + 1e-9, `${id} out of range`); if (!bounce) assert.ok(v >= prev - 1e-9, `${id} not monotone`); prev = v; }
  }
  assert.ok(!kit.normalize({ ease: { t: 'elasticOut' } }).ease.t.startsWith('elastic'), 'overshooting global easing is refused');
});
test('direction: Previous mirrors Next unless set to same', () => {
  const c = kit.normalize({ dir: { m: 'auto' } }), n = kit.dirOf(c, 0, 1), p = kit.dirOf(c, 0, -1);
  assert.deepEqual(p.dir.map((v) => Math.round(v) + 0), n.dir.map((v) => -Math.round(v) + 0)); assert.equal(n.ds, 1); assert.equal(p.ds, -1);
  const s = kit.normalize({ dir: { m: 'left', nav: 'same' } });
  assert.deepEqual(kit.dirOf(s, 0, -1), kit.dirOf(s, 0, 1));
  const v = kit.dirOf(kit.normalize({ dir: { m: 'auto' } }), 90, 1);
  assert.ok(Math.abs(v.dir[0]) < 1e-9 && v.dir[1] > 0.99, 'vertical layout travels up for Next');
});

test('module registry: every GLSL function matches its schema and declared helpers exist', () => {
  assert.ok(MODULE_LIST.length >= 35);
  for (const m of MODULE_LIST) {
    const re = new RegExp(`${RET[m.kind]}\\s+${m.id}\\(([^)]*)\\)`);
    const g = re.exec(m.glsl); assert.ok(g, `${m.id}: function signature`);
    const n = g[1].split(',').map((s) => s.trim()).filter(Boolean).length;
    assert.equal(n, LEAD[m.kind] + m.p.length, `${m.id}: ${n} GLSL args vs ${LEAD[m.kind]} + ${m.p.length} params`);
    assert.ok(balanced(m.glsl, '{', '}') && balanced(m.glsl, '(', ')'), `${m.id}: balanced`);
    m.deps.forEach((d) => assert.ok(HELPERS[d], `${m.id}: helper ${d}`));
    m.p.forEach((P) => { assert.ok(['f', 'b', 's', 'pt', 'c'].includes(P.t), `${m.id}.${P.k}`); if (P.t === 'f') assert.ok(P.min <= P.def && P.def <= P.max, `${m.id}.${P.k} default in range`); });
  }
});
test('presets: unique, categorised, valid layers and control bindings', () => {
  const ids = new Set(), names = new Set(), cats = new Set(CATEGORIES.map((c) => c.id));
  assert.ok(PRESETS.length >= 40);
  for (const p of PRESETS) {
    assert.ok(!ids.has(p.id) && !names.has(p.name), `duplicate ${p.id}`); ids.add(p.id); names.add(p.name);
    assert.ok(cats.has(p.cat), `${p.id}: category`); assert.ok(p.layers.length >= 1 && p.layers.length <= kit.MAXL);
    p.layers.forEach((l, i) => {
      const mod = MODULES[l.m]; assert.ok(mod, `${p.id}[${i}] module ${l.m}`);
      Object.keys(l.p).forEach((k) => assert.ok(mod.p.some((P) => P.k === k), `${p.id}[${i}] unknown param ${k}`));
    });
    const cfg = kit.normalize(presetConfig(p));
    p.layers.forEach((l, i) => Object.entries(l.p).forEach(([k, v]) => assert.deepEqual(cfg.layers[i].p[k], v, `${p.id}[${i}].${k} was altered by normalisation (out of range?)`)));
    assert.ok(p.ctl.length >= 3, `${p.id}: needs its own controls`);
    p.ctl.forEach((c) => {
      const mod = MODULES[p.layers[c.layer]?.m]; assert.ok(mod, `${p.id}.${c.id}: layer`); assert.ok(mod.p.some((P) => P.k === c.param), `${p.id}.${c.id}: param`);
      (c.also || []).forEach(([li, pk]) => assert.ok(MODULES[p.layers[li]?.m]?.p.some((P) => P.k === pk), `${p.id}.${c.id}: also`));
    });
  }
  CATEGORIES.forEach((c) => assert.ok(PRESETS.some((p) => p.cat === c.id), `category ${c.id} has presets`));
});
test('shader generation: every preset yields a complete, consistent program', () => {
  for (const p of PRESETS) {
    const cfg = kit.normalize(presetConfig(p)), pr = kit.prepare(cfg), fs = kit.buildShader(pr, { oct: 3, taps: 9 });
    assert.ok(fs.includes('void main()'), p.id); assert.ok(!/undefined|NaN/.test(fs), `${p.id}: bad literal`);
    assert.ok(balanced(fs, '{', '}') && balanced(fs, '(', ')'), `${p.id}: balanced`);
    const decl = [...fs.matchAll(/uniform\s+(?:float|vec2|vec3|vec4|sampler2D)\s+([^;]+);/g)].flatMap((m) => m[1].split(',').map((s) => s.trim()));
    assert.equal(new Set(decl).size, decl.length, `${p.id}: duplicate uniform`);
    cfg.layers.filter((l) => l.on).forEach((l, i) => { assert.ok(decl.includes(`uL${i}p`) && decl.includes(`uL${i}m`), `${p.id}: layer ${i} uniforms`); assert.ok(fs.includes(`${l.m}(`), `${p.id}: ${l.m} call`); });
    [...fs.matchAll(/\buL\d+_\w+\b/g)].forEach((m) => assert.ok(decl.includes(m[0]), `${p.id}: ${m[0]} used but not declared`));
  }
});
test('structural signature ignores uniform-only changes (no recompiles) but tracks structural ones', () => {
  const base = presetConfig(PRESET_MAP['liquid-flow']);
  const sig = (c) => kit.prepare(kit.normalize(c)).sig;
  const tweaked = JSON.parse(JSON.stringify(base)); tweaked.layers[0].p.amp = 0.2; tweaked.duration = 2000; tweaked.seed = 9;
  assert.equal(sig(tweaked), sig(base));
  const structural = JSON.parse(JSON.stringify(base)); structural.layers.pop();
  assert.notEqual(sig(structural), sig(base));
  const sel = presetConfig(PRESET_MAP['turbulent-reveal']), sel2 = JSON.parse(JSON.stringify(sel)); sel2.layers[0].p.ft = 6;
  assert.notEqual(sig(sel2), sig(sel), 'a compile-time select (field type) changes the program');
});
