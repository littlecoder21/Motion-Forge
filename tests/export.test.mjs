// Export compiler: analysis, runtime selection, generated code, and parity of the lightweight runtime with the engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCarousel as legacy } from './fixtures/legacy-runtime.ts';
import { initialProject, normalizeProject, MOTIONS } from '../src/lib/model.ts';
import { compileExport, compileZip } from '../src/lib/export/compile.ts';
import { analyzeFeatures, LITE_LAYOUTS } from '../src/lib/export/features.ts';
import { selectPlan, LITE_FLAG_NAMES } from '../src/lib/export/tiers.ts';
import { evalExpr, flagsUsed, prune, lightMinify } from '../src/lib/export/preprocess.ts';
import { liteEngine, LITE_SOURCE } from '../src/lib/export/engine.ts';
import { liteConfig, easingCurve } from '../src/lib/export/runtime-config.ts';
import { liteCss } from '../src/lib/export/css.ts';
import { validateProject } from '../src/lib/export/validate.ts';
import { extractAssets } from '../src/lib/export/assets.ts';
import { buildIntegrationMarkup, integrationAttributeError, integrationDownloadName } from '../src/lib/export/integration.ts';
import { run, makeRig, TRANSITION } from './scenarios.mjs';

const project = (over = {}) => {
  const b = initialProject();
  return normalizeProject({ ...b, layout: 'standard', motion: 'slide', autoplay: false, ...over, nav: { ...b.nav, ...(over.nav || {}) }, fx: { ...b.fx, ...(over.fx || {}) }, layers: { ...b.layers, ...(over.layers || {}) } });
};
const buildLite = (p, opts = {}) => {
  const plan = selectPlan(p, opts.tier);
  assert.equal(plan.runtime, 'lite', 'expected the lightweight runtime');
  const code = liteEngine(plan, !!opts.minify).code;
  return { create: new Function(code + '\nreturn createCarousel;')(), plan, code, config: liteConfig(p, plan) };
};
const norm = (snaps) => snaps.map((cards) => cards.map((c) => ({ ...c, clip: c.clip ?? 'none', mask: c.mask ?? 'none' })));
const parity = (p, script, opts) => {
  const { create, config } = buildLite(p);
  assert.deepStrictEqual(norm(run(create, config, script, opts)), norm(run(legacy, p, script, opts)));
};

// ---------------------------------------------------------------- preprocessor
test('preprocess: if / else / endif, nesting and expressions', () => {
  const src = ['a', '//#if x', 'b', '//#if y', 'c', '//#else', 'd', '//#endif', '//#else', 'e', '//#endif', 'f'].join('\n');
  assert.equal(prune(src, { x: true, y: true }), 'a\nb\nc\nf');
  assert.equal(prune(src, { x: true, y: false }), 'a\nb\nd\nf');
  assert.equal(prune(src, { x: false, y: true }), 'a\ne\nf');
  assert.equal(evalExpr('x && !y || (z && x)', { x: true, y: true, z: true }), true);
  assert.equal(evalExpr('!(x || y)', { x: false, y: false }), true);
});
test('preprocess: unknown flags, stray and unclosed directives are errors', () => {
  assert.throws(() => prune('//#if nope\na\n//#endif', {}), /unknown feature flag "nope"/);
  assert.throws(() => prune('//#endif', {}), /stray/);
  assert.throws(() => prune('//#if a\nx', { a: true }), /never closed/);
  assert.throws(() => prune('//#if a\n//#else\n//#else\n//#endif', { a: true }), /stray/);
});
test('preprocess: every flag the runtime source mentions is defined by the compiler', () => {
  const defined = new Set(LITE_FLAG_NAMES);
  assert.deepStrictEqual(flagsUsed(LITE_SOURCE).filter((f) => !defined.has(f)), []);
});
test('preprocess: light minify keeps template literals intact', () => {
  const out = lightMinify('// c\nconst a = `x\n  // keep\n  y`;\n\n  /* b */\n  const b = 1; // tail');
  assert.equal(out, 'const a = `x\n  // keep\n  y`;\nconst b = 1; // tail');
});

// ---------------------------------------------------------------- analysis and tiers
test('tiers: selection follows what the project uses', () => {
  const t = (over) => selectPlan(project(over)).tier;
  assert.equal(t({ nav: { drag: false, touch: false, wheel: false } }), 1);
  assert.equal(t({ nav: { drag: false, touch: false, wheel: false }, motion: 'flip' }), 2);
  assert.equal(t({ nav: { drag: false, touch: false, wheel: false }, layout: 'coverflow' }), 2);
  assert.equal(t({}), 3);
  assert.equal(t({ fx: { spring: true }, nav: { drag: false, touch: false, wheel: false } }), 3);
  assert.equal(t({ layout: 'marquee' }), 4);
  assert.equal(t({ layout: 'accordion' }), 4);
  assert.equal(t({ fx: { stagger: 80 } }), 4);
  assert.equal(t({ layout: 'spatial' }), 5);
});
test('tiers: a Motion Engine profile needs the full engine', () => {
  const p = project(); p.mo = { enabled: true };
  assert.equal(selectPlan(p).runtime, 'full');
  assert.match(selectPlan(p).reasons.join(' '), /Motion Engine/);
});
test('tiers: overrides can raise the runtime, never lower it below what the project needs', () => {
  assert.equal(selectPlan(project({ nav: { drag: false, touch: false, wheel: false } }), 'lite-max').tier, 3);
  assert.equal(selectPlan(project(), 'full').runtime, 'full');
  assert.equal(selectPlan(project({ layout: 'marquee' }), 'lite-max').runtime, 'full');
});
test('analysis: used features come from the configuration', () => {
  const f = analyzeFeatures(project({ motion: 'fade', layout: 'vertical', nav: { wheel: true }, autoplay: true }));
  for (const name of ['Fade', 'Vertical movement', 'Wheel / touchpad', 'Autoplay', 'Keyboard']) assert.ok(f.used.includes(name), name);
  assert.ok(!f.used.includes('Spring physics'));
});
test('analysis: the mobile layout counts as a displayed layout', () => {
  const p = project(); p.responsive.on = true; p.responsive.mobile.layout = 'accordion';
  assert.equal(selectPlan(p).runtime, 'full');
});

// ---------------------------------------------------------------- validation
test('validate: out-of-range values, bad links and missing slides are reported, not hidden', () => {
  const p = initialProject(); p.duration = 99999; p.slides[0].href = 'javascript:alert(1)';
  const { project: out, notices } = validateProject(p);
  assert.equal(out.duration, 2400);
  assert.equal(out.slides[0].href, '#');
  assert.ok(notices.some((n) => n.code === 'clamped') && notices.some((n) => n.code === 'unsafe-link'));
  assert.ok(validateProject({ slides: [] }).notices.some((n) => n.code === 'no-slides'));
  assert.doesNotThrow(() => validateProject(null));
});

// ---------------------------------------------------------------- generated code
test('compile: every lightweight combination produces valid JavaScript and CSS', () => {
  let seed = 11; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const pick = (a) => a[Math.floor(rnd() * a.length)], bool = () => rnd() > 0.5;
  for (let i = 0; i < 120; i++) {
    const p = project({
      layout: pick(LITE_LAYOUTS), motion: pick(MOTIONS), autoplay: bool(), fx: { spring: bool() },
      nav: { drag: bool(), touch: bool(), wheel: bool(), keyboard: bool(), arrows: bool(), progress: bool(), thumbs: bool(), pagination: pick(['dots', 'fraction', 'none']) },
      layers: { image: bool(), overlay: bool(), eyebrow: bool(), title: bool(), body: bool(), cta: bool(), index: bool() },
    });
    const b = compileExport(p, { minify: bool() });
    assert.equal(b.plan.runtime, 'lite');
    assert.doesNotThrow(() => new Function(b.files.JS.code), 'JS embed');
    assert.doesNotThrow(() => new Function(b.files.HTML.code.split('<script>\n')[1].split('\n</script>')[0]), 'HTML script');
    const open = (b.files.CSS.code.match(/\{/g) || []).length, close = (b.files.CSS.code.match(/\}/g) || []).length;
    assert.equal(open, close, 'balanced CSS');
  }
});
test('compile: unused features are really absent from the output', () => {
  const p = project({ motion: 'fade', nav: { drag: false, touch: false, wheel: false, keyboard: false, arrows: false, pagination: 'none' }, layers: { body: false, cta: false, index: false } });
  const b = compileExport(p);
  const js = b.files.JS.code, css = b.files.CSS.code;
  for (const gone of ['onWheel', 'onDown', 'setPointerCapture', "case 'depthpush'", "case 'zoomthrough'", 'clipHalfPlane', 'springStart', 'onKey', 'layout_coverflow', 'mf-thumb', 'mf-cta', 'mf-index', 'mf-frac', 'mf-progress']) {
    assert.ok(!js.includes(gone) && !css.includes(gone), gone + ' should be pruned');
  }
  assert.ok(js.includes("case 'fade'"));
  assert.ok(b.diagnostics.sizes.css < 9000 && b.diagnostics.omitted.length > 3);
});
test('compile: the CSS carries the look as custom properties and drops unused card styles', () => {
  const p = project({}); p.look.radius = 22; p.look.cardStyle = 'glass';
  const css = liteCss(p, selectPlan(p), '4 / 3');
  assert.match(css, /--mf-r:22px/);
  assert.match(css, /\.mf-cs-glass/);
  assert.doesNotMatch(css, /\.mf-cs-polaroid|\.mf-cs-frame/);
  assert.match(css, /--mf-ratio:4 \/ 3/);
});
test('compile: full-engine projects ship the complete, readable engine', () => {
  const b = compileExport(project({ layout: 'marquee' }));
  assert.equal(b.plan.runtime, 'full');
  assert.ok(b.files.JS.code.includes('function createCarousel(root, initial, hooks)'));
  assert.doesNotThrow(() => new Function(b.files.JS.code));
});
test('compile: deterministic output, safe embedding, React wrapper cleans up', () => {
  const p = project({}); p.name = 'a</script><script>alert(1)'; p.slides[0].title = '</script>';
  const a = compileExport(p), b = compileExport(p);
  assert.deepStrictEqual(a.files, b.files);
  assert.ok(!/<\/script>[\s\S]*<script>alert/.test(a.files.HTML.code));
  assert.equal((a.files.HTML.code.match(/<\/script>/g) || []).length, 1);
  assert.match(a.files.React.code, /'use client'/);
  assert.match(a.files.React.code, /instance\.destroy\(\)/);
});
test('integration: markup is a safe, configurable element and integration JS leaves CSS separate', () => {
  const b = compileExport(project());
  const markup = buildIntegrationMarkup('section', [
    { name: 'id', value: 'feature "carousel"' },
    { name: 'aria-label', value: 'Slides & stories' },
  ]);
  assert.equal(markup, '<section data-carousel id="feature &quot;carousel&quot;" aria-label="Slides &amp; stories">\n</section>');
  assert.match(b.embedJs.code, /const SELECTOR = "\[data-carousel\]"/);
  assert.doesNotMatch(b.embedJs.code, /const STYLE =/);
  assert.match(b.files.CSS.code, /\.mf-root/);
  assert.equal(integrationAttributeError('onclick', []), 'Event-handler attributes are not supported.');
  assert.equal(integrationAttributeError('data-carousel', []), 'The data-carousel attribute is added automatically.');
  assert.equal(integrationAttributeError('ID', [{ name: 'id', value: 'existing' }]), 'That attribute is already added.');
  assert.equal(integrationDownloadName('HTML', ''), 'carousel-markup.html');
  assert.equal(integrationDownloadName('CSS', 'theme'), 'theme.css');
  assert.throws(() => buildIntegrationMarkup('div', [{ name: 'id', value: 'first' }, { name: 'ID', value: 'second' }]), /already added/);
  assert.throws(() => buildIntegrationMarkup('script', []), /Unsupported HTML tag/);
});
test('compile: JSON export round-trips through the project parser', async () => {
  const { parseProject } = await import('../src/lib/model.ts');
  const p = project({ layout: 'centered' });
  const out = JSON.parse(compileExport(p).files.JSON.code);
  assert.deepStrictEqual(normalizeProject(parseProject(out)), normalizeProject(p));
});
test('zip: embedded images become files and the code points at them', () => {
  const p = project({}); p.slides[0].image = 'data:image/png;base64,AAAA'; p.slides[1].image = 'https://x.test/a.jpg';
  const { project: out, assets } = extractAssets(p);
  assert.equal(assets.length, 1); assert.equal(out.slides[0].image, './assets/slide-01.png'); assert.equal(out.slides[1].image, 'https://x.test/a.jpg');
  const z = compileZip(p);
  assert.ok(z.entries.some((e) => e.name === 'EXPORT-REPORT.md') && z.assets.length === 1);
  assert.ok(!z.entries.find((e) => e.name === 'carousel.js').code.includes('base64,AAAA'));
});
test('easing: curves match the preview engine for every named easing', () => {
  for (const e of ['Linear', 'Ease in out', 'Spring', 'Back', 'Expo out', 'Quart in out', 'Circ out', 'Ease out']) {
    const p = project({ easing: e });
    const { create, config } = buildLite(p);
    assert.deepStrictEqual(config.ease, easingCurve(p));
    parity(project({ easing: e, nav: { drag: false, touch: false, wheel: false } }), TRANSITION);
  }
  parity(project({ easing: 'Custom', bezier: [0.1, 0.9, 0.2, 1.2] }), TRANSITION);
});

// ---------------------------------------------------------------- runtime parity with the engine
test('parity: every paged transition matches the preview engine frame for frame', () => {
  for (const motion of MOTIONS) {
    parity(project({ motion, nav: { drag: false, touch: false, wheel: false } }), TRANSITION);
    parity(project({ motion, layout: 'vertical' }), TRANSITION);
  }
  parity(project({ motion: 'fade', motionOut: 'zoom' }), TRANSITION);
  parity(project({ motion: 'tilt', angle: 35 }), TRANSITION);
});
test('parity: every lightweight layout matches the preview engine', () => {
  for (const layout of LITE_LAYOUTS) parity(project({ layout }), [...TRANSITION, 'goto:4', 'frames:1600', 'snap']);
  const p = project({ layout: 'multi', visible: 3 }); parity(p, TRANSITION);
});
test('parity: dragging, release momentum and wheel input behave like the engine', () => {
  const drag = ['frames:60', 'drag:-260,0,12,16', 'frames:200', 'snap', 'frames:1500', 'snap', 'drag:300,0,10,16', 'frames:1700', 'snap'];
  for (const layout of ['standard', 'centered', 'coverflow']) parity(project({ layout }), drag);
  parity(project({ layout: 'vertical' }), ['frames:60', 'drag:0,-240,10,16', 'frames:1700', 'snap']);
  parity(project({ nav: { wheel: true, wheelMode: 'scroll' } }), ['frames:60', 'wheel:0,120', 'frames:1700', 'snap']);
  parity(project({ nav: { wheel: true, wheelMode: 'swipe' } }), ['frames:60', 'wheel:60,0', 'frames:1700', 'snap']);
  parity(project({ loop: false }), ['frames:60', 'drag:300,0,10,16', 'frames:1700', 'snap']);
});
test('parity: spring physics and elastic motion', () => {
  parity(project({ fx: { spring: true } }), ['frames:60', 'go:1', 'frames:140', 'snap', 'frames:2500', 'snap']);
  parity(project({ motion: 'elastic', nav: { drag: false, touch: false, wheel: false } }), ['frames:60', 'go:1', 'frames:140', 'snap', 'frames:2500', 'snap']);
});
test('parity: loop off, hard end stops, responsive overrides', () => {
  parity(project({ loop: false, nav: { drag: false, touch: false, wheel: false } }), ['frames:60', 'go:-1', 'frames:900', 'snap', 'goto:9', 'frames:2000', 'snap', 'go:1', 'frames:900', 'snap']);
  const p = project({}); p.responsive.on = true; p.responsive.mobile.layout = 'centered'; p.responsive.mobile.intensity = 50;
  parity(p, ['frames:60', 'snap', 'go:1', 'frames:1500', 'snap'], { W: 400, H: 500 });
});
test('parity: the minified build behaves exactly like the readable one', () => {
  const p = project({ motion: 'zoom' });
  const a = buildLite(p), b = buildLite(p, { minify: true });
  assert.ok(b.code.length < a.code.length);
  assert.deepStrictEqual(run(b.create, b.config, TRANSITION), run(a.create, a.config, TRANSITION));
});

// ---------------------------------------------------------------- lifecycle, safety, efficiency
test('runtime: idle means no frames, even with autoplay on (the engine keeps a loop running)', () => {
  const p = project({ autoplay: true });
  const { create, config } = buildLite(p);
  const lite = makeRig(create, config);
  lite.frames(400); assert.equal(lite.pending(), 0, 'lite: no frame scheduled while autoplay waits');
  const old = makeRig(legacy, p);
  old.frames(400); assert.ok(old.pending() > 0, 'preview engine: frame loop stays alive while autoplay is on');
});
test('runtime: autoplay advances on its timer and pauses on hover', () => {
  const p = project({ autoplay: true, nav: { drag: false, touch: false, wheel: false } }); p.interval = 1500;
  const { create, config } = buildLite(p);
  const rig = makeRig(create, config);
  rig.frames(300); assert.equal(rig.api.getIndex(), 0);
  rig.frames(2600); assert.equal(rig.api.getIndex(), 1);
  rig.root.emit('pointerenter', { pointerType: 'mouse' });
  rig.frames(3000); assert.equal(rig.api.getIndex(), 1, 'hover pauses the countdown');
  rig.root.emit('pointerleave', {});
  rig.frames(2600); assert.equal(rig.api.getIndex(), 2);
});
test('runtime: reduced motion jumps straight to the target and never autoplays', () => {
  const p = project({ autoplay: true });
  const { create, config } = buildLite(p);
  const rig = makeRig(create, config, { reduced: true });
  rig.frames(100); rig.api.go(1); rig.frames(40);
  assert.equal(rig.api.getIndex(), 1);
  rig.frames(8000); assert.equal(rig.api.getIndex(), 1);
});
test('runtime: destroy releases every listener, frame and attribute; mounting twice is safe', () => {
  const p = project({ autoplay: true, nav: { wheel: true } });
  const { create, config } = buildLite(p);
  const rig = makeRig(create, config);
  const again = create(rig.root, config);
  assert.equal(again, rig.api, 'second mount returns the running instance');
  const before = Object.values(rig.root.listeners).flat().length;
  create(rig.root, config); assert.equal(Object.values(rig.root.listeners).flat().length, before, 'no stacked listeners');
  rig.api.go(1); rig.frames(50);
  rig.api.destroy();
  assert.equal(Object.values(rig.root.listeners).flat().length, 0, 'root listeners removed');
  assert.equal(Object.values(rig.docListeners).flat().length, 0, 'document listeners removed');
  assert.equal(rig.pending(), 0, 'no frame left scheduled');
  assert.equal(rig.root.children.length, 0);
  assert.ok(!rig.root.classList.contains('mf-root'));
  rig.frames(8000); // a timer that outlives destroy must do nothing
  assert.doesNotThrow(() => rig.api.destroy());
});
test('runtime: bad or empty configuration never throws', () => {
  const { create } = buildLite(project({}));
  for (const bad of [null, undefined, {}, { slides: [] }, { slides: [null, 3, {}] }, { layout: 'nope', motion: 'nope', duration: 'x', nav: 5 }]) {
    const rig = makeRig(create, bad);
    assert.doesNotThrow(() => { rig.frames(100); rig.api.go(1); rig.api.goTo(5); rig.frames(1200); rig.api.refresh(); rig.api.destroy(); });
  }
  assert.doesNotThrow(() => create(null, {}));
});
test('runtime: update() with a feature that was not compiled in warns and keeps running', () => {
  const p = project({ nav: { drag: false, touch: false, wheel: false } });
  const { create, config } = buildLite(p);
  const rig = makeRig(create, config);
  const warn = console.warn; const seen = []; console.warn = (m) => seen.push(m);
  try { rig.api.update({ ...config, nav: { ...config.nav, wheel: true } }); } finally { console.warn = warn; }
  assert.ok(seen.some((m) => /not part of this build/.test(m)));
  rig.frames(100); assert.doesNotThrow(() => rig.api.go(1));
});
test('runtime: pointer capture is released and a drag does not leak the click', () => {
  const p = project({});
  const { create, config } = buildLite(p);
  const rig = makeRig(create, config);
  let captured = 0, released = 0; rig.root.setPointerCapture = () => { captured++; }; rig.root.releasePointerCapture = () => { released++; };
  const ev = (x) => ({ button: 0, pointerType: 'mouse', pointerId: 1, clientX: x, clientY: 300, target: { closest: () => null } });
  rig.root.emit('pointerdown', ev(500)); rig.root.emit('pointermove', ev(420)); rig.root.emit('pointermove', ev(300)); rig.root.emit('pointerup', ev(300));
  assert.equal(captured, 1); assert.equal(released, 1);
  let stopped = false; rig.root.emit('click', { stopPropagation() { stopped = true; }, preventDefault() {} });
  assert.ok(stopped, 'the click that ends a drag is swallowed');
});
