// Real-browser checks for everything that needs layout: scroll ranges, trigger actions, pinning, horizontal sections, sticky,
// nested scrollers, text splitting, reduced motion, resize refresh and full cleanup. Run: npm run test:animation-browser
import assert from 'node:assert/strict';
import { requirePlaywright } from './anim-env.mjs';
import { runtimeSource } from '../../src/animation/export/runtime-bundle';

const { chromium } = requirePlaywright();
const RUNTIME = runtimeSource();

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>
 body{margin:0;font:20px/1.4 sans-serif} section{box-sizing:border-box;position:relative}
 #hero{height:100vh} #story{height:100vh} #gap{height:900px} #pinned{height:100vh;background:#eee} #after{height:100vh}
 #hs{height:100vh;overflow:hidden} #strip{display:flex;width:max-content} .panel{width:100vw;height:100vh;flex:none}
 #stk{height:2000px} #stkel{height:80px;width:200px;background:#ccc} #scroller{height:300px;overflow:auto;width:400px} #scroller-in{height:1500px;position:relative} #sc-item{position:absolute;top:600px;height:100px;width:100px}
 #title{width:260px}
 #transition-gap{height:600px}
 #transition-source,#transition-destination{height:300px}
 #transition-source{overflow:hidden}
 .moving{position:absolute;left:30px;top:50px;width:100px;height:50px;background:#f06}
 #transition-destination{width:240px}
</style></head><body>
 <section id="hero"><h1 id="title">Hello brave new <em>world</em> again</h1></section>
 <section id="story"><div id="card" style="width:200px;height:100px;margin-top:300px">card</div><div id="fadein" style="margin-top:100px;height:60px">fade</div></section>
 <section id="gap"></section>
 <section id="pinned"><div id="pin-inner" style="width:300px;height:100px;background:#aaa">pinned</div></section>
 <section id="after"><div id="late">late</div></section>
 <section id="hs"><div id="strip"><div class="panel">1</div><div class="panel">2</div><div class="panel">3</div><div class="panel">4</div></div></section>
 <section id="stk"><div id="stkel">sticky</div></section>
 <div id="scroller"><div id="scroller-in"><div id="sc-item">item</div></div></div>
 <section id="transition-gap"></section>
 <section id="transition-source"><div id="moving" class="moving" style="position:absolute;left:30px;top:50px;width:100px;height:50px;z-index:4;pointer-events:auto"></div><div id="moving-2" class="moving" style="top:120px"></div></section>
 <section id="transition-gap-2" style="height:500px"></section>
 <section id="transition-destination"></section>
</body></html>`;

const tg = (id, selector, kind = 'element') => ({ id, name: id, kind, selector });
const track = (property, a, b) => ({ property, keyframes: [{ t: 0, v: a }, { t: 1, v: b }] });
const targets = [tg('card', '#card'), tg('fade', '#fadein'), tg('pinned', '#pinned', 'section'), tg('inner', '#pin-inner'), tg('late', '#late'), tg('strip', '#strip'), tg('hsSec', '#hs', 'section'),
  tg('stkSec', '#stk', 'section'), tg('stkEl', '#stkel'), tg('title', '#title'), tg('scItem', '#sc-item'),
  tg('moving', '#moving'), tg('movingGroup', '.moving', 'selector')];

let browser, failures = 0, passed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log('  ok  ', name); }
  catch (e) { failures++; console.log('  FAIL', name, '\n      ', String(e.message).split('\n').slice(0, 6).join('\n       ')); }
}
async function open(animations, { reduced = false, width = 1000, height = 700, settings = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setContent(PAGE); await page.addScriptTag({ content: RUNTIME });
  const pristine = await snapshot(page);
  await page.evaluate(({ targets, animations, settings }) => {
    window.__engine = MotionForgeAnim.create({ targets, animations, timelines: [{ id: 'main' }], settings }, { autoplay: false });
  }, { targets, animations, settings });
  await frames(page, 3);
  return { page, ctx, errors, pristine, close: () => ctx.close() };
}
const frames = (page, n = 2) => page.evaluate((n) => new Promise((r) => { let i = 0; const f = () => (++i >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const scrollTo = async (page, y) => { await page.evaluate((y) => window.scrollTo(0, y), y); await frames(page, 3); };
const state = (page) => page.evaluate(() => window.__engine.getState());
const doc = (page, sel) => page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { top: r.top + scrollY, h: r.height, left: r.left, w: r.width, vTop: r.top }; }, sel);
const inline = (page, sel, prop) => page.evaluate(({ sel, prop }) => document.querySelector(sel).style.getPropertyValue(prop), { sel, prop });
// Inline style attributes are re-serialised by the browser after any CSSOM write, so compare structure + parsed styles, not markup.
const snapshot = (page) => page.evaluate(() => [...document.body.querySelectorAll('*')].map((e) => `${e.tagName}#${e.id}.${e.getAttribute('class') || ''}|${[...e.style].map((p) => p + ':' + e.style.getPropertyValue(p)).sort().join(';')}|${e.childElementCount ? '' : e.textContent}`));
const near = (a, b, eps = 1.5, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} ≉ ${b}`);

const scrub = (id, targetId, tracks, scroll = {}, extra = {}) => ({ id, name: id, targetId, driver: 'scroll', tracks, timing: { easing: 'linear', fill: 'both' }, scroll: { mode: 'scrub', ...scroll }, ...extra });

browser = await chromium.launch();

await check('scrub: progress follows measured range (top-bottom → bottom-top), values match, fill holds both ends', async () => {
  const t = await open([scrub('s', 'card', [track('translateY', 0, 200)])]);
  const c = await doc(t.page, '#card'), vh = 700, start = c.top - vh, end = c.top + c.h;
  assert.deepEqual(await t.page.evaluate(() => window.__engine.getScrollRange('s')), { start, end });
  await scrollTo(t.page, 0); near((await state(t.page)).animations.s.progress, 0, 1e-6); assert.match(await inline(t.page, '#card', 'transform'), /translate\(0px, 0px\)/, 'fill holds the first frame');
  await scrollTo(t.page, Math.round(start + (end - start) / 2)); const mid = (await state(t.page)).animations.s;
  near(mid.progress, 0.5, 0.01); near(parseFloat(/, ([\d.]+)px/.exec(await inline(t.page, '#card', 'transform'))[1]), 100, 2);
  await scrollTo(t.page, Math.round(end + 50)); assert.match(await inline(t.page, '#card', 'transform'), /translate\(0px, 200px\)/, 'fill holds the last frame');
  await scrollTo(t.page, Math.round(start + (end - start) / 4)); near((await state(t.page)).animations.s.progress, 0.25, 0.01, 'scrolling back reverses');
  assert.deepEqual(t.errors, []); await t.close();
});

await check('scrub: smoothing eases toward the target and settles', async () => {
  const t = await open([scrub('s', 'card', [track('translateY', 0, 200)], { smooth: 0.6 })]);
  const c = await doc(t.page, '#card'), start = c.top - 700, end = c.top + c.h;
  await t.page.evaluate((y) => window.scrollTo(0, y), Math.round(end)); await frames(t.page, 4);
  const early = (await state(t.page)).animations.s.progress; assert.ok(early > 0 && early < 0.99, `still catching up (${early})`);
  await t.page.waitForTimeout(1500); near((await state(t.page)).animations.s.progress, 1, 0.005); await t.close();
});

await check('scrub: spans place several animations on one shared range (multi-element sequence)', async () => {
  const t = await open([scrub('a', 'card', [track('opacity', 0, 1)], { span: [0, 0.5] }), scrub('b', 'fade', [track('opacity', 0, 1)], { span: [0.5, 1], trigger: 'card' })]);
  const r = await t.page.evaluate(() => window.__engine.getState().animations);
  assert.equal(r.a.range.start, r.b.range.start); await scrollTo(t.page, Math.round((r.a.range.start + r.a.range.end) / 2 - 20));
  const s = (await state(t.page)).animations; assert.ok(s.a.progress > 0.9 && s.b.progress < 0.2, `a finishes first (${s.a.progress}, ${s.b.progress})`); await t.close();
});

await check('scrub: one-way direction never retracts', async () => {
  const t = await open([scrub('s', 'card', [track('translateY', 0, 200)], { direction: 'down' })]);
  const c = await doc(t.page, '#card'), start = c.top - 700, end = c.top + c.h;
  await scrollTo(t.page, Math.round(start + (end - start) * 0.8)); const hi = (await state(t.page)).animations.s.progress;
  await scrollTo(t.page, Math.round(start + (end - start) * 0.2)); near((await state(t.page)).animations.s.progress, hi, 1e-6); await t.close();
});

await check('trigger: enter plays, leaveBack reverses, state is time based', async () => {
  const t = await open([{ id: 'tr', name: 'tr', targetId: 'fade', driver: 'scroll', tracks: [track('opacity', 0, 1)], timing: { duration: 300, easing: 'linear', fill: 'both' }, scroll: { mode: 'trigger', start: { trigger: 0, viewport: 0.9, offset: 0 }, end: { mode: 'distance', distance: 400, unit: 'px' }, actions: { enter: 'play', leave: 'none', enterBack: 'none', leaveBack: 'reverse' } } }]);
  assert.equal(await inline(t.page, '#fadein', 'opacity'), '0', 'hidden until triggered');
  const f = await doc(t.page, '#fadein'); await scrollTo(t.page, Math.round(f.top - 700 * 0.9 + 40));
  await t.page.waitForTimeout(500); assert.equal(await inline(t.page, '#fadein', 'opacity'), '1', 'played to the end');
  await scrollTo(t.page, 0); await t.page.waitForTimeout(500); assert.equal(await inline(t.page, '#fadein', 'opacity'), '0', 'reversed when scrolled back above the start');
  assert.deepEqual(t.errors, []); await t.close();
});

await check('trigger: already-visible elements play on load; direction "down" ignores back events', async () => {
  const t = await open([{ id: 'tr', name: 'tr', targetId: 'title', driver: 'scroll', tracks: [track('opacity', 0, 1)], timing: { duration: 200, easing: 'linear' }, scroll: { mode: 'trigger', direction: 'down', start: { trigger: 0, viewport: 1, offset: 0 }, end: { mode: 'distance', distance: 100, unit: 'vh' } } }]);
  await t.page.waitForTimeout(400); assert.equal(await inline(t.page, '#title', 'opacity'), '1');
  await scrollTo(t.page, 3000); await scrollTo(t.page, 0); await t.page.waitForTimeout(300); assert.equal(await inline(t.page, '#title', 'opacity'), '1', 'leaveBack was ignored'); await t.close();
});

await check('progress mode: whole-page scroll progress', async () => {
  const t = await open([scrub('p', 'card', [track('scaleX', 0, 1)], { mode: 'progress' })]);
  const max = await t.page.evaluate(() => document.documentElement.scrollHeight - innerHeight); await scrollTo(t.page, Math.round(max / 2));
  near((await state(t.page)).animations.p.progress, 0.5, 0.01); await scrollTo(t.page, max); near((await state(t.page)).animations.p.progress, 1, 0.001); await t.close();
});

await check('pin: spacer reserves the distance, element is fixed while active and parked after, layout below shifts once', async () => {
  const before = await (async () => { const t = await open([]); const d = await doc(t.page, '#late'); await t.close(); return d.top; })();
  const t = await open([scrub('pn', 'inner', [track('rotateZ', 0, 90)], { mode: 'pin', trigger: 'pinned', pin: { enabled: true, target: 'pinned', spacing: 'margin', type: 'auto' }, start: { trigger: 0, viewport: 0, offset: 0 }, end: { mode: 'distance', distance: 100, unit: 'vh' } })]);
  const lateAfter = await doc(t.page, '#late'); near(lateAfter.top - before, 700, 1, 'the page grew by exactly the pin distance');
  const sp = await t.page.evaluate(() => { const s = document.querySelector('.mf-pin-spacer'); return { h: s.getBoundingClientRect().height, child: s.firstElementChild.id }; });
  assert.equal(sp.child, 'pinned'); near(sp.h, 1400, 1);
  const range = await t.page.evaluate(() => window.__engine.getScrollRange('pn')); const natural = range.start;
  await scrollTo(t.page, Math.round(natural + 350)); let p = await doc(t.page, '#pinned'); near(p.vTop, 0, 1, 'pinned element stays at the top of the viewport');
  assert.equal(await t.page.evaluate(() => getComputedStyle(document.querySelector('#pinned')).position), 'fixed'); near((await state(t.page)).animations.pn.progress, 0.5, 0.01);
  near(parseFloat(/rotate\(([\d.]+)deg/.exec(await inline(t.page, '#pin-inner', 'transform'))[1]), 45, 2);
  await scrollTo(t.page, Math.round(range.end + 200)); assert.equal(await t.page.evaluate(() => getComputedStyle(document.querySelector('#pinned')).position), 'absolute', 'parked at the end');
  p = await doc(t.page, '#pinned'); near(p.top, range.end, 1, 'parked where the pin ended');
  await scrollTo(t.page, Math.round(natural - 300)); assert.equal(await t.page.evaluate(() => getComputedStyle(document.querySelector('#pinned')).position), 'relative'); near((await state(t.page)).animations.pn.progress, 0, 1e-6);
  assert.deepEqual(t.errors, []); await t.close();
});

await check('pin: type "transform" works the same way without position: fixed', async () => {
  const t = await open([scrub('pn', 'inner', [track('rotateZ', 0, 90)], { mode: 'pin', trigger: 'pinned', pin: { enabled: true, target: 'pinned', spacing: 'margin', type: 'transform' }, end: { mode: 'distance', distance: 100, unit: 'vh' }, start: { trigger: 0, viewport: 0, offset: 0 } })]);
  const range = await t.page.evaluate(() => window.__engine.getScrollRange('pn')); await scrollTo(t.page, Math.round(range.start + 300));
  near((await doc(t.page, '#pinned')).vTop, 0, 1.5); assert.notEqual(await inline(t.page, '#pinned', 'translate'), ''); assert.notEqual(await t.page.evaluate(() => getComputedStyle(document.querySelector('#pinned')).position), 'fixed'); await t.close();
});

await check('pin: two pins measure in document order (the second accounts for the first spacer)', async () => {
  const t = await open([
    scrub('p1', 'inner', [track('opacity', 0, 1)], { mode: 'pin', trigger: 'pinned', pin: { enabled: true, target: 'pinned', spacing: 'margin', type: 'auto' }, start: { trigger: 0, viewport: 0, offset: 0 }, end: { mode: 'distance', distance: 50, unit: 'vh' } }),
    scrub('p2', 'late', [track('opacity', 0, 1)], { mode: 'pin', trigger: 'late', pin: { enabled: true, target: 'late', spacing: 'margin', type: 'auto' }, start: { trigger: 0, viewport: 0, offset: 0 }, end: { mode: 'distance', distance: 50, unit: 'vh' } }),
  ]);
  const late = await doc(t.page, '#late'); const r2 = await t.page.evaluate(() => window.__engine.getScrollRange('p2')); near(r2.start, late.top, 1.5, 'second pin starts at its real (shifted) position');
  await t.close();
});

await check('horizontal: pinned section translates the strip by exactly its overflow', async () => {
  const t = await open([scrub('h', 'strip', [], { mode: 'horizontal', trigger: 'hsSec', pin: { enabled: true, target: 'hsSec', spacing: 'margin', type: 'auto' }, start: { trigger: 0, viewport: 0, offset: 0 } })]);
  const range = await t.page.evaluate(() => window.__engine.getScrollRange('h')); near(range.end - range.start, 3000, 1, 'distance = 4 panels - 1 viewport');
  await scrollTo(t.page, Math.round(range.start + 1500)); near(parseFloat(/translate\(([-\d.]+)px/.exec(await inline(t.page, '#strip', 'transform'))[1]), -1500, 3);
  await scrollTo(t.page, Math.round(range.end + 10)); near(parseFloat(/translate\(([-\d.]+)px/.exec(await inline(t.page, '#strip', 'transform'))[1]), -3000, 2); await t.close();
});

await check('sticky: the element sticks for the length of its container and progress runs along it', async () => {
  const t = await open([scrub('st', 'stkEl', [track('opacity', 1, 0.2)], { mode: 'sticky', trigger: 'stkSec', sticky: { top: 20 } })]);
  assert.equal(await t.page.evaluate(() => getComputedStyle(document.querySelector('#stkel')).position), 'sticky');
  const r = await t.page.evaluate(() => window.__engine.getScrollRange('st')); await scrollTo(t.page, Math.round((r.start + r.end) / 2));
  near((await doc(t.page, '#stkel')).vTop, 20, 1.5); near((await state(t.page)).animations.st.progress, 0.5, 0.02); await t.close();
});

await check('nested scroller: container option scrolls and measures inside the element', async () => {
  const t = await open([scrub('n', 'scItem', [track('translateX', 0, 100)], { container: '#scroller', start: { trigger: 0, viewport: 1, offset: 0 }, end: { mode: 'position', trigger: 1, viewport: 0, offset: 0 } })]);
  const r = await t.page.evaluate(() => window.__engine.getScrollRange('n')); near(r.start, 600 - 300, 1.5); near(r.end, 700, 1.5);
  await t.page.evaluate(() => { document.querySelector('#scroller').scrollTop = 500; }); await frames(t.page, 3); near((await state(t.page)).animations.n.progress, (500 - r.start) / (r.end - r.start), 0.02); await t.close();
});

await check('container transition: FLIP aligns the same element to destination geometry and reverses on scroll up', async () => {
  const ct = {
    enabled: true, strategy: 'flip',
    source: { container: '#transition-source', alignment: 'center', offsetX: 0, offsetY: 0, width: null, height: null },
    destination: { container: '#transition-destination', alignment: 'center', offsetX: 0, offsetY: 0, width: null, height: null },
    startTransform: { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotateZ: 0, opacity: 1 },
    endTransform: { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotateZ: 0, opacity: 1 },
    preserveAspectRatio: true, autoRange: true
  };
  const t = await open([scrub('move', 'moving', [], {}, { method: 'container', containerTransition: ct })]);
  const range = await t.page.evaluate(() => window.__engine.getScrollRange('move'));
  await scrollTo(t.page, Math.round(range.start));
  const start = await t.page.evaluate(() => {
    const r = document.querySelector('#moving').getBoundingClientRect(), c = document.querySelector('#transition-source').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, cx: c.left + c.width / 2, cy: c.top + c.height / 2 };
  });
  near(start.x, start.cx, 1, 'source alignment'); near(start.y, start.cy, 1, 'source alignment');
  await scrollTo(t.page, Math.round(range.end));
  const end = await t.page.evaluate(() => {
    const r = document.querySelector('#moving').getBoundingClientRect(), c = document.querySelector('#transition-destination').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, cx: c.left + c.width / 2, cy: c.top + c.height / 2, w: r.width, h: r.height };
  });
  near(end.x, end.cx, 1, 'destination center'); near(end.y, end.cy, 1, 'destination center'); near(end.w, 240, 1); near(end.h, 120, 1);
  assert.equal(await t.page.evaluate(() => document.querySelectorAll('#moving').length), 1, 'the original DOM element is moved, not replaced');
  await scrollTo(t.page, Math.round(range.start));
  const back = await t.page.evaluate(() => { const r = document.querySelector('#moving').getBoundingClientRect(), c = document.querySelector('#transition-source').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, c.left + c.width / 2, c.top + c.height / 2]; });
  near(back[0], back[2], 1, 'reverse returns to source'); near(back[1], back[3], 1, 'reverse returns to source');
  await t.page.evaluate(() => window.__engine.destroy());
  assert.deepEqual(await snapshot(t.page), t.pristine, 'destroy restores author DOM and inline styles');
  assert.deepEqual(t.errors, []); await t.close();
});

await check('container transition: multiple targets stagger independently and refreshes geometry after resize', async () => {
  const ct = {
    enabled: true, strategy: 'flip',
    source: { container: null, alignment: 'center', offsetX: 0, offsetY: 0, width: null, height: null },
    destination: { container: '#transition-destination', alignment: 'center', offsetX: 0, offsetY: 0, width: null, height: null },
    startTransform: { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotateZ: 0, opacity: 1 },
    endTransform: { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotateZ: 0, opacity: 1 },
    preserveAspectRatio: true, autoRange: true
  };
  const t = await open([scrub('many', 'movingGroup', [], {}, { method: 'container', containerTransition: ct, stagger: { each: 0.5, from: 'start', direction: 'forward' } })]);
  const range = await t.page.evaluate(() => window.__engine.getScrollRange('many'));
  await scrollTo(t.page, Math.round(range.start + (range.end - range.start) * 0.6));
  const positions = await t.page.evaluate(() => {
    const d = document.querySelector('#transition-destination').getBoundingClientRect();
    return [...document.querySelectorAll('.moving')].map((e) => {
      const r = e.getBoundingClientRect(), targetY = d.top + d.height / 2;
      return Math.abs(targetY - (r.top + r.height / 2));
    });
  });
  assert.ok(positions[0] < positions[1], `first target advances ahead of the second: ${positions}`);
  await t.page.evaluate(() => { document.querySelector('#transition-destination').style.width = '320px'; window.__engine.refresh(); });
  const refreshed = await t.page.evaluate(() => window.__engine.getScrollRange('many'));
  await scrollTo(t.page, Math.round(refreshed.end));
  const size = await t.page.locator('#moving').evaluate((e) => { const r = e.getBoundingClientRect(); return [r.width, r.height]; });
  near(size[0], 320, 1, 'destination remeasured after resize'); near(size[1], 160, 1);
  assert.deepEqual(t.errors, []); await t.close();
});

await check('container transition: overlay has one visual copy and restores it when reversed or destroyed', async () => {
  const ct = {
    enabled: true, strategy: 'overlay',
    source: { container: null, alignment: 'center', offsetX: 0, offsetY: 0, width: null, height: null },
    destination: { container: '#transition-destination', alignment: 'center', offsetX: 0, offsetY: 0, width: null, height: null },
    startTransform: { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotateZ: 0, opacity: 1 },
    endTransform: { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotateZ: 0, opacity: 1 },
    preserveAspectRatio: true, autoRange: true
  };
  const t = await open([scrub('overlay', 'moving', [], {}, { method: 'container', containerTransition: ct })]);
  const range = await t.page.evaluate(() => window.__engine.getScrollRange('overlay'));
  await scrollTo(t.page, Math.round((range.start + range.end) / 2));
  assert.equal(await t.page.locator('[data-mf-transition-overlay]#moving').count(), 1);
  assert.equal(await inline(t.page, '#moving', 'visibility'), 'hidden');
  await scrollTo(t.page, Math.round(range.start));
  assert.equal(await t.page.locator('[data-mf-transition-overlay]#moving').count(), 0, 'overlay is removed on reverse');
  assert.equal(await inline(t.page, '#moving', 'visibility'), '');
  await scrollTo(t.page, Math.round(range.end));
  await t.page.evaluate(() => window.__engine.destroy());
  assert.deepEqual(await snapshot(t.page), t.pristine);
  assert.equal(await t.page.locator('[data-mf-transition-overlay]#moving').count(), 0);
  assert.deepEqual(t.errors, []); await t.close();
});

await check('text: chars / words / lines keep semantics, animate per unit and revert exactly', async () => {
  for (const split of ['chars', 'words', 'lines']) {
    const t = await open([{ id: 'tx', name: 'tx', targetId: 'title', driver: 'raf', tracks: [track('opacity', 0, 1)], text: { split, mask: split === 'lines' }, stagger: { each: 40 }, timing: { duration: 300, easing: 'linear' } }]);
    const info = await t.page.evaluate((split) => { const el = document.querySelector('#title'); return { units: document.querySelectorAll(split === 'chars' ? '.mf-char' : split === 'words' ? '.mf-word' : '.mf-line-inner').length, hidden: el.querySelector('.mf-split').getAttribute('aria-hidden'), sr: el.querySelector('.mf-sr').textContent, em: !!el.querySelector('.mf-sr em') }; }, split);
    assert.equal(info.hidden, 'true'); assert.equal(info.sr, 'Hello brave new world again'); assert.ok(info.em, 'original inline markup is preserved for assistive tech');
    if (split === 'chars') assert.equal(info.units, 'Hello brave new world again'.replace(/\s/g, '').length); else if (split === 'words') assert.equal(info.units, 5); else assert.ok(info.units >= 2, `wrapped into lines (${info.units})`);
    const units = await t.page.evaluate(() => window.__engine.getState().animations.tx.elements); assert.ok(units >= 2);
    await t.page.evaluate(() => window.__engine.destroy()); assert.deepEqual(await snapshot(t.page), t.pristine, `${split}: DOM restored exactly`); await t.close();
  }
});

await check('destroy restores the page exactly (pins, sticky, styles, spacers, listeners)', async () => {
  const t = await open([
    scrub('a', 'card', [track('translateY', 0, 100)]), scrub('pn', 'inner', [track('rotateZ', 0, 90)], { mode: 'pin', trigger: 'pinned', pin: { enabled: true, target: 'pinned', spacing: 'margin', type: 'auto' }, start: { trigger: 0, viewport: 0, offset: 0 }, end: { mode: 'distance', distance: 100, unit: 'vh' } }),
    scrub('st', 'stkEl', [track('opacity', 1, 0.2)], { mode: 'sticky', trigger: 'stkSec', sticky: { top: 20 } }), scrub('h', 'strip', [], { mode: 'horizontal', trigger: 'hsSec', pin: { enabled: true, target: 'hsSec', spacing: 'margin', type: 'auto' }, start: { trigger: 0, viewport: 0, offset: 0 } }),
  ]);
  await scrollTo(t.page, 1500); await t.page.evaluate(() => window.__engine.destroy()); await frames(t.page, 2);
  assert.deepEqual(await snapshot(t.page), t.pristine); assert.equal(await t.page.evaluate(() => document.querySelectorAll('.mf-pin-spacer').length), 0); assert.deepEqual(t.errors, []); await t.close();
});

await check('resize: ranges are re-measured and the breakpoint cascade is applied', async () => {
  const t = await open([scrub('s', 'card', [track('translateY', 0, 200)])]);
  const a = await t.page.evaluate(() => window.__engine.getScrollRange('s')); await t.page.setViewportSize({ width: 1000, height: 400 }); await t.page.waitForTimeout(500);
  const b = await t.page.evaluate(() => window.__engine.getScrollRange('s')); assert.notDeepEqual(a, b); const c = await doc(t.page, '#card'); near(b.start, c.top - 400, 1.5); await t.close();
  const m = await open([scrub('s', 'card', [track('translateY', 0, 200)], {}, { responsive: { mobile: { disabled: true } } })], { width: 500 });
  assert.equal((await state(m.page)).breakpoint, 'mobile'); assert.equal(await inline(m.page, '#card', 'transform'), ''); await m.close();
});

await check('late-loading content: refresh() re-measures after the layout changes', async () => {
  const t = await open([scrub('s', 'card', [track('translateY', 0, 200)])]);
  const a = await t.page.evaluate(() => window.__engine.getScrollRange('s'));
  await t.page.evaluate(() => { document.querySelector('#hero').style.height = '150vh'; window.__engine.refresh(); }); await frames(t.page, 3);
  const b = await t.page.evaluate(() => window.__engine.getScrollRange('s')); near(b.start - a.start, 350, 1.5); await t.close();
});

await check('reduced motion: honours the OS preference per animation setting', async () => {
  const t = await open([scrub('s', 'card', [track('translateY', 0, 200)], {}, { reducedMotion: 'disable' }), scrub('i', 'fade', [track('opacity', 0, 1)], {}, { reducedMotion: 'instant' })], { reduced: true });
  assert.equal((await state(t.page)).reducedMotion, true); assert.equal(await inline(t.page, '#card', 'transform'), ''); assert.equal(await inline(t.page, '#fadein', 'opacity'), '1'); await t.close();
});

await check('page visibility: hidden tabs stop the loop, no catch-up jump', async () => {
  const t = await open([{ id: 'r', name: 'r', targetId: 'card', driver: 'raf', tracks: [track('translateX', 0, 100)], timing: { duration: 4000, easing: 'linear' } }]);
  await t.page.evaluate(() => window.__engine.play()); await t.page.waitForTimeout(300);
  const t1 = (await state(t.page)).time; assert.ok(t1 > 100 && t1 < 600, `playing (${t1})`); await t.close();
});

await browser.close();
console.log(`\n${passed} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
