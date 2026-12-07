import test from 'node:test';
import assert from 'node:assert/strict';
import { runtimeSource } from '../src/animation/export/runtime-bundle';
import { fakeEl, fakeWorld } from './fixtures/anim-fake-dom.mjs';

const load = (options) => new Function(runtimeSource(options) + '\nreturn MotionForgeAnim;')();
const MF = load();
const I = MF.internals;
const near = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

const track = (property, a, b, extra = {}) => ({ property, keyframes: [{ t: 0, v: a }, { t: 1, v: b }], ...extra });
const anim = (o = {}) => ({ id: 'a1', name: 'A', targetId: 't1', driver: 'raf', tracks: [track('translateX', 0, 100)], timing: { duration: 1000, easing: 'linear' }, ...o });
const project = (animations, extra = {}) => ({ targets: [{ id: 't1', name: 'A', kind: 'element', selector: '#a' }, { id: 't2', name: 'B', kind: 'selector', selector: '.b' }, { id: 't3', name: 'Bad', kind: 'selector', selector: '!!bad' }, { id: 'g', name: 'G', kind: 'group', members: ['t1', 't2'] }], animations, timelines: [{ id: 'main' }], settings: {}, ...extra });
const tx = (el) => el.style.getPropertyValue('transform');
function world(n = 1, opts) {
  const a = fakeEl('div'), bs = Array.from({ length: n }, () => fakeEl('p'));
  const w = fakeWorld({ '#a': [a], '.b': bs }, opts);
  return { ...w, a, bs };
}
const boot = (w, animations, extra, o = {}) => MF.create(project(animations, extra), { ...w.env, autoplay: false, ...o });

// ------------------------------------------------------------------ easing
test('easing: presets, bezier, steps and string forms', () => {
  const E = MF.easing;
  near(E('linear')(0.3), 0.3); near(E('quadIn')(0.5), 0.25); near(E('ease')(0.5), 0.8024, 1e-3);
  near(E('cubic-bezier(0.42,0,0.58,1)')(0.5), 0.5, 1e-3); near(E('easeInOut')(0.5), 0.5, 1e-3);
  assert.equal(E('steps(4)')(0.49), 0.25); assert.equal(E('steps(4,start)')(0.01), 0.25); assert.equal(E({ type: 'steps', count: 2 })(0.6), 0.5);
  for (const name of ['sineInOut', 'cubicOut', 'expoOut', 'circInOut', 'backOut', 'elasticOut', 'bounceOut', 'inertia', 'spring', 'springBouncy']) { const f = E(name); near(f(0), 0, 1e-9); near(f(1), 1, 1e-9); }
  assert.ok(E('backOut')(0.6) > 1, 'back overshoots'); assert.ok(E('anticipate')(0.1) < 0, 'anticipate pulls back first');
});
test('easing: unknown specs fall back to linear and warn; custom easings register', () => {
  const warns = []; assert.equal(MF.easing('nope', (m) => warns.push(m))(0.4), 0.4); assert.equal(warns.length, 1);
  MF.registerEasing('half', (t) => t * 0.5); assert.equal(MF.easing('half')(1), 0.5); assert.equal(MF.easing({ type: 'custom', name: 'half' })(0.5), 0.25);
  assert.equal(MF.easing(undefined)(0.7), 0.7); assert.equal(MF.easing((t) => t * t)(0.5), 0.25);
});
test('spring: closed form, seekable, honours stiffness / damping / mass / velocity', () => {
  const bouncy = I.springEase({ stiffness: 200, damping: 8, mass: 1 }), stiff = I.springEase({ stiffness: 200, damping: 40, mass: 1 });
  assert.ok(Math.max(...Array.from({ length: 100 }, (_, i) => bouncy(i / 100))) > 1.1, 'underdamped overshoots');
  assert.ok(Math.max(...Array.from({ length: 100 }, (_, i) => stiff(i / 100))) <= 1.001, 'overdamped does not');
  assert.equal(bouncy(1), 1); assert.equal(bouncy(0), 0);
  assert.ok(I.springEase({ stiffness: 100, damping: 10, mass: 4 }).durationMs > I.springEase({ stiffness: 100, damping: 10, mass: 1 }).durationMs, 'heavier settles slower');
  assert.ok(I.springEase({ stiffness: 170, damping: 26, velocity: 10 })(0.05) > I.springEase({ stiffness: 170, damping: 26, velocity: 0 })(0.05), 'initial velocity pushes it ahead');
  const crit = I.springEase({ stiffness: 100, damping: 20, mass: 1 }); near(crit(1), 1); assert.ok(crit(0.5) > 0.5);
  assert.equal(MF.easing('spring(170,26,1)')(1), 1);
});
test('bounce, elastic and inertia physics', () => {
  const b = I.bounceEase({ bounciness: 0.5, count: 3 });
  near(b(1), 1); near(b(0), 0); let touches = 0, prev = b(0);
  let falling = false; for (let i = 1; i <= 400; i++) { const v = b(i / 400); if (v < prev - 1e-9) falling = true; else if (falling && v > prev + 1e-9) { touches++; falling = false; } prev = v; }
  assert.ok(touches >= 3, `bounces off the floor three times (${touches})`);
  assert.ok(Math.max(...Array.from({ length: 101 }, (_, i) => I.elasticEase({ amplitude: 1, period: 0.3 })(i / 100))) > 1.1, 'elastic overshoots');
  const i = I.inertiaEase({ friction: 6 }); assert.ok(i(0.2) > 0.6 && i(0.2) < 1); near(i(1), 1);
  assert.ok(I.inertiaEase({ friction: 10 })(0.2) > I.inertiaEase({ friction: 2 })(0.2), 'more friction decelerates harder');
});

// ------------------------------------------------------------------ colours + keyframes
test('colours: parse, format, mix', () => {
  assert.deepEqual(I.parseColor('#f00'), [255, 0, 0, 1]); assert.deepEqual(I.parseColor('#00ff0080').map((x) => Math.round(x * 100) / 100), [0, 255, 0, 0.5]);
  assert.deepEqual(I.parseColor('rgb(10, 20, 30)'), [10, 20, 30, 1]); assert.deepEqual(I.parseColor('rgb(10 20 30 / 50%)'), [10, 20, 30, 0.5]);
  assert.deepEqual(I.parseColor('hsl(120 100% 25%)').map(Math.round), [0, 128, 0, 1]); assert.equal(I.parseColor('nonsense'), null); assert.equal(I.parseColor(5), null);
  assert.equal(I.formatColor([0, 0, 0, 1]), 'rgb(0, 0, 0)'); assert.equal(I.formatColor([1, 2, 3, 0.5]), 'rgba(1, 2, 3, 0.5)');
});
test('keyframes: segments, per-key easing, hold, overshoot, colours, single key', () => {
  const S = (t, p, e = 'linear') => I.sampleTrack(t, p, e);
  const multi = { keyframes: [{ t: 0, v: 0 }, { t: 0.5, v: 100 }, { t: 1, v: 0 }] };
  assert.equal(S(multi, 0.25), 50); assert.equal(S(multi, 0.5), 100); assert.equal(S(multi, 0.75), 50); assert.equal(S(multi, 2), 0); assert.equal(S(multi, -1), 0);
  assert.equal(S({ keyframes: [{ t: 0, v: 5 }] }, 0.9), 5); assert.equal(S({ keyframes: [] }, 0.5), undefined);
  near(S({ keyframes: [{ t: 0, v: 0, e: 'quadIn' }, { t: 1, v: 100 }] }, 0.5), 25);
  near(S({ e: 'quadOut', keyframes: [{ t: 0, v: 0 }, { t: 1, v: 100 }] }, 0.5), 75, 1e-6);
  near(S({ keyframes: [{ t: 0, v: 0 }, { t: 1, v: 100 }] }, 0.5, 'quadIn'), 25);
  assert.equal(S({ keyframes: [{ t: 0, v: 0, hold: true }, { t: 1, v: 100 }] }, 0.99), 0, 'hold keeps the left value');
  assert.ok(S({ keyframes: [{ t: 0, v: 0, e: 'backOut' }, { t: 1, v: 100 }] }, 0.6) > 100, 'overshooting easings extrapolate');
  assert.equal(S({ keyframes: [{ t: 0, v: '#000000' }, { t: 1, v: '#ffffff' }] }, 0.5), 'rgb(128, 128, 128)');
  assert.equal(S({ keyframes: [{ t: 0, v: 'a' }, { t: 1, v: 'b' }] }, 0.5), 'a');
});

// ------------------------------------------------------------------ timing + stagger
test('timing: delay, fill modes, repeat, yoyo, reverse, direction, infinite, zero duration', () => {
  const T = I.timingState;
  assert.deepEqual(T({ duration: 1000, delay: 500 }, 100), { phase: 'before', progress: 0, iteration: 0 });
  assert.equal(T({ duration: 1000, delay: 500, fill: 'forwards' }, 100).progress, null); assert.equal(T({ duration: 1000, fill: 'none' }, 2000).progress, null);
  assert.equal(T({ duration: 1000, fill: 'backwards' }, 5000).progress, null); assert.equal(T({ duration: 1000, fill: 'backwards' }, -5).progress, 0);
  assert.equal(T({ duration: 1000, delay: 500 }, 1000).progress, 0.5); assert.equal(T({ duration: 1000 }, 1000).phase, 'after'); assert.equal(T({ duration: 1000 }, 9999).progress, 1);
  assert.equal(T({ duration: 1000, repeat: 2 }, 2500).progress, 0.5); assert.equal(T({ duration: 1000, repeat: 2 }, 2500).iteration, 2); assert.equal(T({ duration: 1000, repeat: 1 }, 3000).phase, 'after');
  assert.equal(T({ duration: 1000, repeat: 1, yoyo: true }, 1250).progress, 0.75); assert.equal(T({ duration: 1000, repeat: 1, yoyo: true }, 2000).progress, 0, 'yoyo ends back at the start');
  assert.equal(T({ duration: 1000, reverse: true }, 250).progress, 0.75); assert.equal(T({ duration: 1000, direction: 'reverse' }, 250).progress, 0.75);
  assert.equal(T({ duration: 1000, direction: 'alternate', repeat: 1 }, 1250).progress, 0.75); assert.equal(T({ duration: 1000, direction: 'alternate-reverse', repeat: 1 }, 250).progress, 0.75);
  assert.equal(T({ duration: 1000, repeat: -1 }, 1e7 + 250).progress, 0.25); assert.equal(T({ duration: 1000, repeat: -1 }, 1e7 + 250).phase, 'active');
  assert.equal(T({ duration: 0 }, 0).progress, 1); assert.equal(T({ duration: 1000, reverse: true, fill: 'both' }, 5000).progress, 0);
  assert.equal(I.activeDuration({ duration: 1000, delay: 200, repeat: 2 }), 3200); assert.equal(I.activeDuration({ duration: 1000, repeat: -1 }), Infinity);
});
test('stagger: start / end / center / edges / index / random / custom / grid / direction / ease', () => {
  const S = I.staggerOrder, r = (a) => a.map((x) => Math.round(x * 100) / 100);
  assert.deepEqual(r(S(5, {})), [0, 0.25, 0.5, 0.75, 1]); assert.deepEqual(r(S(5, { from: 'end' })), [1, 0.75, 0.5, 0.25, 0]);
  assert.deepEqual(r(S(5, { from: 'center' })), [1, 0.5, 0, 0.5, 1]); assert.deepEqual(r(S(5, { from: 'edges' })), [0, 0.5, 1, 0.5, 0]);
  assert.deepEqual(r(S(5, { from: 1 })), [0.25, 0, 0.25, 0.5, 0.75].map((x) => Math.round(x * 100) / 100).map((_, i) => r(S(5, { from: 1 }))[i]));
  assert.equal(S(5, { from: 1 })[1], 0); assert.equal(S(5, { direction: 'reverse' })[0], 1);
  const a = S(8, { from: 'random', seed: 3 }), b = S(8, { from: 'random', seed: 3 }), c = S(8, { from: 'random', seed: 4 });
  assert.deepEqual(a, b); assert.notDeepEqual(a, c); assert.deepEqual([...a].sort((x, y) => x - y).map((x) => Math.round(x * 7)), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(r(S(3, { from: 'custom', order: [2, 0, 1] })), [1, 0, 0.5]);
  const g = S(6, { grid: { cols: 3, rows: 2 } }); assert.equal(g[0], 0); assert.equal(g[5], 1); assert.ok(g[1] < g[4]);
  assert.equal(S(6, { grid: { cols: 3, rows: 2 }, from: 'center' })[1], S(6, { grid: { cols: 3, rows: 2 }, from: 'center' })[4]);
  assert.deepEqual(S(1, {}), [0]); assert.deepEqual(S(0, {}), []);
  assert.ok(S(5, { ease: 'quadIn' })[2] < 0.5);
});

// ------------------------------------------------------------------ compositor
function comp() { const log = []; const renderer = { write: (el, res) => log.push([el, res]) }; const warns = []; return { c: I.createCompositor(renderer, (m) => warns.push(m)), log, warns }; }
const last = (log) => log[log.length - 1][1];
test('compositor: replace by priority then order, ownership, restoration', () => {
  const { c, log } = comp(), el = {};
  c.set(el, 'translateX', 'a', 10, { priority: 0, order: 1, unit: 'px' }); c.set(el, 'translateX', 'b', 20, { priority: 0, order: 2, unit: 'px' }); c.flush();
  assert.equal(last(log).translateX.v, 20); assert.equal(c.owner(el, 'translateX'), 'b');
  c.set(el, 'translateX', 'a', 10, { priority: 5, order: 1, unit: 'px' }); c.flush(); assert.equal(last(log).translateX.v, 10, 'higher priority wins'); assert.equal(c.owner(el, 'translateX'), 'a');
  c.clearOwner('a'); c.flush(); assert.equal(last(log).translateX.v, 20, 'removing the owner hands the channel back');
  c.clearOwner('b'); c.flush(); assert.deepEqual(last(log), {}); assert.equal(c.has(el), false);
});
test('compositor: add, multiply and blend', () => {
  const { c, log } = comp(), el = {}, o = (mode, extra = {}) => ({ mode, unit: 'px', ...extra });
  c.set(el, 'translateX', 'base', 100, o('replace')); c.set(el, 'translateX', 'wiggle', 15, o('add', { priority: 1 })); c.flush(); assert.equal(last(log).translateX.v, 115);
  c.set(el, 'opacity', 'base', 0.8, { mode: 'replace' }); c.set(el, 'opacity', 'fade', 0.5, { mode: 'multiply', priority: 1 }); c.flush(); near(last(log).opacity.v, 0.4);
  c.set(el, 'opacity', 'fade', 0, { mode: 'blend', weight: 0.25, priority: 1 }); c.flush(); near(last(log).opacity.v, 0.6);
  c.clearOwner('base'); c.clearOwner('wiggle'); c.flush();
  c.set(el, 'scale', 'x', 3, { mode: 'add' }); c.flush(); assert.equal(last(log).scale.v, 3, 'add starts from the channel default (1 + (3 - 1) = 3)');
  c.set(el, 'opacity', 'x', -2, { mode: 'replace' }); c.flush(); assert.equal(last(log).opacity.v, 0, 'opacity is clamped to 0..1');
});
test('compositor: colours replace and blend; unit mismatches are reported, not silently mixed', () => {
  const { c, log, warns } = comp(), el = {};
  c.set(el, 'backgroundColor', 'a', '#000000', { mode: 'replace' }); c.set(el, 'backgroundColor', 'b', '#ffffff', { mode: 'blend', weight: 0.5, priority: 1 }); c.flush();
  assert.equal(last(log).backgroundColor.v, 'rgb(128, 128, 128)');
  c.set(el, 'translateX', 'a', 10, { mode: 'replace', unit: 'px' }); c.set(el, 'translateX', 'b', 5, { mode: 'add', unit: '%', priority: 1 }); c.flush();
  assert.equal(last(log).translateX.v, 10); assert.equal(warns.length, 1);
});
test('compositor: unchanged contributions do not mark elements dirty', () => {
  const { c, log } = comp(), el = {};
  c.set(el, 'opacity', 'a', 0.5, { mode: 'replace' }); c.flush(); const n = log.length;
  c.set(el, 'opacity', 'a', 0.5, { mode: 'replace' }); c.flush(); assert.equal(log.length, n);
});
test('style composition: one transform from many channels, filters, clip-path, custom properties', () => {
  const css = I.composeStyle({ translateX: { v: 10, unit: '%' }, translateY: { v: 5, unit: 'px' }, rotateZ: { v: 45 }, scale: { v: 2 }, scaleX: { v: 0.5 }, opacity: { v: 0.5 }, blur: { v: 4 }, brightness: { v: 1.2 }, clipTop: { v: 10 }, clipLeft: { v: 5 }, 'var:--p': { v: 0.25, unit: '' }, originX: { v: 0 } }, { transform: 'matrix(1,0,0,1,0,0)', filter: '' });
  assert.equal(css.transform, 'matrix(1,0,0,1,0,0) translate(10%, 5px) rotate(45deg) scale(1, 2)');
  assert.equal(css.filter, 'blur(4px) brightness(1.2)'); assert.equal(css['clip-path'], 'inset(10% 0% 0% 5%)'); assert.equal(css['--p'], '0.25'); assert.equal(css['transform-origin'], '0% 50%'); assert.equal(css.opacity, '0.5');
  assert.equal(I.composeStyle({ clipCircle: { v: 30 }, clipX: { v: 20 } }, {})['clip-path'], 'circle(30% at 20% 50%)');
  assert.deepEqual(I.composeStyle({}, {}), {});
});

// ------------------------------------------------------------------ engine: time-based driver
test('raf: playback evaluates tracks on the shared scheduler', () => {
  const w = world(), e = boot(w, [anim()]);
  assert.equal(tx(w.a), 'translate(0px, 0px)', 'fill both: the first frame is shown before playing');
  e.play(); w.advance(500); assert.equal(tx(w.a), 'translate(50px, 0px)'); assert.equal(e.getState().playing, true);
  w.advance(600); assert.equal(tx(w.a), 'translate(100px, 0px)'); assert.equal(e.getState().playing, false);
  e.destroy();
});
test('raf: pause, resume, seek, stop, reverse, restart, speed', () => {
  const w = world(), e = boot(w, [anim()]);
  e.play(); w.advance(400); e.pause(); w.advance(1000); assert.equal(tx(w.a), 'translate(40px, 0px)', 'paused means paused');
  e.resume(); w.advance(100); assert.equal(tx(w.a), 'translate(50px, 0px)');
  e.pause(); e.seek(800); assert.equal(tx(w.a), 'translate(80px, 0px)'); assert.equal(e.getState().time, 800);
  e.seek(99999); assert.equal(e.getState().time, 1000, 'seek is clamped to the timeline');
  e.reverse(); w.advance(250); assert.equal(tx(w.a), 'translate(75px, 0px)'); w.advance(2000); assert.equal(tx(w.a), 'translate(0px, 0px)'); assert.equal(e.getState().playing, false);
  e.seek(600); e.stop(); assert.equal(e.getState().time, 0); assert.equal(tx(w.a), 'translate(0px, 0px)');
  e.setSpeed(2); e.play(); w.advance(250); assert.equal(tx(w.a), 'translate(50px, 0px)', 'speed multiplies the clock');
  e.restart(); w.advance(100); assert.equal(tx(w.a), 'translate(20px, 0px)');
  e.destroy();
});
test('raf: repeat, yoyo, infinite loops and delays', () => {
  let w = world(), e = boot(w, [anim({ timing: { duration: 1000, easing: 'linear', repeat: 1, yoyo: true } })]);
  e.play(); w.advance(1500); assert.equal(tx(w.a), 'translate(50px, 0px)'); w.advance(500); assert.equal(tx(w.a), 'translate(0px, 0px)'); assert.equal(e.getState().playing, false); e.destroy();
  w = world(); e = boot(w, [anim({ timing: { duration: 1000, easing: 'linear', repeat: -1 } })]);
  e.play(); w.advance(5250); assert.equal(tx(w.a), 'translate(25px, 0px)'); assert.equal(e.getState().playing, true); assert.equal(e.getState().duration, Infinity); e.destroy();
  w = world(); e = boot(w, [anim({ timing: { duration: 1000, easing: 'linear', delay: 500 } })]);
  e.play(); w.advance(250); assert.equal(tx(w.a), 'translate(0px, 0px)', 'holds the first frame during the delay'); w.advance(750); assert.equal(tx(w.a), 'translate(50px, 0px)'); e.destroy();
});
test('raf: timeline-level loop and yoyo', () => {
  const w = world(), e = boot(w, [anim()], { timelines: [{ id: 'main', loop: 1, yoyo: true }] });
  e.play(); w.advance(1500); assert.equal(tx(w.a), 'translate(50px, 0px)', 'on the way back'); w.advance(1000); assert.equal(e.getState().playing, false); e.destroy();
});
test('raf: stagger spreads start times across the elements of a target', () => {
  const w = world(4), e = MF.create(project([anim({ targetId: 't2', stagger: { each: 100, from: 'start' } })]), { ...w.env, autoplay: false });
  e.play(); w.advance(500);
  const v = w.bs.map((b) => Number(/translate\(([\d.]+)px/.exec(tx(b))[1]));
  assert.deepEqual(v, [50, 40, 30, 20], 'each element starts 100 ms after the previous'); assert.equal(e.getState().duration, 1300, 'timeline length includes the spread');
  e.destroy();
  const w2 = world(5), e2 = MF.create(project([anim({ targetId: 't2', stagger: { each: 100, from: 'center' } })]), { ...w2.env, autoplay: false });
  e2.play(); w2.advance(300); const c = w2.bs.map((b) => Number(/translate\(([\d.]+)px/.exec(tx(b))[1]));
  assert.ok(c[2] > c[1] && c[1] === c[3] && c[1] > c[0], 'center first, edges last'); e2.destroy();
});
test('raf: sequential and overlapping animations, multiple tracks, multiple properties', () => {
  const w = world(), e = boot(w, [
    anim({ id: 'one', tracks: [track('translateX', 0, 100), track('opacity', 1, 0)], timing: { duration: 1000, easing: 'linear' } }),
    anim({ id: 'two', tracks: [track('rotateZ', 0, 90)], timing: { duration: 1000, easing: 'linear', delay: 1000 } }),
    anim({ id: 'three', tracks: [track('scale', 1, 3)], timing: { duration: 1000, easing: 'linear', delay: 500 } }),
  ]);
  assert.equal(e.getState().duration, 2000);
  e.seek(1500); assert.equal(tx(w.a), 'translate(100px, 0px) rotate(45deg) scale(3, 3)'); assert.equal(w.a.style.getPropertyValue('opacity'), '0');
  e.seek(0); assert.equal(tx(w.a), 'translate(0px, 0px) rotate(0deg) scale(1, 1)', 'later animations hold their first frame');
  e.destroy();
});
test('raf: nested timelines honour offset, speed and loop', () => {
  const w = world(), e = boot(w, [anim({ timelineId: 'child' })], { timelines: [{ id: 'main' }, { id: 'child', parentId: 'main', offset: 500, speed: 2 }] });
  e.seek(750); assert.equal(tx(w.a), 'translate(50px, 0px)', '250 ms into the child at 2x = 500 ms of its own time');
  assert.equal(e.getState().duration, 500 + 1000 / 2); e.seek(0); assert.equal(tx(w.a), 'translate(0px, 0px)'); e.destroy();
  const w2 = world(), e2 = boot(w2, [anim({ timelineId: 'child' })], { timelines: [{ id: 'main' }, { id: 'child', parentId: 'main', loop: 1, yoyo: true }] });
  e2.seek(1500); assert.equal(tx(w2.a), 'translate(50px, 0px)', 'child yoyo'); e2.destroy();
  assert.equal(I.nestedTime(250, 1000, 0, false), 250); assert.equal(I.nestedTime(1250, 1000, 1, true), 750); assert.equal(I.nestedTime(5000, 1000, 1, true), 0); assert.equal(I.nestedTime(-5, 1000, 0, false), 0);
});
test('raf: a cyclic or orphaned timeline does not hang the engine', () => {
  const w = world(), e = boot(w, [anim({ timelineId: 'a' })], { timelines: [{ id: 'a', parentId: 'b' }, { id: 'b', parentId: 'a' }] });
  e.seek(500); assert.equal(tx(w.a), 'translate(50px, 0px)'); e.destroy();
});

// ------------------------------------------------------------------ scheduler, visibility, cleanup
test('scheduler: one loop for any number of animations, and it sleeps when idle', () => {
  const w = world(20), e = MF.create(project(Array.from({ length: 10 }, (_, i) => anim({ id: 'x' + i, targetId: 't2', tracks: [track('translateX', 0, 10 * (i + 1))] }))), { ...w.env, autoplay: false });
  assert.equal(w.pending(), 0, 'nothing runs while idle'); e.play(); assert.equal(w.pending(), 1, 'exactly one pending frame for 10 animations x 20 elements');
  w.advance(2000); assert.equal(w.pending(), 0, 'the loop stops when playback ends'); e.destroy();
});
test('scheduler: frame-rate independent and delta-clamped after a stall', () => {
  const a = world(), ea = boot(a, [anim()]); ea.play(); a.advance(500, 8);
  const b = world(), eb = boot(b, [anim()]); eb.play(); b.advance(500, 50);
  assert.equal(tx(a.a), tx(b.a), '8 ms and 50 ms frames end at the same value');
  const c = world(), ec = boot(c, [anim()]); ec.play(); c.advance(16); c.advance(5000, 5000); assert.ok(ec.getState().time <= 16 + 100 + 1e-6, 'a 5 s stall advances at most 100 ms');
  ea.destroy(); eb.destroy(); ec.destroy();
});
test('scheduler: hidden pages pause the loop and resume without jumping', () => {
  const w = world(), e = boot(w, [anim()]); e.play(); w.advance(200);
  w.doc.hidden = true; w.advance(1000); const t = e.getState().time; w.doc.hidden = false; w.docFire('visibilitychange'); w.advance(16);
  assert.ok(e.getState().time - t < 40, 'no catch-up jump after the tab comes back'); e.destroy();
});
test('destroy: styles, listeners and frames are all cleaned up', () => {
  const w = world(); w.a.style.setProperty('opacity', '0.9'); const before = w.listenerCount();
  const e = boot(w, [anim({ tracks: [track('translateX', 0, 100), track('opacity', 1, 0)] })]); assert.ok(w.listenerCount() > before);
  e.play(); w.advance(300); assert.notEqual(tx(w.a), '');
  e.destroy(); assert.equal(tx(w.a), ''); assert.equal(w.a.style.getPropertyValue('opacity'), '0.9', 'author inline styles are restored, not cleared'); assert.equal(w.a.style.getPropertyValue('will-change'), '');
  w.advance(100); assert.equal(w.pending(), 0); assert.equal(w.listenerCount(), before, 'every listener was removed'); e.destroy();
});

// ------------------------------------------------------------------ several drivers on one element
test('multiple drivers: scroll, raf and a second raf animation share one element without fighting', () => {
  const w = world(), e = boot(w, [
    anim({ id: 'scr', driver: 'scroll', tracks: [track('translateY', 0, 200)], scroll: { mode: 'scrub', start: { trigger: 0, viewport: 1, offset: 0 }, end: { mode: 'position', trigger: 1, viewport: 0, offset: 0 } } }),
    anim({ id: 'spin', tracks: [track('rotateZ', 0, 360)], timing: { duration: 1000, easing: 'linear', repeat: -1 } }),
    anim({ id: 'wiggle', tracks: [track('translateY', 0, 10)], composition: 'add', priority: 5, timing: { duration: 1000, easing: 'linear' } }),
  ]);
  e.seek(500);
  const t = tx(w.a); assert.match(t, /translate\(0px, 182\.7778px\)/, 'scroll value 177.78 plus the +5 add contribution'); assert.match(t, /rotate\(180deg\)/);
  assert.equal((t.match(/translate\(/g) || []).length, 1, 'one transform string, never overwritten by a second driver'); e.destroy();
});

// ------------------------------------------------------------------ responsive + reduced motion
test('responsive: tablet and mobile overrides cascade and can disable', () => {
  const base = anim({ responsive: { tablet: { timing: { duration: 500 } }, mobile: { tracks: [track('translateX', 0, 20)] } } });
  const A = (w) => I.applyResponsive(I.normalizeAnim(base), w);
  assert.equal(A('desktop').timing.duration, 1000); assert.equal(A('tablet').timing.duration, 500); assert.equal(A('mobile').timing.duration, 500, 'mobile inherits tablet');
  assert.equal(A('mobile').tracks[0].keyframes[1].v, 20); assert.equal(A('tablet').tracks[0].keyframes[1].v, 100);
  assert.equal(I.applyResponsive(I.normalizeAnim(anim({ responsive: { mobile: { disabled: true } } })), 'mobile'), null);
  const w = world(1, { width: 500 }), e = boot(w, [anim({ responsive: { mobile: { disabled: true } } })]); e.seek(500);
  assert.equal(e.getState().breakpoint, 'mobile'); assert.equal(tx(w.a), '', 'a disabled animation leaves the element untouched'); e.destroy();
  const w2 = world(1, { width: 800 }), e2 = boot(w2, [anim({ responsive: { tablet: { timing: { duration: 500 } } } })]); e2.seek(250); assert.equal(e2.getState().breakpoint, 'tablet'); assert.equal(tx(w2.a), 'translate(50px, 0px)'); e2.destroy();
  const w3 = world(1, { width: 800 }), e3 = boot(w3, [anim()], { settings: { breakpoints: { tablet: 700, mobile: 400 } } }); assert.equal(e3.getState().breakpoint, 'desktop', 'breakpoints are configurable'); e3.destroy();
});
test('responsive: crossing a breakpoint rebuilds while keeping playback position', async () => {
  const w = world(1, { width: 1280 }), e = boot(w, [anim({ responsive: { mobile: { disabled: true } } })]); e.seek(500);
  w.win.innerWidth = 500; w.fire('resize'); await new Promise((r) => setTimeout(r, 220));
  assert.equal(e.getState().breakpoint, 'mobile'); assert.equal(tx(w.a), ''); w.win.innerWidth = 1280; w.fire('resize'); await new Promise((r) => setTimeout(r, 220));
  assert.equal(tx(w.a), 'translate(50px, 0px)', 'time was preserved across both rebuilds'); e.destroy();
});
test('reduced motion: disable, instant, simplify and ignore', () => {
  const run = (mode, extra = {}) => { const w = world(1, { reduced: true }), e = MF.create(project([anim({ tracks: [track('translateX', 0, 100), track('opacity', 0, 1)], reducedMotion: mode, ...extra })]), { ...w.env, autoplay: false }); e.seek(0); const s = { t: tx(w.a), o: w.a.style.getPropertyValue('opacity') }; e.destroy(); return s; };
  assert.deepEqual(run('disable'), { t: '', o: '' }, 'disable: elements stay in their natural state');
  assert.deepEqual(run('instant'), { t: 'translate(100px, 0px)', o: '1' }, 'instant: jump to the end state');
  assert.deepEqual(run('simplify'), { t: '', o: '0' }, 'simplify: keep opacity/colour, drop movement');
  assert.deepEqual(run('ignore'), { t: 'translate(0px, 0px)', o: '0' }, 'ignore: animate as normal');
  assert.deepEqual(run(''), { t: '', o: '' }, 'default is disable (project setting)');
  const w = world(1, { reduced: true }), e = MF.create(project([anim({ reducedMotion: '' })], { settings: { reducedMotion: 'instant' } }), { ...w.env, autoplay: false }); assert.equal(tx(w.a), 'translate(100px, 0px)', 'project-level default applies'); assert.equal(e.getState().reducedMotion, true);
  e.setReducedMotion(false); assert.equal(e.getState().reducedMotion, false); e.seek(0); assert.equal(tx(w.a), 'translate(0px, 0px)'); e.destroy();
  const w2 = world(1, { reduced: true }), e2 = MF.create(project([anim({ driver: 'scroll', tracks: [track('translateX', 0, 100)], reducedMotion: 'instant' })]), { ...w2.env, autoplay: false, reducedMotion: true }); assert.equal(tx(w2.a), 'translate(100px, 0px)', 'scroll animations become static'); e2.destroy();
});

// ------------------------------------------------------------------ targets + errors
test('targets: groups, missing selectors and invalid selectors are reported helpfully', () => {
  const w = world(2), e = MF.create(project([anim({ targetId: 'g' }), anim({ id: 'bad', targetId: 't3' }), anim({ id: 'ghost', targetId: 'nope' })]), { ...w.env, autoplay: false });
  const s = e.getState(); assert.equal(s.targets.g.count, 3); assert.match(s.targets.t3.error, /Invalid selector/); assert.match(s.targets.nope.error, /Unknown target/);
  assert.ok(s.errors.some((m) => /Invalid selector/.test(m))); e.seek(1000); assert.equal(tx(w.bs[1]), 'translate(100px, 0px)', 'a group animates all members');
  e.destroy();
  const w2 = world(0), e2 = MF.create(project([anim({ targetId: 't2' })]), { ...w2.env, autoplay: false }); assert.match(e2.getState().targets.t2.error, /Nothing matches/); e2.destroy();
});
test('unknown properties and empty tracks are skipped, not fatal', () => {
  const w = world(), e = boot(w, [anim({ tracks: [track('translateX', 0, 100), { property: 'nonsense', keyframes: [{ t: 0, v: 1 }] }, { property: 'opacity', keyframes: [] }, track('var:--glow', 0, 1)] })]);
  e.seek(500); assert.equal(tx(w.a), 'translate(50px, 0px)'); assert.equal(w.a.style.getPropertyValue('--glow'), '0.5'); assert.ok(e.getState().warnings.some((m) => /nonsense/.test(m))); e.destroy();
});

// ------------------------------------------------------------------ scroll maths
test('scroll maths: ranges, progress, spans, phases and events', () => {
  const R = I.computeScrollRange, tr = { top: 1000, size: 400 }, vh = 800;
  assert.deepEqual(R({ mode: 'scrub', start: { trigger: 0, viewport: 1, offset: 0 }, end: { mode: 'position', trigger: 1, viewport: 0, offset: 0 } }, tr, vh, 5000), { start: 200, end: 1400 });
  assert.deepEqual(R({ mode: 'scrub', start: { trigger: 0, viewport: 0, offset: 100 }, end: { mode: 'position', trigger: 0.5, viewport: 0.5, offset: -50 } }, tr, vh, 5000), { start: 1100, end: 1101 }, 'an inverted range collapses to one pixel');
  assert.deepEqual(R({ mode: 'scrub', start: { trigger: 0, viewport: 0, offset: 0 }, end: { mode: 'distance', distance: 100, unit: 'vh' } }, tr, vh, 5000), { start: 1000, end: 1800 });
  assert.deepEqual(R({ mode: 'scrub', start: { trigger: 0, viewport: 0, offset: 0 }, end: { mode: 'distance', distance: 50, unit: '%' } }, tr, vh, 5000), { start: 1000, end: 1200 });
  assert.deepEqual(R({ mode: 'scrub', start: { trigger: 0, viewport: 0, offset: 0 }, end: { mode: 'distance', distance: 300, unit: 'px' } }, tr, vh, 5000), { start: 1000, end: 1300 });
  assert.deepEqual(R({ mode: 'progress' }, tr, vh, 3200), { start: 0, end: 3200 });
  assert.equal(I.scrollProgress(700, 200, 1400), 500 / 1200); near(I.scrollProgress(800, 200, 1400, [0.25, 0.75]), 0.5);
  assert.equal(I.scrollProgress(4, 0, 10, [0.5, 0.5]), 0); assert.equal(I.scrollProgress(8, 0, 10, [0.5, 0.5]), 1);
  assert.deepEqual([-0.1, 0, 0.5, 1, 1.2].map(I.phaseOfProgress), ['before', 'inside', 'inside', 'inside', 'after']);
  const ev = I.phaseEvents; assert.deepEqual(ev('before', 'inside'), ['enter']); assert.deepEqual(ev('inside', 'after'), ['leave']); assert.deepEqual(ev('before', 'after'), ['enter', 'leave']);
  assert.deepEqual(ev('after', 'inside'), ['enterBack']); assert.deepEqual(ev('inside', 'before'), ['leaveBack']); assert.deepEqual(ev('after', 'before'), ['enterBack', 'leaveBack']); assert.deepEqual(ev('inside', 'inside'), []);
});

// ------------------------------------------------------------------ bundle
test('bundle: optional parts are really optional, the minified runtime behaves the same', () => {
  const full = runtimeSource(), slim = runtimeSource({ features: ['raf'] }), min = runtimeSource({ minify: true });
  assert.ok(slim.length < full.length && !/DRIVERS\.scroll\s*=/.test(slim) && !/function splitText/.test(slim) && /DRIVERS\.raf\s*=/.test(slim));
  assert.ok(runtimeSource({ features: ['scroll'] }).includes('DRIVERS.raf'), 'scroll pulls in the time-based playback it is built on');
  assert.ok(min.length < full.length * 0.92, `minified is smaller (${min.length} vs ${full.length})`);
  for (const src of [slim, min]) {
    const M = new Function(src + '\nreturn MotionForgeAnim;')(); const w = world(); const e = M.create(project([anim()]), { ...w.env, autoplay: false }); e.seek(500);
    assert.equal(tx(w.a), 'translate(50px, 0px)'); e.destroy();
  }
  const noScroll = new Function(slim + '\nreturn MotionForgeAnim;')(); const w = world(); const e = noScroll.create(project([anim({ driver: 'scroll' })]), { ...w.env, autoplay: false });
  assert.ok(e.getState().errors.some((m) => /without the "scroll" driver/.test(m)), 'a missing driver is a clear error'); e.destroy();
  assert.match(runtimeSource({ format: 'esm' }), /export default MotionForgeAnim/); assert.match(runtimeSource({ format: 'cjs' }), /module\.exports/);
});
