// Measured (not estimated) comparison of an export built with the lightweight runtime against the same project on the full engine.
// Real Chromium, real clock. Numbers depend on the machine; compare the two columns, not the absolute values.
//   node --import ./tests/register.mjs --experimental-strip-types tests/browser/export-bench.mjs
import { gzipSync } from 'node:zlib';
import { initialProject, normalizeProject } from '../../src/lib/model.ts';
import { RUNTIME_CSS } from '../../src/lib/runtime-css.ts';
import { selectPlan } from '../../src/lib/export/tiers.ts';
import { liteEngine, fullEngine } from '../../src/lib/export/engine.ts';
import { liteConfig } from '../../src/lib/export/runtime-config.ts';
import { liteCss } from '../../src/lib/export/css.ts';

let pw;
try { pw = await import(process.env.PLAYWRIGHT_PATH || 'playwright'); } catch { console.error('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium'); process.exit(2); }
const { chromium } = pw.default || pw;
const RUNS = Number(process.env.RUNS || 3);
const ONLY = process.env.ONLY || ''; // run a single scenario: 1, 2 or 3

const project = (n, over = {}) => {
  const b = initialProject();
  const slides = Array.from({ length: n }, (_, i) => ({ ...b.slides[i % b.slides.length], id: 's' + i, image: '', title: 'Slide ' + (i + 1), color: `hsl(${(i * 47) % 360} 30% 24%)` }));
  return normalizeProject({ ...b, slides, layout: 'standard', motion: 'slide', autoplay: false, ...over, nav: { ...b.nav, ...(over.nav || {}) } });
};
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const html = (css, engine, config) => `<!doctype html><meta charset=utf-8><style>${css}\nbody{margin:0}#c{width:900px;--mf-ratio:900 / 520}</style><div id=c></div>
<script>window.__raf=0;const _r=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=(f)=>_r((t)=>{window.__raf++;f(t)});
${engine}\nwindow.__t0=performance.now();window.api=createCarousel(document.getElementById('c'),${JSON.stringify(config)});window.__init=performance.now()-window.__t0;</script>`;

const browser = await chromium.launch();
async function open(h) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } }); const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable'); await page.setContent(h); await page.waitForTimeout(300);
  const m = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
  return { page, m };
}
async function measure(label, p, build) {
  const plan = selectPlan(p);
  const variants = { full: [RUNTIME_CSS, fullEngine(false).code, p], lite: [liteCss(p, plan, '900 / 520'), liteEngine(plan, false).code, liteConfig(p, plan)] };
  const out = {};
  for (const [name, [css, engine, cfg]] of Object.entries(variants)) {
    const idle = [], idleRaf = [], moves = [], init = [], longFrames = [], p95 = [];
    for (let r = 0; r < RUNS; r++) {
      let { page, m } = await open(html(css, engine, cfg));
      init.push(await page.evaluate(() => window.__init));
      // A. autoplay waiting: 3 s of which most is idle between slides
      await page.evaluate(() => window.api.setPlaying(true));
      await page.waitForTimeout(200); const a0 = await m(), r0 = await page.evaluate(() => window.__raf);
      await page.waitForTimeout(3000); const a1 = await m(), r1 = await page.evaluate(() => window.__raf);
      idle.push(((a1.ScriptDuration - a0.ScriptDuration) + (a1.RecalcStyleDuration - a0.RecalcStyleDuration) + (a1.LayoutDuration - a0.LayoutDuration)) * 1000); idleRaf.push(r1 - r0);
      await page.evaluate(() => window.api.setPlaying(false)); await page.waitForTimeout(1500);
      // B. six user-driven transitions, main-thread work only (no probe running)
      const b0 = await m();
      for (let i = 0; i < 6; i++) { await page.evaluate(() => window.api.go(1)); await page.waitForTimeout(1050); }
      const b1 = await m();
      moves.push(((b1.ScriptDuration - b0.ScriptDuration) + (b1.RecalcStyleDuration - b0.RecalcStyleDuration) + (b1.LayoutDuration - b0.LayoutDuration)) * 1000);
      // C. the same transitions with a frame-interval probe on the main thread
      await page.evaluate(() => { window.__d = []; let last = performance.now(); (function loop(t) { window.__d.push(t - last); last = t; window.__probe = _r(loop); })(performance.now()); });
      for (let i = 0; i < 5; i++) { await page.evaluate(() => window.api.go(1)); await page.waitForTimeout(1050); }
      const d = await page.evaluate(() => window.__d.slice(5)); d.sort((x, y) => x - y);
      longFrames.push(d.filter((x) => x > 24).length); p95.push(d[Math.floor(d.length * 0.95)]);
      await page.close();
    }
    out[name] = { init: median(init), idle: median(idle), idleRaf: median(idleRaf), moves: median(moves), long: median(longFrames), p95: median(p95), bytes: Buffer.byteLength(engine), gz: gzipSync(engine).length, css: Buffer.byteLength(css) };
  }
  const f = (x, d = 1) => x.toFixed(d);
  console.log(`\n${label}  (${p.slides.length} slides, plan: tier ${plan.tier} ${plan.tierName})`);
  console.log('                                         full engine     lightweight');
  const row = (n, a, b, d = 1, u = '') => console.log(`  ${n.padEnd(36)} ${(f(a, d) + u).padStart(12)} ${(f(b, d) + u).padStart(14)}`);
  row('JavaScript size', out.full.bytes / 1024, out.lite.bytes / 1024, 1, ' KB');
  row('JavaScript size, gzipped', out.full.gz / 1024, out.lite.gz / 1024, 1, ' KB');
  row('Stylesheet size', out.full.css / 1024, out.lite.css / 1024, 1, ' KB');
  row('Init (createCarousel) time', out.full.init, out.lite.init, 2, ' ms');
  row('Frame callbacks while autoplay waits (3 s)', out.full.idleRaf, out.lite.idleRaf, 0);
  row('Main-thread work, autoplay 3 s', out.full.idle, out.lite.idle, 1, ' ms');
  row('Main-thread work, 6 transitions', out.full.moves, out.lite.moves, 1, ' ms');
  row('Frames over 24 ms during transitions', out.full.long, out.lite.long, 0);
  row('p95 frame interval (main thread)', out.full.p95, out.lite.p95, 1, ' ms');
}
if (!ONLY || ONLY === '1') await measure('Slider with autoplay, drag on', project(10, { autoplay: true }));
if (!ONLY || ONLY === '2') await measure('Many slides', project(60, { autoplay: true }));
if (!ONLY || ONLY === '3') await measure('Fade, drag off (Tier 1)', project(10, { motion: 'fade', autoplay: true, nav: { drag: false, touch: false, wheel: false } }));
await browser.close();
