// Backwards compatibility: a project WITHOUT a `mo` profile must render exactly as the original runtime did.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCarousel as legacy } from './fixtures/legacy-runtime.ts';
import { createCarousel as current } from '../src/lib/runtime.ts';
import { initialProject, MOTIONS, LAYOUTS, FORMATIONS, defaultFx, defaultSpatial } from '../src/lib/model.ts';
import { makeRig, run, TRANSITION } from './scenarios.mjs';

const base = () => ({ ...initialProject(), slides: initialProject().slides.slice(0, 8) });
const same = (cfg, script, opts, label) => {
  const a = run(legacy, structuredClone(cfg), script, opts), b = run(current, structuredClone(cfg), script, opts);
  assert.equal(a.length, b.length, label);
  a.forEach((snap, i) => assert.deepStrictEqual(b[i], snap, `${label} @snapshot ${i}`));
};

test('all 16 paged transitions are identical (standard, angle 0)', () => {
  for (const motion of MOTIONS) same({ ...base(), layout: 'standard', motion, duration: 800 }, TRANSITION, {}, 'motion ' + motion);
});
test('paged transitions with a different exit motion, angles, origins and stagger are identical', () => {
  const combos = [['slide', 'zoomthrough', 0, 'standard'], ['flip', 'fade', 45, 'hero'], ['depthpush', 'blur', 90, 'vertical'], ['parallax', 'wave', 200, 'standard'], ['tilt', 'tilt', 135, 'hero']];
  for (const [motion, motionOut, angle, layout] of combos)
    for (const origin of ['center', 'top', 'right']) same({ ...base(), layout, motion, motionOut, angle, fx: { ...defaultFx(), origin, stagger: 60, blur: 14, intensity: 130, depth: 80 } }, TRANSITION, {}, `${motion}>${motionOut} ${layout} ${origin}`);
});
test('every non-spatial layout is identical, with and without stagger', () => {
  for (const layout of LAYOUTS.filter((l) => l !== 'spatial'))
    for (const stagger of [0, 70]) same({ ...base(), layout, fx: { ...defaultFx(), stagger }, loop: true, seamlessLoop: layout !== 'accordion' }, TRANSITION, {}, `layout ${layout} stag ${stagger}`);
});
test('every spatial formation (and facing) is identical', () => {
  for (const formation of FORMATIONS) for (const facing of ['out', 'in', 'front'])
    same({ ...base(), layout: 'spatial', spatial: { ...defaultSpatial(), formation, facing, cardYaw: 10, cardPitch: 6 } }, ['frames:60', 'snap', 'go:1', 'frames:200', 'snap', 'frames:1400', 'snap'], {}, `spatial ${formation}/${facing}`);
});
test('custom paths distribute cards by distance and keep closed-path transforms finite', () => {
  const points = [{ x: -40, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 40, z: 0 }];
  const cfg = {
    ...base(), slides: base().slides.slice(0, 4), layout: 'spatial', active: 0,
    spatial: { ...defaultSpatial(), formation: 'custom', customPath: points, pathSmooth: false, orientation: 'manual', cardW: 20, cardH: 40, activeScale: 100, activeLift: 0, depthFade: 0 },
  };
  const rig = makeRig(current, structuredClone(cfg), { W: 1000, H: 600 });
  rig.frames(16);
  const positions = rig.snap().map((card) => {
    const m = /translate3d\((-?[\d.]+)px,(-?[\d.]+)px,(-?[\d.]+)px\)/.exec(card.transform);
    assert.ok(m, 'cards have a spatial transform');
    return m.slice(1).map(Number);
  });
  const first = positions[0];
  const progress = positions.map(([x, y]) => {
    const alongX = x - first[0], alongY = y - first[1];
    return Math.abs(alongY) < 1 ? alongX : 400 + alongY;
  });
  const distances = progress.slice(1).map((value, index) => value - progress[index]);
  assert.ok(Math.max(...distances) - Math.min(...distances) < 2, `uneven path segments should be sampled at equal distance: ${distances}`);
  rig.api.destroy();

  const closed = { ...cfg, spatial: { ...cfg.spatial, pathClosed: true, pathSmooth: true, orientation: 'tangent' } };
  const closedRig = makeRig(current, structuredClone(closed), { W: 1000, H: 600 });
  closedRig.frames(16);
  assert.ok(closedRig.snap().every((card) => !/NaN|Infinity/.test(card.transform)), 'closed smooth paths remain finite');
  closedRig.api.destroy();
});
test('spring physics and elastic are identical', () => {
  same({ ...base(), layout: 'standard', motion: 'elastic', fx: { ...defaultFx(), stiffness: 220, damping: 14 } }, TRANSITION, {}, 'elastic');
  same({ ...base(), layout: 'coverflow', fx: { ...defaultFx(), spring: true } }, TRANSITION, {}, 'coverflow spring');
});
test('every easing option is identical', () => {
  for (const easing of ['Ease out', 'Ease in out', 'Linear', 'Spring', 'Back', 'Expo out', 'Quart in out', 'Circ out', 'Custom'])
    same({ ...base(), layout: 'standard', motion: 'slide', easing, bezier: [0.3, 0.1, 0.6, 1] }, TRANSITION, {}, 'easing ' + easing);
});
test('dragging, momentum release and touchpad scrub are identical', () => {
  for (const layout of ['standard', 'coverflow', 'multi', 'spatial', 'vertical']) {
    const script = ['frames:60', 'drag:-260,0,12,16', 'snap', 'frames:900', 'snap', 'drag:-80,-120,8,16', 'frames:1200', 'snap', 'wheel:60,0', 'frames:1500', 'snap'];
    same({ ...base(), layout, angle: layout === 'vertical' ? 90 : 0 }, script, {}, 'drag ' + layout);
  }
});
test('autoplay, reduced motion and the responsive mobile override are identical', () => {
  same({ ...base(), layout: 'standard', autoplay: true, interval: 1500 }, ['frames:100', 'snap', 'frames:1800', 'snap', 'frames:3200', 'snap'], {}, 'autoplay');
  same({ ...base(), layout: 'standard', motion: 'zoomthrough' }, TRANSITION, { reduced: true }, 'reduced motion');
  same({ ...base(), layout: 'coverflow', responsive: { on: true, breakpoint: 560, mobile: { layout: 'standard', visible: 0, gap: -1, intensity: 70, arrows: true } } }, TRANSITION, { W: 400, H: 500 }, 'responsive');
  same({ ...base(), layout: 'marquee' }, ['frames:200', 'snap', 'frames:900', 'snap'], {}, 'marquee');
});

test('the comparison harness really detects differences (guards against a vacuous regression suite)', () => {
  const cfg = { ...base(), layout: 'standard', motion: 'slide', duration: 800 };
  const a = run(legacy, structuredClone(cfg), TRANSITION), b = run(current, structuredClone({ ...cfg, motion: 'zoom' }), TRANSITION);
  assert.notDeepStrictEqual(a, b);
  const c = run(current, structuredClone({ ...cfg, angle: 90 }), TRANSITION); assert.notDeepStrictEqual(a, c);
  assert.ok(a.flat().some((card) => card.transform && card.transform !== 'undefined'), 'snapshots contain real styles');
});
