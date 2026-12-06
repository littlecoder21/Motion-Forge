// Pro effect pack: schema, GLSL contract, preset and kit checks. Pure Node, no GPU needed:  node --test tests/studio-pro.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { existsSync } from 'node:fs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = (p) => import(pathToFileURL(path.join(root, p)).href);
const optional = async (p) => (existsSync(path.join(root, p)) ? load(p) : {});

const base = await load('src/lib/transitions/modules.js');
const kitMod = await load('src/lib/transitions/kit.js');
const s3a = await load('src/lib/studio/modules-studio-3.js');
const s4 = await load('src/lib/studio/modules-studio-4.js');
const s3 = { STUDIO3_MODULE_LIST: [...s3a.STUDIO3_MODULE_LIST, ...s4.STUDIO4_MODULE_LIST], STUDIO3_MODULES: { ...s3a.STUDIO3_MODULES, ...s4.STUDIO4_MODULES } };
const hp = await load('src/lib/studio/helpers-pro.js');
const pp3 = await load('src/lib/studio/presets-studio-3.js');
const pp4 = await load('src/lib/studio/presets-studio-4.js');
const pp = { PRO_CATEGORY: pp3.PRO_CATEGORY, PRO_PRESETS: [...pp3.PRO_PRESETS, ...pp4.PRO_PRESETS_2] };
const s1 = await optional('src/lib/studio/modules-studio.js');
const s2 = await optional('src/lib/studio/modules-studio-2.js');

const PRO = s3.STUDIO3_MODULE_LIST;
const OTHER = { ...base.MODULES, ...(s1.STUDIO_MODULES || {}), ...(s2.STUDIO2_MODULES || {}) };
const MODS = { ...OTHER, ...s3.STUDIO3_MODULES };
const HELP = { ...base.HELPERS, ...hp.HELPERS_PRO };
const kit = kitMod.default(MODS, HELP);

const KINDS = ['distort', 'chroma', 'chan', 'blur', 'reveal', 'color'];
const RESERVED = new Set('input output sample half fixed long short double unsigned union template this packed goto switch default inline noinline volatile public static extern external interface flat superp sizeof cast namespace using asm class enum typedef struct in out inout uniform varying attribute const if else for while do break continue return discard true false float int bool void vec2 vec3 vec4 mat2 mat3 mat4 precision highp mediump lowp invariant layout smooth centroid patch buffer shared coherent restrict readonly writeonly resource subroutine active filter common partition step mix min max abs sin cos pow exp log sqrt floor fract mod clamp length dot cross normalize smoothstep sign atan radians distance reflect refract texture2D'.split(' '));
const GL_TYPE = { f: 'float', b: 'float', s: 'float', pt: 'vec2', c: 'vec3', gr: 'mat4', cv: 'mat4' };
const HEAD = { distort: ['vec2 uv', 'float p', 'float a'], chroma: ['vec2 uv', 'float p', 'float a'], chan: ['vec2 uv', 'float p', 'float a'], blur: ['vec2 uv', 'float p', 'float a'], reveal: ['vec2 uv', 'float p'], color: ['vec3 col', 'vec2 uv', 'float p', 'float a', 'float m'] };
const RET = { distort: 'vec2', chroma: 'vec2', chan: 'void', blur: 'vec3', reveal: 'float', color: 'vec3' };

test('Pro module ids are unique and do not collide with any existing effect', () => {
  const ids = PRO.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
  ids.forEach((id) => assert.ok(!(id in OTHER), `${id} already exists`));
  assert.ok(ids.length >= 39);
});

for (const m of PRO) {
  test(`schema: ${m.id}`, () => {
    assert.ok(KINDS.includes(m.kind), 'kind');
    assert.ok(['light', 'medium', 'heavy'].includes(m.perf), 'perf');
    assert.ok(m.name && m.desc && m.cat, 'name, desc and category');
    const helpers = Object.keys(HELP);
    m.deps.forEach((d) => assert.ok(helpers.includes(d), `unknown helper ${d}`));
    if (m.deps.includes('noise2')) assert.ok(m.deps.includes('noise'), 'noise2 needs noise');
    if (m.deps.includes('fields2')) assert.ok(m.deps.includes('noise2'), 'fields2 needs noise2');
    const keys = new Set();
    m.p.forEach((P) => {
      assert.ok(!keys.has(P.k), `duplicate param ${P.k}`); keys.add(P.k);
      assert.ok(!RESERVED.has(P.k), `param name ${P.k} is reserved or shadows a GLSL builtin`);
      assert.ok(P.label, `${P.k} label`);
      if (P.t === 'f') { assert.ok(P.min < P.max, `${P.k} range`); assert.ok(P.def >= P.min && P.def <= P.max, `${P.k} default ${P.def} outside ${P.min}..${P.max}`); assert.ok(P.step > 0); }
      if (P.t === 's') { assert.ok(P.opts.length >= 2); assert.ok(P.opts.some((o) => o[0] === P.def), `${P.k} default not in options`); }
      if (P.t === 'b') assert.ok(P.def === 0 || P.def === 1);
      if (P.t === 'pt') { assert.ok(Array.isArray(P.def) && P.def.length === 2); P.def.forEach((v) => assert.ok(v >= P.min && v <= P.max)); }
      if (P.t === 'c') assert.match(P.def, /^#[0-9a-f]{6}$/i);
      if (P.t === 'gr') { assert.ok(P.def.length >= 2 && P.def.length <= 4); P.def.forEach((q, i) => { assert.match(q[1], /^#[0-9a-f]{6}$/i); assert.ok(q[0] >= 0 && q[0] <= 1); if (i) assert.ok(q[0] >= P.def[i - 1][0]); }); }
      if (P.t === 'cv') { assert.ok(P.def.length >= 2 && P.def.length <= 4); P.def.forEach((q, i) => { assert.ok(q[0] >= 0 && q[0] <= 1 && q[1] >= 0 && q[1] <= 1); if (i) assert.ok(q[0] >= P.def[i - 1][0]); }); }
    });
    m.p.forEach((P) => { if (P.when) { assert.ok(keys.has(P.when[0]), `${P.k}: when refers to unknown ${P.when[0]}`); assert.notEqual(P.when[0], P.k); assert.ok(['in', '<', '>', '='].includes(P.when[1])); } });
  });

  test(`GLSL contract: ${m.id}`, () => {
    const re = new RegExp('\\b(float|vec2|vec3|void)\\s+' + m.id + '\\s*\\(([^)]*)\\)');
    const hit = re.exec(m.glsl); assert.ok(hit, 'entry function with the module id is missing');
    assert.equal(hit[1], RET[m.kind], 'return type for kind ' + m.kind);
    const args = hit[2].split(',').map((x) => x.trim().replace(/\s+/g, ' '));
    const want = [...HEAD[m.kind], ...m.p.map((P) => `${GL_TYPE[P.t]} ${P.k}`), ...(m.kind === 'chan' ? ['inout vec2 cR', 'inout vec2 cG', 'inout vec2 cB'] : [])];
    assert.deepEqual(args, want);
    assert.ok(!/(^|[^%])%(?!%)/.test(m.glsl.replace(/\/\*[\s\S]*?\*\//g, '')), 'the % operator does not exist in GLSL ES 1.00');
    assert.ok(!/\bfor\s*\(\s*float\b/.test(m.glsl), 'loop counters must be int in GLSL ES 1.00');
    assert.ok(!/#version|texture\(|\bin\s+vec|\bout\s+vec/.test(m.glsl), 'GLSL ES 1.00 only');
    if (m.deps.includes('noise2') === false) assert.ok(!/\b(gn|sn|fbx2?|curlx|nzk)\s*\(/.test(m.glsl), 'uses noise2 functions without declaring the dependency');
    if (!m.deps.includes('fields2')) assert.ok(!/\bmfld\s*\(/.test(m.glsl), 'uses mfld without declaring fields2');
    if (!m.deps.includes('cells')) assert.ok(!/\b(cdel|clp)\s*\(/.test(m.glsl), 'uses cells helpers without declaring them');
    if (!m.deps.includes('ramp')) assert.ok(!/\b(rampAt|crvAt)\s*\(/.test(m.glsl), 'uses ramp helpers without declaring them');
    if (m.p.some((P) => P.t === 'gr' || P.t === 'cv')) assert.ok(m.deps.includes('ramp'), 'gradient / curve parameters need the ramp helper');
    if (!m.deps.includes('noise')) assert.ok(!/\b(vn|fbm2?|vor)\s*\(/.test(m.glsl), 'uses noise helpers without declaring them');
  });
}

test('helper blocks define what the modules call, and need no external names', () => {
  ['gh', 'gn', 'sn', 'nzk', 'fbx', 'fbx2', 'curlx'].forEach((f) => assert.match(hp.HELPERS_PRO.noise2, new RegExp(`\\b${f}\\s*\\(`)));
  assert.match(hp.HELPERS_PRO.fields2, /vec2 mfld\(/);
  assert.match(hp.HELPERS_PRO.ramp, /vec3 rampAt\(mat4/); assert.match(hp.HELPERS_PRO.ramp, /float crvAt\(mat4/);
  assert.ok(!/%|#version/.test(hp.HELPERS_PRO.noise2 + hp.HELPERS_PRO.fields2));
});

test('blend operations: old ones keep their order, new ones are accepted and survive normalisation', () => {
  assert.deepEqual(kit.BLENDS.slice(0, 7), ['mix', 'max', 'min', 'mul', 'add', 'sub', 'screen']);
  ['diff', 'xor', 'smooth'].forEach((b) => {
    const cfg = kit.normalize({ on: true, layers: [{ m: 'r_fade' }, { m: 'r_linear', bl: b }] });
    assert.equal(cfg.layers[1].bl, b);
    assert.match(kit.buildShader(kit.prepare(cfg), kit.QUALITY.balanced), /void main/);
  });
  assert.equal(kit.normalize({ on: true, layers: [{ m: 'r_fade' }, { m: 'r_linear', bl: 'nope' }] }).layers[1].bl, 'mix');
});

test('shader assembly: helpers are emitted once, in dependency order, only when used', () => {
  const q = kit.QUALITY.balanced;
  const used = kit.buildShader(kit.prepare(kit.normalize({ on: true, layers: [{ m: 'd_liquid' }, { m: 'r_pnoise' }, { m: 'b_vel' }] })), q);
  const at = (s) => used.indexOf(s);
  assert.ok(at('float vn(') > 0 && at('float gn(') > at('float vn(') && at('vec2 mfld(') > at('vec2 curlx('));
  assert.equal(used.split('float gn(').length - 1, 1);
  const plain = kit.buildShader(kit.prepare(kit.normalize({ on: true, layers: [{ m: 'd_wave' }, { m: 'r_linear' }, { m: 'c_split' }] })), q);
  assert.ok(!/float gn\(|vec2 mfld\(|gCR/.test(plain), 'effects that do not use the Pro helpers must not pay for them');
});

test('channel-offset kind: only adds the per-channel path when used, and keeps the classic split working beside it', () => {
  const q = kit.QUALITY.balanced;
  const both = kit.buildShader(kit.prepare(kit.normalize({ on: true, layers: [{ m: 'r_linear' }, { m: 'c_split' }, { m: 'ch_rgb' }] })), q);
  assert.match(both, /vec2 gCR,gCG,gCB;/); assert.match(both, /ch_rgb\(uv,.*xR,xG,xB\)/); assert.match(both, /u\+ch\+gCR/);
  const classic = kit.buildShader(kit.prepare(kit.normalize({ on: true, layers: [{ m: 'r_linear' }, { m: 'c_split' }] })), q);
  assert.ok(!/gCR|xR/.test(classic));
});

test('Pro presets: shape, references and controls', () => {
  const list = pp.PRO_PRESETS; assert.ok(list.length >= 32);
  const ids = list.map((p) => p.id); assert.equal(new Set(ids).size, ids.length);
  const required = ['Liquid Dreams', 'Cinematic Momentum', 'Digital Collapse', 'Organic Bloom', 'Neon Energy', 'Ink Universe', 'Glass Distortion', 'Quantum Reveal', 'Particle Genesis', 'Chromatic Rush', 'Fluid Horizon', 'Geometric Motion'];
  required.forEach((n) => assert.ok(list.some((p) => p.name === n), `missing preset ${n}`));
  for (const p of list) {
    assert.equal(p.cat, pp.PRO_CATEGORY.id); assert.ok(p.studio === true && p.desc && p.tags.length);
    assert.ok(p.layers.length >= 1 && p.layers.length <= kit.MAXL, `${p.id} layer count`);
    assert.ok(p.dur >= 200 && p.dur <= 4000);
    p.layers.forEach((l) => { assert.ok(MODS[l.m], `${p.id}: unknown module ${l.m}`); Object.keys(l.p || {}).forEach((k) => assert.ok(MODS[l.m].p.some((P) => P.k === k), `${p.id}: ${l.m} has no param ${k}`)); });
    assert.ok(p.layers.some((l) => MODS[l.m].kind === 'reveal'), `${p.id}: needs a mask so the incoming picture arrives`);
    const cfg = kit.normalize({ on: true, layers: p.layers.map((l, i) => ({ id: 'l' + i, ...l })) });
    assert.equal(cfg.layers.length, p.layers.length, `${p.id}: a layer was dropped by normalisation`);
    const ctlIds = new Set();
    p.ctl.forEach((c) => {
      assert.ok(!ctlIds.has(c.id)); ctlIds.add(c.id);
      const L = p.layers[c.layer]; assert.ok(L, `${p.id}.${c.id}: layer ${c.layer}`);
      assert.ok(MODS[L.m].p.some((P) => P.k === c.param), `${p.id}.${c.id}: ${L.m} has no param ${c.param}`);
      (c.also || []).forEach(([li, k]) => { assert.ok(p.layers[li] && MODS[p.layers[li].m].p.some((P) => P.k === k), `${p.id}.${c.id}: bad also ${li}/${k}`); });
    });
  }
});

test('configs are stable: normalising twice changes nothing, and out-of-range values are clamped', () => {
  const raw = { on: true, layers: [{ m: 'd_liquid', p: { amp: 99, st: -4, visc: 'x' } }, { m: 'r_pnoise', p: { oct: 50, nt: 7 } }] };
  const a = kit.normalize(raw), b = kit.normalize(a);
  assert.deepEqual(a, b);
  assert.equal(a.layers[0].p.amp, 0.5); assert.equal(a.layers[0].p.st, 1); assert.equal(a.layers[0].p.visc, 0.45); assert.equal(a.layers[1].p.oct, 6); assert.equal(a.layers[1].p.nt, 1);
});
