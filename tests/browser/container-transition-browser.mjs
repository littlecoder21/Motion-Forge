// Behavioural tests for container-to-container movement (FLIP, overlay, reparent, auto).
// They run the real src/animation/runtime/scroll.js in headless Chromium against pages that use real layout, so clipping,
// stacking contexts, transformed parents and scrolling are exercised for real, not mocked.
//
//   node tests/browser/container-transition-browser.mjs
//
// The scroll driver is loaded with a very small stand-in for the engine (scheduler, compositor, helpers); everything the tests
// assert comes from the driver and the browser's own layout.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = (() => { try { return require('playwright'); } catch { return require('playwright-core'); } })();
const here = dirname(fileURLToPath(import.meta.url));
// The runtime ships as plain fragments inside one 'use strict' function (see export/runtime-bundle.ts), optionally minified.
// MF_VARIANT=plain|strict|minified picks how the driver is loaded; strict and minified mirror what an export contains.
function minifyFragment(src) {
  const out = []; let inBlock = false;
  for (const raw of src.split('\n')) {
    const line = raw.trim();
    if (inBlock) { if (line.endsWith('*/')) inBlock = false; continue; }
    if (!line || line.startsWith('//')) continue;
    if (line.startsWith('/*')) { if (!line.endsWith('*/')) inBlock = true; continue; }
    out.push(line);
  }
  return out.join('\n');
}
const VARIANT = process.env.MF_VARIANT || 'strict';
const RAW = readFileSync(join(here, '../../src/animation/runtime/scroll.js'), 'utf8');
const SCROLL_JS = VARIANT === 'plain' ? RAW : `(function () {\n'use strict';\n${VARIANT === 'minified' ? minifyFragment(RAW) : RAW}\n})();`;

const STUB = `
var DRIVERS = {};
function isNum(v) { return typeof v === 'number' && isFinite(v); }
function num(v, d) { return isNum(v) ? v : d; }
function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function toArray(l) { return Array.prototype.slice.call(l || []); }
function resolveEasing() { return function (x) { return x; }; }
function createPlayback() { return { seek() {}, play() {}, destroy() {} }; }
window.__mf = { errors: [], warnings: [], tick: function () {}, drv: null, ctx: null };
window.setupContainer = function (cfg) {
  var ctx = {
    win: window, doc: document, root: document,
    comp: { markAllDirty: function () {}, flush: function () {} }, renderer: { rebase: function () {} },
    scheduler: { add: function (fn) { window.__mf.tick = function () { return fn(16); }; return { wake: function () {}, sleep: function () {}, remove: function () {} }; } },
    applyInstance: function () {}, emit: function () {}, error: function (m) { window.__mf.errors.push(m); }, warn: function (m) { window.__mf.warnings.push(m); },
    refreshDelay: 30, instances: []
  };
  var elements = [].slice.call(document.querySelectorAll(cfg.elements));
  var ct = Object.assign({
    enabled: true, strategy: 'flip', autoRange: true, preserveAspectRatio: true,
    source: { container: '#src', alignment: 'center', offsetX: 0, offsetY: 0, width: null, height: null },
    destination: { container: '#dst', alignment: 'center', offsetX: 0, offsetY: 0, width: null, height: null },
    startTransform: { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotateZ: 0, opacity: 1 },
    endTransform: { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotateZ: 0, opacity: 1 }
  }, cfg.ct || {});
  var scroll = { mode: 'scrub', axis: 'y', trigger: null, container: cfg.scroller || '', smooth: 0, direction: 'both', span: [0, 1],
    start: { trigger: 0, viewport: 1, offset: 0 }, end: { mode: 'position', trigger: 1, viewport: 0, offset: 0, distance: 100, unit: 'vh' },
    actions: {}, pin: { enabled: false, target: null }, sticky: { top: 0 }, horizontal: { extra: 0 }, refresh: { resize: true, fonts: true, images: true, mutations: !!cfg.mutations } };
  ctx.instances.push({ id: 'a1', name: 'Move', def: { method: 'container', containerTransition: ct }, driver: 'scroll', elements: elements, tracks: [], timing: { fill: 'both', easing: 'linear' },
    offsets: elements.map(function (_, i) { return cfg.stagger ? i / Math.max(1, elements.length - 1) : 0; }), spreadFrac: cfg.stagger || 0, scroll: scroll, triggerElements: null, pinElements: null });
  window.__mf.ctx = ctx;
  window.__mf.drv = DRIVERS.scroll(ctx);
  return window.__mf.drv.entries[0].end;
};
window.goto = function (p) {
  var e = window.__mf.drv.entries[0], y = e.start + p * (e.end - e.start);
  var sc = e.scroller; sc.scrollTo(y); window.__mf.tick(); return y;
};
`;

const BASE_CSS = `*{box-sizing:border-box}body{margin:0;font:16px sans-serif}
.scene{position:relative;height:700px}.slot{position:relative;display:grid;place-items:center}
#s1{background:#223}#s2{background:#fed;height:900px}#tail{height:900px}
#src{position:absolute;left:120px;top:210px;width:260px;height:260px;z-index:2}
#dst{position:absolute;left:520px;top:300px;width:180px;height:180px;z-index:2;border:1px dashed #888}
.cover{position:absolute;inset:0;background:#0a8;z-index:1}
#img{width:200px;height:200px;background:linear-gradient(135deg,#f80,#c04)}`;

const page = (extraCss = '', body = null) => `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS}${extraCss}</style></head><body>
${body ?? `<section id="s1" class="scene"><div id="src" class="slot"><div id="img" data-k="1"></div></div></section>
<section id="s2" class="scene"><div class="cover"></div><div id="dst" class="slot"></div></section><div id="tail"></div>`}
<script>${STUB}</script><script>${SCROLL_JS}</script></body></html>`;

let failed = 0, passed = 0;
const results = [];
function check(name, ok, detail = '') { (ok ? passed++ : failed++); results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ->  ' + detail}`); }
const close = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;

const browser = await chromium.launch();
async function fresh(html, size = { width: 1000, height: 700 }) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  await p.setContent(html, { waitUntil: 'load' });
  p.errors = errors; p.closeAll = () => ctx.close();
  return p;
}
const setup = (p, cfg) => p.evaluate((c) => window.setupContainer(c), { elements: '#img', ...cfg });
const info = (p, sel = '#img') => p.evaluate((s) => {
  const el = document.querySelector(s), clone = document.querySelector('.mf-flight');
  const box = (clone || el).getBoundingClientRect(), layer = document.querySelector('.mf-flight-layer');
  // the flight layer ignores the pointer on purpose, so let it be hit-tested for a moment to learn whether anything paints above it
  if (clone) { layer.style.setProperty('pointer-events', 'auto', 'important'); clone.style.setProperty('pointer-events', 'auto', 'important'); }
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  if (clone) { layer.style.setProperty('pointer-events', 'none', 'important'); clone.style.setProperty('pointer-events', 'none', 'important'); }
  return { rect: { l: box.left, t: box.top, w: box.width, h: box.height }, cx: box.left + box.width / 2, cy: box.top + box.height / 2, clones: document.querySelectorAll('.mf-flight').length,
    hitsMoving: !!hit && (clone ? clone.contains(hit) : el.contains(hit)), elVis: getComputedStyle(el).visibility, state: window.__mf.drv.entries[0].containerState && window.__mf.drv.entries[0].containerState.effective,
    layer: document.querySelectorAll('.mf-flight-layer').length, style: el.style.cssText, attr: el.getAttribute('style') };
}, sel);
const dstRect = (p) => p.evaluate(() => { const r = document.querySelector('#dst').getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height }; });
const srcRect = (p) => p.evaluate(() => { const r = document.querySelector('#src').getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; });

try {
  /* 1. the reported bug: overflow hidden on the source section clips an in-place move */
  {
    const p = await fresh(page('#s1{overflow:hidden}'));
    await setup(p, { ct: { strategy: 'flip' } });
    await p.evaluate(() => window.goto(0.5));
    const mid = await info(p);
    check('flip is promoted to the overlay when an ancestor has overflow:hidden', mid.state === 'overlay', JSON.stringify(mid));
    check('the explicit-flip promotion is explained in a warning', (await p.evaluate(() => window.__mf.warnings.join('|'))).includes('overlay'), '');
    let visible = true, detail = '';
    for (let i = 0; i <= 20; i++) { await p.evaluate((q) => window.goto(q), i / 20); const s = await info(p); if (!s.hitsMoving) { visible = false; detail = `p=${i / 20} ${JSON.stringify(s)}`; break; } }
    check('the element stays visible through the whole journey (clipped source, covering destination section)', visible, detail);
    await p.evaluate(() => window.goto(1)); const end = await info(p), d = await dstRect(p);
    check('arrives exactly on the destination slot', close(end.cx, d.cx) && close(end.cy, d.cy) && close(end.rect.w, 180, 2), `${JSON.stringify(end.rect)} vs ${JSON.stringify(d)}`);
    check('different source and destination sizes: aspect ratio is preserved', close(end.rect.w, end.rect.h, 0.5), JSON.stringify(end.rect));
    await p.evaluate(() => window.goto(0)); const start = await info(p), s0 = await srcRect(p);
    check('starts on the source slot', close(start.cx, s0.cx) && close(start.cy, s0.cy), `${JSON.stringify(start)} vs ${JSON.stringify(s0)}`);
    check('no page errors', p.errors.length === 0, p.errors.join(';'));
    await p.closeAll();
  }
  /* 2. auto strategy picks flip when the path is clear and overlay when it is not */
  {
    const p = await fresh(page('#src,#dst{z-index:auto}')); // nothing clips and no ancestor makes a stacking context
    await setup(p, { ct: { strategy: 'auto' } }); await p.evaluate(() => window.goto(0.5));
    const clear = await info(p);
    check('auto uses in-place FLIP when nothing can clip or cover the element', clear.state === 'flip' && clear.clones === 0, JSON.stringify(clear));
    check('in-place flip keeps the element on top (hit-test) while moving', clear.hitsMoving, JSON.stringify(clear));
    await p.evaluate(() => window.goto(1)); const e1 = await info(p), d = await dstRect(p);
    check('flip arrives on the destination', close(e1.cx, d.cx) && close(e1.cy, d.cy), `${JSON.stringify(e1)} ${JSON.stringify(d)}`);
    await p.closeAll();
    const q = await fresh(page('#s1{overflow:hidden}'));
    await setup(q, { ct: { strategy: 'auto' } });
    check('auto switches to the overlay when overflow would clip', (await info(q)).state === 'overlay', '');
    await q.closeAll();
    const r = await fresh(page('#src{z-index:2}#s1{position:relative;z-index:1}'));
    await setup(r, { ct: { strategy: 'auto' } });
    check('auto switches to the overlay when a stacking context would cover the element', (await info(r)).state === 'overlay', '');
    await r.closeAll();
  }
  /* 3. reverse scrolling and restoring authored styles */
  {
    const p = await fresh(page('#src,#dst{z-index:auto}', null).replace('id="img" data-k="1"', 'id="img" data-k="1" style="opacity:.8;translate:3px 0"'));
    const before = await p.evaluate(() => document.querySelector('#img').style.cssText);
    await setup(p, { ct: { strategy: 'flip', source: { container: null, alignment: 'center', offsetX: 0, offsetY: 0, width: null, height: null } } });
    for (const q of [0.2, 0.6, 1, 0.4, 0]) await p.evaluate((x) => window.goto(x), q);
    const s = await info(p);
    check('scrolling back restores the original inline style exactly', s.style === before, `${s.style} !== ${before}`);
    check('scrolling back to the start leaves no flight clone', s.clones === 0 && s.elVis !== 'hidden', JSON.stringify(s));
    await p.evaluate(() => { window.__mf.drv.destroy(); });
    const gone = await info(p);
    check('destroy() restores styles and removes the flight layer', gone.style === before && gone.layer === 0, JSON.stringify(gone));
    await p.closeAll();
    const o = await fresh(page('#s1{overflow:hidden}'));
    await setup(o, { ct: { strategy: 'overlay' } });
    for (const q of [0.3, 1, 0.5, 0]) await o.evaluate((x) => window.goto(x), q);
    const os = await info(o);
    check('overlay back at the start shows the real element and no duplicate', os.clones === 0 && os.elVis !== 'hidden', JSON.stringify(os));
    await o.evaluate(() => window.goto(0.5));
    const mid = await info(o);
    check('overlay never shows two copies at once', mid.clones === 1 && mid.elVis === 'hidden', JSON.stringify(mid));
    await o.closeAll();
  }
  /* 4. authored transforms survive, and the centre lands on the destination even with an off-centre transform origin */
  {
    const p = await fresh(page('#img{transform:rotate(20deg);transform-origin:0 0}'));
    await setup(p, { ct: { strategy: 'flip' } });
    await p.evaluate(() => window.goto(1)); const e1 = await info(p), d = await dstRect(p);
    check('authored transform and transform-origin are honoured: centre arrives on the destination', close(e1.cx, d.cx, 3) && close(e1.cy, d.cy, 3), `${JSON.stringify(e1)} ${JSON.stringify(d)}`);
    const rot = await p.evaluate(() => getComputedStyle(document.querySelector('#img')).transform);
    check('authored rotate(20deg) is still applied during the move', rot !== 'none', rot);
    await p.closeAll();
  }
  /* 5. transformed parent (inverse ancestor matrix) */
  {
    const body = `<div id="wrap" style="transform:scale(.8);transform-origin:0 0;width:1000px"><section id="s1" class="scene"><div id="src" class="slot"><div id="img"></div></div></section><section id="s2" class="scene"><div id="dst" class="slot"></div></section></div><div id="tail"></div>`;
    const p = await fresh(page('#src,#dst{z-index:auto}', body));
    await setup(p, { ct: { strategy: 'flip' } });
    await p.evaluate(() => window.goto(1)); const e1 = await info(p), d = await dstRect(p);
    check('transformed parent: flip still lands on the destination', close(e1.cx, d.cx, 2) && close(e1.cy, d.cy, 2), `${JSON.stringify(e1)} ${JSON.stringify(d)}`);
    check('transformed parent: both ends inside the wrapper means no overlay is needed', e1.state === 'flip', e1.state);
    await p.closeAll();
  }
  /* 6. nested overflow container + sticky ancestor */
  {
    const p = await fresh(page('#s1{overflow:hidden}#s1 .wrapin{overflow:hidden;position:relative;height:100%}', `<section id="s1" class="scene"><div class="wrapin"><div id="src" class="slot"><div id="img"></div></div></div></section><section id="s2" class="scene"><div id="dst" class="slot"></div></section><div id="tail"></div>`));
    await setup(p, { ct: { strategy: 'auto' } }); await p.evaluate(() => window.goto(0.5));
    const s = await info(p);
    check('nested overflow containers do not clip the move', s.state === 'overlay' && s.hitsMoving, JSON.stringify(s));
    await p.closeAll();
    const q = await fresh(page('#s1{position:sticky;top:0}'));
    await setup(q, { ct: { strategy: 'auto' } });
    check('a sticky ancestor selects the overlay', (await info(q)).state === 'overlay', '');
    await q.closeAll();
  }
  /* 7. resize and dynamic content re-measure the geometry */
  {
    const p = await fresh(page('#s1{overflow:hidden}'));
    await setup(p, { ct: { strategy: 'overlay' } });
    await p.setViewportSize({ width: 700, height: 600 });
    await p.waitForTimeout(250);
    await p.evaluate(() => window.goto(1)); const a = await info(p), d = await dstRect(p);
    check('resizing the viewport recalculates source/destination geometry', close(a.cx, d.cx, 2) && close(a.cy, d.cy, 2), `${JSON.stringify(a)} ${JSON.stringify(d)}`);
    // content grows above the destination and the destination changes size: the observers must notice without a resize event
    await p.evaluate(() => { document.querySelector('#s1').style.height = '900px'; document.querySelector('#dst').style.width = '260px'; });
    await p.waitForTimeout(400);
    await p.evaluate(() => window.goto(1)); const b = await info(p), d2 = await dstRect(p);
    check('dynamic content and resized containers are picked up automatically', close(b.cx, d2.cx, 2) && close(b.cy, d2.cy, 2), `${JSON.stringify(b)} ${JSON.stringify(d2)}`);
    await p.closeAll();
  }
  /* 8. several elements move independently, with stagger */
  {
    const body = `<section id="s1" class="scene" style="overflow:hidden"><div id="src" class="slot" style="width:500px"><div class="img2 a" style="width:100px;height:100px;background:#f80"></div><div class="img2 b" style="width:100px;height:100px;background:#08f"></div></div></section>
      <section id="s2" class="scene"><div id="dst" style="position:absolute;left:100px;top:300px;display:flex;gap:80px"><div class="d" style="width:140px;height:140px;border:1px dashed"></div><div class="d" style="width:140px;height:140px;border:1px dashed"></div></div></section><div id="tail"></div>`;
    const p = await fresh(page('#src{display:flex;gap:20px;left:100px}', body));
    await p.evaluate(() => window.setupContainer({ elements: '.img2', stagger: 0.5, ct: { strategy: 'overlay', source: { container: '#src', alignment: 'center', offsetX: 0, offsetY: 0, width: null, height: null }, destination: { container: '#dst .d', alignment: 'center', offsetX: 0, offsetY: 0, width: null, height: null } } }));
    await p.evaluate(() => window.goto(1));
    const res = await p.evaluate(() => {
      const clones = [...document.querySelectorAll('.mf-flight')].map((c) => { const r = c.getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; });
      const ds = [...document.querySelectorAll('#dst .d')].map((d) => { const r = d.getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; });
      return { clones, ds };
    });
    check('multiple elements each reach their own destination', res.clones.length === 2 && res.clones.every((c, i) => close(c.cx, res.ds[i].cx, 2) && close(c.cy, res.ds[i].cy, 2)), JSON.stringify(res));
    await p.evaluate(() => window.goto(0.4));
    const mid = await p.evaluate(() => [...document.querySelectorAll('.mf-flight')].map((c) => c.style.transform));
    check('stagger gives the elements different progress at the same scroll position', mid.length === 2 && mid[0] !== mid[1], JSON.stringify(mid));
    await p.closeAll();
  }
  /* 9. real DOM reparenting */
  {
    const p = await fresh(page('#s1{overflow:hidden}'));
    await p.evaluate(() => { const el = document.querySelector('#img'); window.__clicks = 0; el.addEventListener('click', () => window.__clicks++); el.__marker = 'same-node'; window.__srcHtml = document.querySelector('#src').outerHTML; });
    await setup(p, { ct: { strategy: 'reparent' } });
    await p.evaluate(() => window.goto(0.5));
    const mid = await p.evaluate(() => ({ parent: document.querySelector('#img').parentElement.id, clones: document.querySelectorAll('.mf-flight').length }));
    check('reparent: the element stays home while travelling (a snapshot flies)', mid.parent === 'src' && mid.clones === 1, JSON.stringify(mid));
    await p.evaluate(() => window.goto(0.9985));
    const last = await p.evaluate(() => { const r = document.querySelector('.mf-flight').getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width }; });
    await p.evaluate(() => window.goto(1));
    const end = await p.evaluate((l) => { const el = document.querySelector('#img'); el.click(); const r = el.getBoundingClientRect(); return { parent: el.parentElement.id, marker: el.__marker, clicks: window.__clicks, clones: document.querySelectorAll('.mf-flight').length, placeholder: document.querySelectorAll('#src .mf-reparent-placeholder').length, dx: Math.abs(r.left + r.width / 2 - l.cx), dy: Math.abs(r.top + r.height / 2 - l.cy), dw: Math.abs(r.width - l.w) }; }, last);
    check('reparent: at the end the SAME node lives in the destination (identity + listeners kept)', end.parent === 'dst' && end.marker === 'same-node' && end.clicks === 1, JSON.stringify(end));
    check('reparent: no clone remains and the source keeps its layout through a placeholder', end.clones === 0 && end.placeholder === 1, JSON.stringify(end));
    check('reparent: the hand-over does not move a pixel (real element continues where the snapshot ended)', end.dx < 2 && end.dy < 2 && end.dw < 2, JSON.stringify(end));
    await p.evaluate(() => window.goto(0.3));
    const back = await p.evaluate(() => ({ parent: document.querySelector('#img').parentElement.id, ph: document.querySelectorAll('.mf-reparent-placeholder').length, same: document.querySelector('#img').__marker }));
    check('reparent: scrolling back returns the node to its original parent', back.parent === 'src' && back.ph === 0 && back.same === 'same-node', JSON.stringify(back));
    await p.evaluate(() => { window.goto(1); window.__mf.drv.destroy(); });
    const gone = await p.evaluate(() => ({ html: document.querySelector('#src').outerHTML, srcHtml: window.__srcHtml, layer: document.querySelectorAll('.mf-flight-layer').length }));
    check('reparent: destroy() restores the original DOM exactly', gone.html === gone.srcHtml && gone.layer === 0, `${gone.html}\n   vs ${gone.srcHtml}`);
    await p.closeAll();
  }
  /* 10. a custom scroll container */
  {
    const body = `<div id="scroller" style="height:700px;overflow:auto;position:relative"><section id="s1" class="scene" style="overflow:hidden"><div id="src" class="slot"><div id="img"></div></div></section><section id="s2" class="scene"><div id="dst" class="slot"></div></section><div id="tail"></div></div>`;
    const p = await fresh(page('', body));
    await setup(p, { scroller: '#scroller', ct: { strategy: 'auto' } });
    await p.evaluate(() => window.goto(0.5)); const m = await info(p);
    check('custom scroller: uses a flight layer inside the scroller', m.state === 'overlay' && m.hitsMoving, JSON.stringify(m));
    await p.evaluate(() => window.goto(1)); const e1 = await info(p), d = await dstRect(p);
    check('custom scroller: arrives on the destination', close(e1.cx, d.cx, 2) && close(e1.cy, d.cy, 2), `${JSON.stringify(e1)} ${JSON.stringify(d)}`);
    await p.closeAll();
  }
} finally { await browser.close(); }

console.log(results.join('\n'));
console.log(`\n${passed} passed, ${failed} failed (runtime loaded as: ${VARIANT})`);
process.exit(failed ? 1 : 0);
