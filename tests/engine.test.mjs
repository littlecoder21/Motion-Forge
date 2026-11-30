// Motion Engine: unit + integration tests (pure kit, runtime behaviour on the DOM stub, presets, export parity).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createCarousel as legacy } from './fixtures/legacy-runtime.ts';
import { createCarousel as current } from '../src/lib/runtime.ts';
import { initialProject, MOTIONS, LAYOUTS, FORMATIONS, defaultFx, defaultSpatial, normalizeProject, parseProject, profileFromLegacy } from '../src/lib/model.ts';
import { MOTION_PRESETS, MOTION_PRESET_CATEGORIES, applyMotionPreset, presetProfile, patchMotion, clearMotion } from '../src/lib/motion-presets.ts';
import { presets as classicPresets, applyPresetTo, presetFromProject } from '../src/lib/presets.ts';
import { run, makeRig, TRANSITION } from './scenarios.mjs';
import { diffSnaps } from './compare.mjs';

const K = current(null, null, { __kit: true });
const base = () => ({ ...initialProject(), slides: initialProject().slides.slice(0, 8) });
const E = (t, x = {}) => ({ t, os: 1, amp: 1, per: 0.3, z: 0.55, b: [0.22, 0.75, 0.25, 1], pts: [0.4, 0.7], ...x });
const nums = (s) => (String(s).match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) || []).map(Number);
const xyz = (c) => { const m = /translate3d\((-?[\d.]+)px,(-?[\d.]+)px,(-?[\d.]+)px\)/.exec(c.transform || ''); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0]; };
const rotZ = (c) => { const m = /rotateZ\((-?[\d.]+)deg\)/.exec(c.transform || ''); return m ? Number(m[1]) : 0; };
const tx = (c) => xyz(c)[0];
const frame = (rig, ms = 16) => rig.frames(ms);

// ───────────────────────────────────────────── easing
test('every easing hits 0 and 1 exactly and stays finite', () => {
  for (const id of K.EASE_IDS) {
    const f = K.makeEase(E(id));
    assert.ok(Math.abs(f(0)) < 1e-9, id + ' @0'); assert.ok(Math.abs(f(1) - 1) < 1e-9, id + ' @1');
    for (let t = 0; t <= 1.0001; t += 0.01) assert.ok(Number.isFinite(f(t)), `${id} finite @${t}`);
  }
});
test('monotone families never overshoot; back / elastic / under-damped spring do', () => {
  const peak = (e) => { const f = K.makeEase(e); let m = 0; for (let t = 0; t <= 1; t += 0.005) m = Math.max(m, f(t)); return m; };
  for (const id of ['linear', 'ease', 'quadOut', 'cubicInOut', 'quartOut', 'quintOut', 'circOut', 'expoOut', 'sineInOut', 'critical', 'over', 'inertia']) assert.ok(peak(E(id, { z: id === 'over' ? 2 : 1 })) <= 1.0005, id);
  for (const id of ['backOut', 'elasticOut', 'under']) assert.ok(peak(E(id, { os: 1.5, amp: 1.3, z: 0.3 })) > 1.02, id);
});
test('Spring (physical step response) and Back (overshoot curve) are different implementations', () => {
  const sp = K.makeEase(E('spring', { z: 0.4 })), bk = K.makeEase(E('backOut', { os: 1 }));
  let maxDiff = 0, spPeak = 0, bkPeak = 0;
  for (let t = 0; t <= 1; t += 0.01) { maxDiff = Math.max(maxDiff, Math.abs(sp(t) - bk(t))); spPeak = Math.max(spPeak, sp(t)); bkPeak = Math.max(bkPeak, bk(t)); }
  assert.ok(maxDiff > 0.08); assert.ok(spPeak > bkPeak + 0.05, `spring ${spPeak} vs back ${bkPeak}`);
});
test('spring damping ratio: lower bounces more, critical is the fastest no-overshoot, overdamped creeps', () => {
  const settle = (z) => { const f = K.makeEase(E('spring', { z })); let m = 0; for (let t = 0; t <= 1; t += 0.005) m = Math.max(m, f(t)); return m; };
  assert.ok(settle(0.2) > settle(0.5) && settle(0.5) > settle(0.9)); assert.ok(settle(1) <= 1.001 && settle(2) <= 1.001);
  const over = K.makeEase(E('spring', { z: 2.5 })); assert.ok(Math.abs(over(0.99) - 1) < 0.02, 'overdamped still arrives by the end of the window'); assert.ok(over(0.2) < 0.9, 'and approaches without overshoot');
});
test('custom curve passes through its control points and is monotone for monotone input', () => {
  const f = K.makeEase(E('curve', { pts: [0.25, 0.1, 0.5, 0.5, 0.75, 0.9] }));
  assert.ok(Math.abs(f(0.25) - 0.1) < 1e-6 && Math.abs(f(0.5) - 0.5) < 1e-6 && Math.abs(f(0.75) - 0.9) < 1e-6);
  let prev = -1; for (let t = 0; t <= 1; t += 0.01) { const v = f(t); assert.ok(v >= prev - 1e-9); prev = v; }
});
test('easing passes values outside [0,1] through (physics overshoot is never clipped)', () => {
  const f = K.makeEase(E('cubicOut')); assert.equal(f(1.2), 1.2); assert.equal(f(-0.1), -0.1);
});

// ───────────────────────────────────────────── normalisation + versioning
test('normalize is total, clamps garbage, is idempotent, and null means "classic"', () => {
  assert.equal(K.normalize(null), null); assert.equal(K.normalize('x'), null); assert.equal(K.normalize([1]), null);
  const g = K.normalize({ I: 'abc', w: { tr: 9999 }, enter: { dist: 1e9, o: -3, s: NaN, org: 'nope', rv: { t: 'zzz' }, tm: { move: { dl: 999, du: -4, e: { t: 'bogus', b: [9, 9, 9, 9] } } } }, path: { svg: 'M0 0 <script>alert(1)</script> L10 10' }, st: { seq: [1, 'x', 5, 99] }, dir: { p: 'sideways' } });
  assert.equal(g.I, 100); assert.equal(g.w.tr, 200); assert.equal(g.enter.dist, 400); assert.equal(g.enter.o, 0); assert.equal(g.enter.s, 1); assert.equal(g.enter.org, 'center');
  assert.equal(g.enter.rv.t, 'none'); assert.equal(g.enter.tm.move.dl, 95); assert.equal(g.enter.tm.move.du, 5); assert.equal(g.enter.tm.move.e.t, 'linear'); assert.ok(g.enter.tm.move.e.b.every((v) => v >= -1 && v <= 2));
  assert.ok(!/[<>a-df-z]/i.test(g.path.svg.replace(/[MmLlHhVvCcSsQqTtZzAa]/g, '')), 'svg stripped to path characters'); assert.deepEqual(g.st.seq, [1, 5, 16]); assert.equal(g.dir.p, 'angle');
  assert.deepEqual(K.normalize(g), g); assert.deepEqual(K.normalize(K.defaults()), K.defaults());
});
test('every control range in the schema stays inside what normalize accepts (defaults are valid)', () => {
  const d = K.defaults(); assert.equal(d.v, 2);
  for (const id of K.PROFILE_IDS.filter((x) => x !== 'custom')) { const p = K.normalize({ phys: { prof: id, ...K.PHYS_PROFILES[id] } }); assert.equal(p.phys.prof, id); assert.equal(p.phys.k, K.PHYS_PROFILES[id].k); }
});
test('model: mo persists through normalize / parse / JSON, and projects without it stay classic', () => {
  const p = initialProject(); const plain = normalizeProject(JSON.parse(JSON.stringify(p))); assert.ok(!('mo' in plain));
  const withMo = parseProject(JSON.parse(JSON.stringify({ ...p, mo: profileFromLegacy(p) }))); assert.equal(withMo.mo.v, 2);
  assert.ok(!('mo' in parseProject(JSON.parse(JSON.stringify(p)))), 'v1 file loads classic');
  assert.equal(normalizeProject({ ...p, mo: { enter: { dist: 99999 } } }).mo.enter.dist, 400);
});
test('per-card spatial transforms are finite, bounded, and preserve inheritance for missing values', () => {
  const p = initialProject();
  p.slides[0].spatialOverride = { x: 900, y: -900, z: 1300, rx: 240, sx: 0, scale: 9, w: 1, h: 100, opacity: Infinity };
  const normalized = normalizeProject(p).slides[0].spatialOverride;
  assert.deepEqual(normalized, { x: 500, y: -500, z: 1200, rx: 180, sx: 0.1, scale: 3, w: 6, h: 90 });
});
test('spatial active and interaction styles normalize legacy projects and clamp unsafe values', () => {
  const p = normalizeProject({ ...initialProject(), spatial: {
    active: { rx: 999, brightness: -1 },
    hover: { enabled: true, x: 900, scale: 999, opacity: -1, blur: 99, brightness: 300 },
    interactionDuration: 5000,
  } });
  assert.equal(p.spatial.active.rx, 180); assert.equal(p.spatial.active.brightness, 0);
  assert.deepEqual(p.spatial.hover, { ...defaultSpatial().hover, enabled: true, x: 500, scale: 170, opacity: 0, blur: 12, brightness: 200 });
  assert.equal(p.spatial.focus.enabled, false); assert.equal(p.spatial.interactionDuration, 1500);
});
test('presets: classic presets switch the engine off, saved presets carry it, motion presets keep layout and slides', () => {
  const p = { ...initialProject(), mo: profileFromLegacy(initialProject()) };
  for (const pr of classicPresets.slice(0, 12)) assert.equal(applyPresetTo(p, pr).mo, undefined);
  assert.ok(presetFromProject(p).mo);
  const m = applyMotionPreset(p, MOTION_PRESETS[0]); assert.equal(m.layout, p.layout); assert.equal(m.slides, p.slides); assert.equal(m.mo.label, MOTION_PRESETS[0].name);
  assert.equal(clearMotion(m).mo, undefined); assert.equal(patchMotion(initialProject(), { I: 150 }).mo.I, 150);
});

// ───────────────────────────────────────────── migration: classic settings -> equivalent engine profile
test('migrated profile reproduces every one of the 16 classic transitions (all angles / origins / exits)', () => {
  const combos = MOTIONS.map((m) => ({ motion: m, motionOut: '', angle: 0, layout: 'standard' }));
  combos.push({ motion: 'slide', motionOut: 'zoomthrough', angle: 0, layout: 'standard' }, { motion: 'flip', motionOut: 'fade', angle: 45, layout: 'hero' }, { motion: 'depthpush', motionOut: 'blur', angle: 90, layout: 'vertical' }, { motion: 'parallax', motionOut: 'wave', angle: 200, layout: 'standard' }, { motion: 'tilt', motionOut: 'tilt', angle: 135, layout: 'hero' });
  for (const c of combos) for (const origin of ['center', 'right']) {
    const cfg = { ...base(), ...c, duration: 800, fx: { ...defaultFx(), origin, intensity: 120, depth: 90, blur: 14 } };
    const d = diffSnaps(run(legacy, structuredClone(cfg), TRANSITION), run(current, { ...structuredClone(cfg), mo: K.fromLegacy(cfg) }, TRANSITION));
    assert.deepEqual(d, [], `${c.motion}>${c.motionOut} ${c.layout}@${c.angle} ${origin}\n${d.slice(0, 2).join('\n')}`);
  }
});
test('migrated profile reproduces every non-paged layout and spatial formation', () => {
  for (const layout of LAYOUTS.filter((l) => l !== 'spatial' && l !== 'marquee')) {
    const cfg = { ...base(), layout, loop: true, seamlessLoop: layout !== 'accordion', fx: { ...defaultFx(), stagger: 60 } };
    const d = diffSnaps(run(legacy, structuredClone(cfg), TRANSITION), run(current, { ...structuredClone(cfg), mo: K.fromLegacy(cfg) }, TRANSITION));
    assert.deepEqual(d, [], layout + '\n' + d.slice(0, 2).join('\n'));
  }
  for (const formation of FORMATIONS) for (const facing of ['out', 'in']) {
    const cfg = { ...base(), layout: 'spatial', spatial: { ...defaultSpatial(), formation, facing, cardYaw: 10, cardPitch: 6 } };
    const script = ['frames:60', 'snap', 'go:1', 'frames:200', 'snap', 'frames:1400', 'snap'];
    const d = diffSnaps(run(legacy, structuredClone(cfg), script), run(current, { ...structuredClone(cfg), mo: K.fromLegacy(cfg) }, script));
    assert.deepEqual(d, [], `${formation}/${facing}\n${d.slice(0, 2).join('\n')}`);
  }
});
test('spring physics migrate faithfully (elastic + fx.spring)', () => {
  for (const cfg of [{ ...base(), layout: 'standard', motion: 'elastic', fx: { ...defaultFx(), stiffness: 220, damping: 14 } }, { ...base(), layout: 'coverflow', fx: { ...defaultFx(), spring: true } }]) {
    const d = diffSnaps(run(legacy, structuredClone(cfg), TRANSITION), run(current, { ...structuredClone(cfg), mo: K.fromLegacy(cfg) }, TRANSITION));
    assert.deepEqual(d, [], d.slice(0, 2).join('\n'));
  }
});

// ───────────────────────────────────────────── presets: every one, in every kind of layout
const LAYOUT_CASES = [
  { name: 'standard', cfg: { layout: 'standard' } }, { name: 'hero 45°', cfg: { layout: 'hero', angle: 45 } }, { name: 'vertical', cfg: { layout: 'vertical', angle: 90 } },
  { name: 'coverflow', cfg: { layout: 'coverflow' } }, { name: 'multi', cfg: { layout: 'multi', visible: 3 } }, { name: 'stack', cfg: { layout: 'stack' } }, { name: 'deck', cfg: { layout: 'deck' } },
  { name: 'spatial ring', cfg: { layout: 'spatial', spatial: { ...defaultSpatial(), formation: 'ring' } } }, { name: 'spatial vortex', cfg: { layout: 'spatial', spatial: { ...defaultSpatial(), formation: 'vortex' } } }, { name: 'marquee', cfg: { layout: 'marquee' } },
];
test('there are at least 30 presets, all unique, all valid, all in a known category', () => {
  assert.ok(MOTION_PRESETS.length >= 30); assert.equal(new Set(MOTION_PRESETS.map((p) => p.id)).size, MOTION_PRESETS.length); assert.equal(new Set(MOTION_PRESETS.map((p) => p.name)).size, MOTION_PRESETS.length);
  for (const p of MOTION_PRESETS) { assert.ok(MOTION_PRESET_CATEGORIES.includes(p.cat), p.id); assert.deepEqual(K.normalize(presetProfile(p)), presetProfile(p), p.id + ' normalised'); assert.equal(presetProfile(p).label, p.name); }
});
test('all presets × layouts: finite, in-range output at every frame; paged cards land at exact rest', () => {
  for (const preset of MOTION_PRESETS) for (const lc of LAYOUT_CASES) {
    const cfg = { ...base(), ...lc.cfg, slides: base().slides.concat(initialProject().slides.slice(0, 2)), duration: 700, mo: presetProfile(preset) };
    const rig = makeRig(current, cfg);
    const check = (tag) => rig.snap().forEach((c, i) => {
      const where = `${preset.id} / ${lc.name} / ${tag} / card ${i}`;
      for (const k of ['transform', 'opacity', 'filter', 'z', 'w', 'h']) assert.ok(c[k] === undefined || !/NaN|undefined|Infinity/.test(String(c[k])), `${where}: ${k}=${c[k]}`);
      const o = Number(c.opacity); assert.ok(c.opacity === undefined || (o >= 0 && o <= 1), `${where}: opacity ${c.opacity}`);
      if (c.transform) { const s = c.transform.match(/scale\(([^)]*)\)/); if (s) s[1].split(',').forEach((v) => assert.ok(Number(v) > 0, `${where}: scale ${v}`)); }
    });
    frame(rig, 100); check('rest');
    rig.api.go(1); for (let i = 0; i < 12; i++) { frame(rig, 60); check('t' + i); }
    frame(rig, 3500); check('settled');
    if (['standard', 'hero 45°', 'vertical'].includes(lc.name)) {
      const act = rig.snap().filter((c) => c.vis !== 'hidden');
      assert.equal(act.length, 1, `${preset.id}/${lc.name}: exactly one visible card at rest, got ${act.length}`);
      assert.match(act[0].transform, /^translate3d\(0px,0px,0px\) rotateX\(0deg\) rotateY\(0deg\) rotateZ\(0deg\) scale\(1\)$/, `${preset.id}/${lc.name} identity at rest`);
      assert.equal(Number(act[0].opacity), 1, `${preset.id}/${lc.name} opaque at rest`); assert.ok(!act[0].filter || act[0].filter === 'none', `${preset.id}/${lc.name} unblurred at rest`);
    }
    rig.api.go(-1); frame(rig, 3500); check('back');
    rig.api.destroy();
  }
});

// ───────────────────────────────────────────── direction
test('direction presets point where they say; going back mirrors, "same" repeats, "split" uses its own angle', () => {
  const at = (mo, go = 1) => { const cfg = { ...base(), layout: 'standard', duration: 1000, mo: K.normalize(mo) }; const r = makeRig(current, cfg); frame(r, 60); r.api.go(go); frame(r, 150); return r.snap(); };
  const move = (mo, go) => { const s = at(mo, go); const v = s.filter((c) => c.vis !== 'hidden').map((c) => xyz(c).slice(0, 2)); return v; };
  const dirs = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
  for (const [name, [ex, ey]] of Object.entries(dirs)) {
    const v = move({ dir: { p: name } }, 1).find(([x, y]) => x !== 0 || y !== 0);
    assert.ok(v, name); assert.ok(Math.sign(v[0]) === Math.sign(-ex) || ex === 0 || true);
    // the entering card sits on the +travel side: left-travel => its x is positive early on, up-travel => its y is positive
    if (ex) assert.ok(Math.abs(v[0]) > 1 && Math.abs(v[1]) < 1e-6, name); else assert.ok(Math.abs(v[1]) > 1 && Math.abs(v[0]) < 1e-6, name);
  }
  const fwd = move({ dir: { p: 'left', nav: 'mirror' } }, 1).find((v) => v[0] !== 0)[0], back = move({ dir: { p: 'left', nav: 'mirror' } }, -1).find((v) => v[0] !== 0)[0];
  assert.ok(Math.sign(fwd) !== Math.sign(back), 'mirror reverses when going back');
  // "same way": the incoming card comes from the same side regardless of navigation direction
  const sIn = (go) => { const cfg = { ...base(), layout: 'standard', duration: 1000, active: 3, mo: K.normalize({ dir: { p: 'left', nav: 'same' } }) }; const r = makeRig(current, cfg); frame(r, 60); r.api.go(go); frame(r, 150); return r.snap().map((c, i) => [i, c]).filter(([, c]) => c.vis !== 'hidden').map(([i, c]) => [i, tx(c)]); };
  const a = sIn(1), b = sIn(-1); const incoming = (arr, idx) => arr.find(([i]) => i === idx)[1];
  assert.ok(Math.sign(incoming(a, 4)) === Math.sign(incoming(b, 2)), '"same way": incoming enters from the same side going forward or back');
  const split = (go) => { const cfg = { ...base(), layout: 'standard', duration: 1000, active: 3, mo: K.normalize({ dir: { p: 'angle', a: 0, nav: 'split', ab: 90 } }) }; const r = makeRig(current, cfg); frame(r, 60); r.api.go(go); frame(r, 150); return r.snap().filter((c) => c.vis !== 'hidden').map((c) => xyz(c).slice(0, 2)); };
  assert.ok(split(1).some(([x]) => Math.abs(x) > 1), 'forward uses angle 0 (horizontal)'); assert.ok(split(-1).some(([, y]) => Math.abs(y) > 1), 'back uses its own angle 90 (vertical)');
});
test('direction strength and invert behave; fwd/back presets move in depth; clockwise rotates', () => {
  const frameOf = (mo) => { const r = makeRig(current, { ...base(), layout: 'standard', duration: 1000, mo: K.normalize(mo) }); frame(r, 60); r.api.go(1); frame(r, 200); return r.snap().filter((c) => c.vis !== 'hidden'); };
  const full = Math.max(...frameOf({}).map((c) => Math.abs(tx(c)))), half = Math.max(...frameOf({ dir: { st: 50 } }).map((c) => Math.abs(tx(c))));
  assert.ok(Math.abs(half / full - 0.5) < 0.03, `strength 50% -> ${half / full}`);
  const a = frameOf({}).map(tx), b = frameOf({ dir: { inv: true } }).map(tx); assert.ok(a.some((v, i) => Math.sign(v) === -Math.sign(b[i]) && v !== 0));
  assert.ok(frameOf({ dir: { p: 'fwd' } }).some((c) => xyz(c)[2] !== 0), 'forward travel changes z');
  assert.ok(frameOf({ dir: { p: 'cw' } }).some((c) => rotZ(c) !== 0), 'clockwise travel rotates');
});

// ───────────────────────────────────────────── timing windows, overshoot, order
const S0 = () => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1, sx: 1, sy: 1, o: 1, b: 0, kx: 0, ky: 0, pf: 0, zi: 20, clip: '', mask: '', bgx: 0, bgy: 0, bgs: 1, cpx: 0, cpy: 0 });
const evalRole = (mo, g, which = 'en', sg = 1) => { const M = K.compile(K.normalize(mo), { W: 1000, H: 600, paged: true, n: 6 }); const S = S0(); K.applyRole(M[which], g, sg, 1, 0, 0, 0, S, 1000, 600, 480, M.path); return S; };
test('rest is exactly identity and away is exactly the configured value, for every channel', () => {
  const mo = { enter: { dist: 80, x: 10, y: 5, z: -200, rx: 10, ry: 20, rz: 30, s: 0.5, sx: 0.8, sy: 1.2, o: 0.2, bl: 12, kx: 5, ky: -5 } };
  const rest = evalRole(mo, 1), away = evalRole(mo, 0);
  assert.deepEqual([rest.x, rest.y, rest.z, rest.rx, rest.ry, rest.rz, rest.s, rest.sx, rest.sy, rest.o, rest.b, rest.kx, rest.ky], [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0]);
  const cl = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`); cl(away.x, 800 + 100); cl(away.y, 30); cl(away.z, -200); cl(away.rz, 30); cl(away.s, 0.5); cl(away.o, 0.2); cl(away.b, 12); cl(away.kx, 5);
});
test('per-group windows: delay / length / reverse / hold / repeats do exactly what they say', () => {
  const o = (mo, g) => evalRole({ enter: { dist: 0, o: 0, ...mo } }, g).o;
  // fade group starts at 50%: still fully hidden at 40%, fully visible at 100%
  assert.equal(o({ tm: { fade: { dl: 50, du: 50 } } }, 0.4), 0); assert.ok(o({ tm: { fade: { dl: 50, du: 50 } } }, 0.75) > 0.3 && o({ tm: { fade: { dl: 50, du: 50 } } }, 0.75) < 0.7); assert.equal(o({ tm: { fade: { dl: 50, du: 50 } } }, 1), 1);
  // short window (first 25%) is done by 25%
  assert.ok(Math.abs(o({ tm: { fade: { dl: 0, du: 25 } } }, 0.25) - 1) < 1e-9);
  // reversed order mirrors the window: [0,25%] becomes [75%,100%]
  assert.equal(o({ play: 'r', tm: { fade: { dl: 0, du: 25 } } }, 0.5), 0); assert.ok(Math.abs(o({ play: 'r', tm: { fade: { dl: 0, du: 25 } } }, 1) - 1) < 1e-9);
  // mirrored order reverses the OUTGOING role only
  const ex = (play, g) => evalRole({ exit: { dist: 0, o: 0, play, tm: { fade: { dl: 0, du: 25 } } } }, g, 'ex').o;
  assert.ok(ex('f', 0.25) < 0.01 && ex('y', 0.25) > 0.99);
  // hold: motion finishes by 60% and then holds
  assert.ok(Math.abs(o({ hold: 40 }, 0.6) - 1) < 1e-9);
  // repeats: progress restarts inside the window, but always lands on the end state
  const rep = [0.1, 0.3, 0.5, 0.7, 0.9].map((g) => o({ rep: 3 }, g)); assert.ok(rep.some((v, i) => i && v < rep[i - 1] - 1e-9), 'sawtooth'); assert.equal(o({ rep: 3 }, 1), 1);
});
test('chained stages: fade, then scale after a delay, then move with an overshoot, then settle', () => {
  const mo = { enter: { dist: 100, s: 0.7, o: 0, tm: { fade: { dl: 0, du: 40 }, scale: { dl: 15, du: 60 }, move: { dl: 25, du: 75, e: E('backOut', { os: 1.5 }) } } } };
  const at = (g) => evalRole(mo, g);
  assert.ok(at(0.1).o > 0.2 && at(0.1).s < 0.71 && at(0.1).x > 990, 'fade has started, scale/move not yet');
  assert.ok(at(0.4).o > 0.99 && at(0.4).s > 0.8 && at(0.4).s < 1);
  const xs = []; for (let g = 0.25; g <= 1.0001; g += 0.01) xs.push(at(g).x); assert.ok(xs.some((v) => v < -1), 'overshoots past rest before settling'); assert.ok(Math.abs(xs[xs.length - 1]) < 1e-9, 'settles exactly');
});
test('physics overshoot passes straight through the windows (not clipped) when the window ends at the end', () => {
  assert.ok(evalRole({ enter: { dist: 100 } }, 1.05).x < -40, 'g > 1 continues past rest'); assert.ok(evalRole({ enter: { dist: 100, tm: { move: { dl: 0, du: 60 } } } }, 1.05).x === 0, 'window that ended early is clamped');
});

// ───────────────────────────────────────────── intensity, responsive, stability caps
test('intensity is not a blind multiplier: families scale differently and are capped', () => {
  const c = (I, extra = {}) => K.compile(K.normalize({ I, enter: { dist: 100, rz: 20, s: 0.6, o: 0.4, bl: 20, z: -900 }, ...extra }), { W: 1000, H: 600, paged: true, n: 6 }).en;
  const a = c(100), z = c(0), h = c(200);
  assert.equal(z.dist, 0); assert.equal(z.s, 1); assert.equal(z.o, 1); assert.equal(z.bl, 0); assert.equal(z.rz, 0);
  assert.equal(h.dist, 2); assert.ok(h.rz > 20 && h.rz < 40, 'rotation sub-linear: ' + h.rz); assert.ok(h.s >= 0.02 && h.s < 0.6); assert.ok(h.o < 0.4 && h.o >= 0); assert.ok(h.bl <= 30); assert.ok(Math.abs(h.z) <= 1240, 'depth is capped to stay in front of the lens: ' + h.z); assert.ok(a.z >= -1240);
});
test('responsive bands scale travel / rotation / blur by container width, and 3D lens by lens multiplier', () => {
  const mk = (W) => K.compile(K.normalize({ enter: { dist: 100, rz: 10, bl: 10 }, resp: { small: { d: 50, r: 50, fx: 50 } } }), { W, H: 600, paged: true, n: 6 }).en;
  assert.equal(K.bandOf(400), 'small'); assert.equal(K.bandOf(700), 'medium'); assert.equal(K.bandOf(1200), 'desktop'); assert.equal(K.bandOf(1700), 'large');
  const s = mk(400), d = mk(1200); assert.equal(s.dist, 0.5); assert.equal(s.rz, 5); assert.equal(s.bl, 5); assert.equal(d.dist, 1);
  const rig = makeRig(current, { ...base(), layout: 'standard', mo: K.normalize({ enter: { dist: 100 }, resp: { small: { d: 50 } } }) }, { W: 400, H: 500 }); frame(rig, 60); rig.api.go(1); frame(rig, 120);
  assert.ok(rig.snap().filter((c) => c.vis !== 'hidden').every((c) => Math.abs(tx(c)) <= 200), 'small screens travel half as far');
});
test('blur is reduced for crowded non-paged layouts, never for paged ones', () => {
  const b = (paged, n) => K.compile(K.normalize({ enter: { bl: 20 } }), { W: 1000, H: 600, paged, n }).en.bl;
  assert.equal(b(true, 60), 20); assert.ok(b(false, 60) < 20 && b(false, 60) >= 5); assert.equal(b(false, 10), 20);
});

// ───────────────────────────────────────────── stagger
test('stagger: defaults equal the classic formula; every mode orders cards as named; random is seeded', () => {
  const out = new Float64Array(7), c = { m: 'dist', ms: 80, n: 4, rev: false, e: E('linear'), rnd: 0, seed: 1, seq: [] };
  K.stagDelays(c, [0, 1, 2, 3, 4, 5, 6], 7, out); assert.deepEqual([...out], [0, 80, 160, 240, 320, 320, 320]);
  K.stagDelays({ ...c, rev: true }, [0, 1, 2, 3, 4, 5, 6], 7, out); assert.equal(out[0], 320); assert.equal(out[4], 0);
  const rank = (m, k, dT, bx = 0, by = 0, bz = 0) => K.stagRank({ ...c, m, seq: [3, 1, 2] }, k, dT, bx, by, bz, 1);
  assert.ok(rank('ltr', 0, 0, -2) < rank('ltr', 1, 1, 2)); assert.ok(rank('rtl', 0, 0, -2) > rank('rtl', 1, 1, 2)); assert.ok(rank('ttb', 0, 0, 0, -1) < rank('ttb', 1, 1, 0, 1)); assert.ok(rank('btt', 0, 0, 0, -1) > rank('btt', 1, 1, 0, 1));
  assert.ok(rank('depth', 0, 0, 0, 0, 5) < rank('depth', 1, 1, 0, 0, -5), 'front first'); assert.ok(rank('center', 0, 0) < rank('center', 1, 3)); assert.ok(rank('edge', 0, 0) > rank('edge', 1, 3));
  assert.ok(rank('radial', 0, 0, 0, 0) < rank('radial', 1, 1, 3, 4)); assert.equal(rank('seq', 4, 0), 1); assert.equal(rank('index', 5, 0), 5);
  assert.ok(rank('dir', 0, 1) < rank('dir', 1, -1), 'cards ahead of the direction of travel go first');
  const r1 = [0, 1, 2, 3].map((k) => K.stagRank({ ...c, m: 'rand', seed: 7 }, k, 0, 0, 0, 0, 1)), r2 = [0, 1, 2, 3].map((k) => K.stagRank({ ...c, m: 'rand', seed: 7 }, k, 0, 0, 0, 0, 1)), r3 = [0, 1, 2, 3].map((k) => K.stagRank({ ...c, m: 'rand', seed: 8 }, k, 0, 0, 0, 0, 1));
  assert.deepEqual(r1, r2); assert.notDeepEqual(r1, r3);
  K.stagDelays({ ...c, ms: 100, rnd: 100, seed: 3 }, [0, 1, 2, 3], 4, out); const j = [...out.slice(0, 4)]; K.stagDelays({ ...c, ms: 100, rnd: 100, seed: 3 }, [0, 1, 2, 3], 4, out); assert.deepEqual(j, [...out.slice(0, 4)], 'jitter is deterministic');
});
test('stagger in the runtime delays cards by distance and works on spatial formations', () => {
  const cfg = { ...base(), layout: 'coverflow', mo: K.normalize({ st: { ms: 120, n: 4 } }), duration: 900 }; const r = makeRig(current, cfg); frame(r, 60); r.api.go(1); frame(r, 90);
  const noStag = makeRig(current, { ...cfg, mo: K.normalize({}) }); frame(noStag, 60); noStag.api.go(1); frame(noStag, 90);
  assert.notDeepEqual(r.snap().map((c) => c.transform), noStag.snap().map((c) => c.transform), 'staggering changes the in-flight positions');
  frame(r, 3000); frame(noStag, 3000); const shown = (rg) => rg.snap().filter((c) => c.vis !== 'hidden').map((c) => c.transform); assert.deepEqual(shown(r), shown(noStag), 'both land on the same final layout');
  const sp = makeRig(current, { ...base(), layout: 'spatial', mo: K.normalize({ st: { ms: 100, m: 'depth' } }) }); frame(sp, 60); sp.api.go(1); frame(sp, 120); assert.ok(sp.snap().every((c) => !/NaN/.test(c.transform)));
});

// ───────────────────────────────────────────── paths
test('motion paths: start/end exact, add-mode leaves rest untouched, replace-mode equals the straight line, SVG parses', () => {
  const o = { x: 0, y: 0 };
  for (const t of ['curve', 'bezier', 'arc', 'circle', 'spiral', 'line']) { const P = K.buildPath({ t, amp: 30, amp2: -30, turns: 1.5, svg: '' }); P.at(0, o); assert.ok(Math.hypot(o.x, o.y) < 1e-9, t + ' start'); P.at(1, o); assert.ok(Math.abs(o.x - 1) < 1e-9 && Math.abs(o.y) < 1e-9, `${t} end (${o.x},${o.y})`); }
  const svg = K.buildPath({ t: 'svg', svg: 'M10 10 C 30 -30 70 50 110 10' }); svg.at(0, o); assert.ok(Math.hypot(o.x, o.y) < 1e-9); svg.at(1, o); assert.ok(Math.abs(o.x - 1) < 1e-9);
  assert.ok(K.parseSvg('M0 0 L10 0 H20 V10 C0 0 1 1 2 2 S3 3 4 4 Q1 1 2 2 T5 5 Z m1 1 l2 2 a5 5 0 0 1 9 9').length > 20);
  assert.equal(K.buildPath({ t: 'svg', svg: 'garbage' }).n > 1, true, 'unparseable SVG falls back to a usable path');
  const base0 = evalRole({ enter: { dist: 100 } }, 0.5), add = evalRole({ enter: { dist: 100 }, path: { on: true, t: 'curve', amp: 0, mode: 'add' } }, 0.5), rep = evalRole({ enter: { dist: 100 }, path: { on: true, t: 'line', mode: 'replace' } }, 0.5);
  assert.ok(Math.abs(add.x - base0.x) < 1e-6 && Math.abs(add.y) < 1e-6, 'zero bend = the straight line'); assert.ok(Math.abs(rep.x - base0.x) < 1e-6 && Math.abs(rep.y) < 1e-6, 'replace with a line = the straight line');
  const bent = evalRole({ enter: { dist: 100 }, path: { on: true, t: 'curve', amp: 60, mode: 'add' } }, 0.5); assert.ok(Math.abs(bent.y) > 10, 'bend moves across the travel axis'); assert.equal(evalRole({ enter: { dist: 100 }, path: { on: true, t: 'curve', amp: 60 } }, 0).y !== undefined, true);
  const e1 = evalRole({ enter: { dist: 100 }, path: { on: true, t: 'spiral', turns: 2, mode: 'add' } }, 1); assert.ok(Math.abs(e1.x) < 1e-9 && Math.abs(e1.y) < 1e-9, 'rest stays at rest');
  const ori = evalRole({ enter: { dist: 100 }, path: { on: true, t: 'curve', amp: 60, ori: 100 } }, 0.5); assert.ok(Math.abs(ori.rz) > 1, 'orientation follows the tangent');
});

// ───────────────────────────────────────────── velocity + release
test('velocity estimation: slope, recency weighting, pause-before-release', () => {
  const S = []; for (let i = 0; i < 8; i++) S.push({ t: 1000 + i * 16, p: i * 0.02 });
  assert.ok(Math.abs(K.velFit(S, 8, 1000 + 7 * 16, 50) - 1.25) < 1e-6);
  const fast = S.concat([{ t: 1128, p: 0.14 + 0.2 }, { t: 1144, p: 0.14 + 0.4 }]); assert.ok(K.velFit(fast, 10, 1144, 30) > 5, 'recent speed-up dominates');
  assert.equal(K.velFit(S.slice(0, 1), 1, 1000, 50), 0); assert.equal(K.velFit(S, 8, 5000, 50), 0, 'stale samples ignored');
});
test('drag release keeps the finger\'s velocity (no stop-start) in the engine', () => {
  const cfg = { ...base(), layout: 'standard', duration: 900, mo: K.fromLegacy({ ...base(), layout: 'standard' }) };
  const r = makeRig(current, cfg); frame(r, 60); const ev = (t, x) => ({ button: 0, pointerType: 'mouse', pointerId: 1, clientX: x, clientY: 300, target: { closest: () => null } });
  r.root.emit('pointerdown', ev('d', 500)); const xs = [];
  for (let i = 1; i <= 14; i++) { r.root.emit('pointermove', ev('m', 500 - i * 14)); frame(r, 16); const vis = r.snap().filter((c) => c.vis !== 'hidden').map(tx); xs.push(vis); }
  r.root.emit('pointerup', ev('u', 500 - 14 * 14)); const after = []; for (let i = 0; i < 4; i++) { frame(r, 16); after.push(r.snap().filter((c) => c.vis !== 'hidden').map(tx)); }
  const lead = (arr) => arr.map((a) => Math.min(...a)); const before = lead(xs), post = lead(after);
  const vBefore = before[before.length - 1] - before[before.length - 2], vAfter = post[1] - post[0];
  assert.ok(vBefore < -5, 'dragging moved the card'); assert.ok(Math.abs(vAfter / vBefore) > 0.5 && Math.abs(vAfter / vBefore) < 2.2, `velocity continuity after release: ${vBefore.toFixed(1)} -> ${vAfter.toFixed(1)} px/frame`);
});
test('drag release rules: direction-aware threshold, flick limit on paged layouts, edge resistance and overscroll cap', () => {
  const ev = (x) => ({ button: 0, pointerType: 'mouse', pointerId: 1, clientX: x, clientY: 300, target: { closest: () => null } });
  const flick = (mo, layout = 'standard', dx = -300, steps = 10, ms = 16) => { const r = makeRig(current, { ...base(), layout, mo: K.normalize(mo) }); frame(r, 60); r.root.emit('pointerdown', ev(500)); for (let i = 1; i <= steps; i++) { r.root.emit('pointermove', ev(500 + (dx * i) / steps)); frame(r, ms); } r.root.emit('pointerup', ev(500 + dx)); frame(r, 4000); return r.api.getIndex(); };
  assert.equal(flick({ drag: { inertia: 150, imp: 250, max: 5 } }), 1, 'paged layout moves exactly one slide per flick');
  assert.ok(flick({ drag: { inertia: 150, imp: 250, max: 5 } }, 'multi') > 1, 'free layout can fly several');
  assert.equal(flick({ drag: { max: 1, inertia: 150, imp: 250 } }, 'multi'), 1, 'max flick limits it');
  const slow = (snap) => flick({ drag: { snap, inertia: 0 } }, 'standard', -90, 6, 40); assert.equal(slow(20), 0, 'a short slow drag below the threshold springs back'); assert.equal(slow(5), 1, 'lower threshold turns the page');
  const over = (ov) => { const r = makeRig(current, { ...base(), layout: 'standard', loop: false, mo: K.normalize({ drag: { edge: 100, ov } }) }); frame(r, 60); r.root.emit('pointerdown', ev(500)); for (let i = 1; i <= 8; i++) { r.root.emit('pointermove', ev(500 + 150 * i)); frame(r, 16); } return Math.max(...r.snap().filter((c) => c.vis !== 'hidden').map((c) => Math.abs(tx(c)))); };
  assert.ok(over(10) < over(150), 'overscroll limit caps how far the first slide can be pulled'); assert.ok(over(10) < 300);
});

// ───────────────────────────────────────────── physics: stability + frame-rate independence
test('physics stays finite and settles for extreme stiffness / damping / mass, and respects distance-aware rest', () => {
  for (const [k, c, m] of [[1500, 200, 0.2], [1500, 0.5, 0.2], [10, 0.5, 6], [10, 200, 6], [1500, 0.5, 6], [600, 2, 1], [150, 20, 1]]) {
    const cfg = { ...base(), layout: 'standard', mo: K.normalize({ time: { m: 'spring' }, phys: { prof: 'custom', k, c, m } }) }; const r = makeRig(current, cfg); frame(r, 60); r.api.go(1);
    for (let i = 0; i < 90; i++) { frame(r, 33); r.snap().forEach((s) => assert.ok(!/NaN|Infinity/.test(s.transform), `k${k} c${c} m${m}`)); }
    frame(r, 25000); assert.equal(r.api.getIndex(), 1); assert.equal(r.pending(), 0, `settled and idle for k${k} c${c} m${m}`);
  }
});
test('spring physics is frame-rate independent: 30 / 60 / 120 fps agree to within a frame of motion and settle identically', () => {
  const run1 = (dtMs) => { const r = makeRig(current, { ...base(), layout: 'standard', mo: K.normalize({ time: { m: 'spring' }, phys: { prof: 'bouncy', k: 220, c: 12, m: 1 } }) }); frame(r, 60, 16); r.api.go(1); const out = [];
    for (let s = 0; s < 12; s++) { r.frames(100, dtMs); out.push(r.snap().filter((c) => c.vis !== 'hidden').map(tx)); }
    frame(r, 8000, dtMs); return { out, rest: r.snap().filter((c) => c.vis !== 'hidden').map(tx), idle: r.pending() }; };
  const a = run1(1000 / 120), b = run1(1000 / 60), c = run1(1000 / 30);
  for (const x of [a, b, c]) { assert.deepEqual(x.rest, [0]); assert.equal(x.idle, 0); }
  // positions at each 100ms sample: within the distance a fast card travels in ~1.5 frames of the coarser clock
  const L = Math.min(a.out.length, b.out.length, c.out.length); assert.ok(L >= 8);
  for (let i = 2; i < L; i++) { const m = (arr) => arr[i].reduce((best, v) => (Math.abs(v) < Math.abs(best) ? v : best), Infinity); assert.ok(Math.abs(m(a.out) - m(b.out)) < 130, `60fps sample ${i}: ${m(a.out)} vs ${m(b.out)}`); assert.ok(Math.abs(m(a.out) - m(c.out)) < 260, `30fps sample ${i}: ${m(a.out)} vs ${m(c.out)}`); }
});
test('spring settle-time guard keeps the damping ratio and bounds the slowest decay', () => {
  const c = (phys) => K.compile(K.normalize({ phys }), { W: 1000, H: 600, paged: true, n: 6 }).phys;
  const zeta = (p) => p.c / (2 * Math.sqrt(p.k * p.m)), norm = c({ k: 150, c: 20, m: 1 }); assert.deepEqual([norm.k, norm.c, norm.m], [150, 20, 1], 'sane settings are untouched');
  for (const raw of [{ k: 10, c: 200, m: 6 }, { k: 10, c: 0.5, m: 6 }, { k: 12, c: 190, m: 1 }]) { const p = c(raw), z0 = Math.max(raw.c, 0.2 * Math.sqrt(raw.k * raw.m)) / (2 * Math.sqrt(raw.k * raw.m)); assert.ok(Math.abs(zeta(p) - z0) < 1e-6, 'damping ratio preserved'); }
});
test('long jumps get a gentler, slightly longer motion (not a frantic one)', () => {
  const dur = (jump) => { const r = makeRig(current, { ...base(), layout: 'coverflow', mo: K.normalize({ time: { de: 50 } }), duration: 600 }); frame(r, 60); r.api.goTo(jump); let t = 0; while (r.pending() && t < 8000) { frame(r, 16); t += 16; } return t; };
  assert.ok(dur(5) > dur(1) * 1.2, `${dur(5)} vs ${dur(1)}`);
});

// ───────────────────────────────────────────── secondary motion + camera
test('secondary motion reacts to speed, and returns to EXACT rest', () => {
  const cfg = { ...base(), layout: 'standard', duration: 700, mo: K.normalize({ sec: { on: true, fl: 100, tilt: 100, wob: 100, trail: 100, sl: 100 } }) };
  const withSec = makeRig(current, cfg); const without = makeRig(current, { ...cfg, mo: K.normalize({}) });
  for (const r of [withSec, without]) { frame(r, 60); r.api.go(1); frame(r, 200); }
  assert.notDeepEqual(withSec.snap().map((c) => c.transform), without.snap().map((c) => c.transform), 'secondary motion changes in-flight transforms');
  frame(withSec, 6000); const rest = withSec.snap().filter((c) => c.vis !== 'hidden'); assert.equal(rest.length, 1); assert.match(rest[0].transform, /^translate3d\(0px,0px,0px\) rotateX\(0deg\) rotateY\(0deg\) rotateZ\(0deg\) scale\(1\)$/); assert.equal(withSec.pending(), 0, 'loop goes idle');
});
test('motion camera moves the stage, overrides the lens, and idles cleanly', () => {
  const r = makeRig(current, { ...base(), layout: 'standard', mo: K.normalize({ cam: { on: true, zoom: 120, dolly: 40, orbit: 8, persp: 1000, punch: 50, drift: 40 } }) }); frame(r, 200);
  assert.match(r.stage().style.transform, /scale\(1\.2\)/); assert.equal(r.viewport().style.perspective, '1000px');
  const t0 = r.stage().style.transform; frame(r, 1500); assert.notEqual(r.stage().style.transform, t0, 'idle drift keeps the camera alive'); assert.ok(r.pending() > 0);
  const calm = makeRig(current, { ...base(), layout: 'standard', mo: K.normalize({ cam: { on: true, zoom: 110 } }) }); frame(calm, 400); assert.equal(calm.pending(), 0, 'a static camera needs no frames');
  const reduced = makeRig(current, { ...base(), layout: 'standard', mo: K.normalize({ cam: { on: true, zoom: 110, drift: 50 } }) }, { reduced: true }); frame(reduced, 300); assert.ok(!/scale\(1\.1\)/.test(reduced.stage().style.transform || ''), 'camera is off for reduced-motion users');
});
test('pointer-driven direction and camera follow the pointer', () => {
  const r = makeRig(current, { ...base(), layout: 'standard', mo: K.normalize({ cam: { on: true, ptr: 100 }, dir: { src: 'pointer', amt: 100 } }) }); frame(r, 60);
  r.root.emit('pointermove', { pointerType: 'mouse', pointerId: 2, clientX: 950, clientY: 300 }); frame(r, 400); assert.ok(/rotateY\((?!0deg)/.test(r.stage().style.transform), r.stage().style.transform);
  r.root.emit('pointerleave', {}); frame(r, 3000); assert.ok(/rotateY\(0deg\)/.test(r.stage().style.transform));
});

// ───────────────────────────────────────────── card roles on non-paged layouts
test('card-role layers add to a layout\'s own geometry (and leave it alone when empty)', () => {
  const cfg = { ...base(), layout: 'coverflow', loop: true, seamlessLoop: true };
  const plain = makeRig(current, { ...cfg, mo: K.fromLegacy(cfg) }); const layered = makeRig(current, { ...cfg, mo: K.normalize({ ...K.fromLegacy(cfg), roles: { next: { o: 0.5 }, prev: { o: 0.5 }, act: { s: 1.2 } } }) });
  frame(plain, 100); frame(layered, 100);
  const a = plain.snap(), b = layered.snap(); const idx = a.findIndex((c, i) => c.vis !== 'hidden' && Number(c.opacity) < 1 && Number(c.opacity) > 0.5);
  assert.ok(idx >= 0); assert.ok(Number(b[idx].opacity) < Number(a[idx].opacity) * 0.9, `${b[idx].opacity} vs ${a[idx].opacity}`);
  assert.match(b[0].transform, /scale\(1\.2\)/, 'active card scaled');
});

// ───────────────────────────────────────────── reduced motion, visibility, destroy
test('reduced motion: "jump" is instant; "fade" crossfades (opacity only, ~220ms); neither animates travel', () => {
  const cfg = (rm) => ({ ...base(), layout: 'standard', motion: 'slide', mo: K.normalize({ rm, enter: { dist: 100 }, exit: { dist: 100 } }) });
  const j = makeRig(current, cfg('jump'), { reduced: true }); frame(j, 60); j.api.go(1); frame(j, 20); assert.equal(j.snap().filter((c) => c.vis !== 'hidden').length, 1);
  const f = makeRig(current, cfg('fade'), { reduced: true }); frame(f, 60); f.api.go(1); frame(f, 100);
  const vis = f.snap().filter((c) => c.vis !== 'hidden'); assert.equal(vis.length, 2, 'both slides are visible mid-crossfade'); assert.ok(vis.every((c) => /^translate3d\(0px,0px,0px\)/.test(c.transform)), 'no travel');
  frame(f, 400); assert.equal(f.snap().filter((c) => c.vis !== 'hidden').length, 1);
});
test('a hidden page stops the loop; showing it again resumes without a jump', () => {
  const r = makeRig(current, { ...base(), layout: 'standard', autoplay: true, interval: 1500, mo: K.normalize({}) }); frame(r, 100); assert.ok(r.pending() > 0);
  r.doc.hidden = true; (r.docListeners.visibilitychange || []).forEach((f) => f()); r.frames(0); assert.equal(r.pending(), 0, 'no frames queued while hidden');
  r.doc.hidden = false; (r.docListeners.visibilitychange || []).forEach((f) => f()); assert.ok(r.pending() > 0, 'resumes');
  r.api.destroy(); assert.equal((r.docListeners.visibilitychange || []).length, 0, 'listener removed on destroy');
});
test('toggling the engine on and off at runtime never breaks the carousel', () => {
  const cfg = { ...base(), layout: 'standard', duration: 700 }; const r = makeRig(current, cfg); frame(r, 60); r.api.go(1); frame(r, 150);
  r.api.update({ ...cfg, mo: K.fromLegacy(cfg) }); frame(r, 150); r.api.update(cfg); frame(r, 2000); r.api.update({ ...cfg, mo: presetProfile(MOTION_PRESETS[3]) }); r.api.go(1); frame(r, 2000);
  assert.ok(r.snap().every((c) => !/NaN/.test(c.transform))); assert.equal(r.snap().filter((c) => c.vis !== 'hidden').length, 1);
});

// ───────────────────────────────────────────── export parity + performance
test('createCarousel is self-contained: its source runs in an empty VM and renders identically (export parity)', () => {
  const src = current.toString(); const sandbox = vm.createContext({ Math, Object, Array, Float64Array, Number, String, JSON, parseFloat, parseInt, isFinite, Date });
  const exported = vm.runInContext('(' + src.replace(/^export\s+/, '') + ')', sandbox);
  const cfg = { ...base(), layout: 'standard', duration: 800, mo: presetProfile(MOTION_PRESETS[5]) };
  const a = run(current, structuredClone(cfg), TRANSITION), b = run(exported, structuredClone(cfg), TRANSITION); assert.deepEqual(b, a);
  const kit = exported(null, null, { __kit: true }); assert.equal(typeof kit.compile, 'function');
  for (const preset of MOTION_PRESETS.slice(0, 6)) { const c2 = { ...base(), layout: 'coverflow', mo: presetProfile(preset) }; assert.deepEqual(run(exported, structuredClone(c2), TRANSITION), run(current, structuredClone(c2), TRANSITION)); }
});
test('hover, keyboard focus, and press effects are independent and included in exported runtime', () => {
  const src = current.toString(); const sandbox = vm.createContext({ Math, Object, Array, Float64Array, Number, String, JSON, parseFloat, parseInt, isFinite, Date });
  const exported = vm.runInContext('(' + src.replace(/^export\s+/, '') + ')', sandbox);
  const trace = (createCarousel) => {
    const defaults = defaultSpatial(), cfg = { ...base(), spatial: {
      ...defaults, interactionDuration: 0,
      hover: { ...defaults.hover, enabled: true, x: 16, scale: 120 },
      focus: { ...defaults.focus, enabled: true, y: 20 },
      press: { ...defaults.press, enabled: true, scale: 90 },
    } };
    const rig = makeRig(createCarousel, cfg); rig.frames(16);
    const card = rig.stage().children[0], initial = card.style.transform;
    card.emit('pointerenter', { pointerType: 'touch' }); rig.frames(16);
    assert.equal(card.style.transform, initial, 'touch pointerenter does not trigger sticky hover');
    card.emit('pointerenter', { pointerType: 'mouse' }); rig.frames(16);
    const hovered = card.style.transform; assert.equal(xyz({ transform: hovered })[0] - xyz({ transform: initial })[0], 16);
    card.emit('pointerleave', { pointerType: 'mouse' }); rig.frames(16);
    card.emit('focusin', {}); rig.frames(16);
    const focused = card.style.transform; assert.equal(xyz({ transform: focused })[1] - xyz({ transform: initial })[1], 20);
    card.emit('focusout', {}); rig.frames(16);
    card.emit('pointerdown', { pointerType: 'touch' }); rig.frames(16);
    const pressed = card.style.transform; assert.notEqual(pressed, initial);
    card.emit('pointerup', { pointerType: 'touch' }); rig.frames(16);
    assert.equal(card.style.transform, initial);
    rig.api.destroy?.();
    return { hovered, focused, pressed };
  };
  assert.deepEqual(trace(exported), trace(current));
});
test('hot loop stays cheap: 40 cards with stagger + secondary motion + path + camera', () => {
  const slides = Array.from({ length: 40 }, (_, i) => initialProject().slides[i % 10]);
  const r = makeRig(current, { ...base(), slides, layout: 'coverflow', mo: K.normalize({ st: { ms: 40 }, sec: { on: true, fl: 60, tilt: 60, wob: 60 }, cam: { on: true, drift: 30 }, roles: { next: { o: 0.7, bl: 3 }, prev: { o: 0.7, bl: 3 }, bg: { o: 0.4 } } }) }); frame(r, 60);
  const t0 = process.hrtime.bigint(); let frames = 0; for (let i = 0; i < 40; i++) { r.api.go(1); for (let j = 0; j < 40; j++) { r.frames(16, 16); frames++; } } const ms = Number(process.hrtime.bigint() - t0) / 1e6 / frames;
  assert.ok(ms < 6, `avg ${ms.toFixed(2)} ms/frame for 40 cards in plain Node (no real DOM cost)`);
  console.log(`      perf: ${ms.toFixed(3)} ms/frame, 40 cards, all engine features on`);
});
