// Real-browser parity: the exported lightweight runtime vs the preview engine, compared on computed styles at fixed points of a transition.
// Not part of `npm test` (needs a browser).  Run:  npm i -D playwright && npx playwright install chromium
//   node --import ./tests/register.mjs --experimental-strip-types tests/browser/export-parity.mjs
// Set PLAYWRIGHT_PATH to a playwright entry file if it is installed somewhere else.
import { initialProject, normalizeProject } from '../../src/lib/model.ts';
import { RUNTIME_CSS } from '../../src/lib/runtime-css.ts';
import { selectPlan } from '../../src/lib/export/tiers.ts';
import { liteEngine, fullEngine } from '../../src/lib/export/engine.ts';
import { liteConfig } from '../../src/lib/export/runtime-config.ts';
import { liteCss } from '../../src/lib/export/css.ts';

let pw;
try { pw = await import(process.env.PLAYWRIGHT_PATH || 'playwright'); } catch { console.error('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium'); process.exit(2); }
const { chromium } = pw.default || pw;

const W = 800, H = 450;
const project = (over = {}) => {
  const b = initialProject();
  const slides = b.slides.map((s, i) => ({ ...s, image: '', color: ['#2a3640', '#403a2a', '#2a4033', '#40302a', '#2a2f40', '#33402a'][i % 6] }));
  return normalizeProject({ ...b, slides, layout: 'standard', motion: 'slide', autoplay: false, ...over, nav: { ...b.nav, ...(over.nav || {}) }, fx: { ...b.fx, ...(over.fx || {}) } });
};
const page = (css, engine, config, extra = '') => `<!doctype html><meta charset=utf-8><style>${css}\nbody{margin:0}#c{width:${W}px;--mf-ratio:${W} / ${H}}</style><div id=c></div><script>${engine}\nwindow.api=createCarousel(document.getElementById('c'),${JSON.stringify(config)});${extra}</script>`;

const read = (p) => p.evaluate(() => [...document.querySelectorAll('.mf-card')].map((c) => { const s = getComputedStyle(c); return { v: s.visibility, o: Math.round(parseFloat(s.opacity) * 1000) / 1000, t: s.transform, k: s.clipPath }; }));
const nums = (t) => (t.match(/-?\d*\.?\d+(?:e-?\d+)?/g) || []).map(Number);
const close = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= (Math.abs(v) <= 2 && Math.abs(b[i]) <= 2 ? 0.02 : 0.7));
const offstage = (t) => { const n = nums(t); return n.length === 6 ? Math.abs(n[4]) >= W - 1 || Math.abs(n[5]) >= H - 1 : false; };
function compare(label, ref, lite, out) {
  ref.forEach((r, i) => {
    const l = lite[i]; const visible = r.v === 'visible' || l.v === 'visible';
    // A card that is outside the viewport (or fully transparent) is invisible either way; only on-stage differences count.
    if (r.v !== l.v && ((r.v === 'visible' ? r : l).o > 0.01) && !offstage((r.v === 'visible' ? r : l).t)) out.push(`${label} card ${i}: visibility ${r.v} vs ${l.v}`);
    else if (visible && r.v === l.v && r.v === 'visible') {
      if (Math.abs(r.o - l.o) > 0.02) out.push(`${label} card ${i}: opacity ${r.o} vs ${l.o}`);
      if (!close(nums(r.t), nums(l.t))) out.push(`${label} card ${i}: transform ${r.t} vs ${l.t}`);
      if (r.k !== 'none' || l.k !== 'none') { if (!close(nums(r.k), nums(l.k))) out.push(`${label} card ${i}: clip-path differs`); }
    }
  });
}

const browser = await chromium.launch();
const failures = []; let checks = 0;

async function scenario(label, p, steps) {
  const plan = selectPlan(p);
  const lite = liteEngine(plan, false).code, full = fullEngine(false).code, cfg = liteConfig(p, plan);
  const mk = async (html) => { const pg = await browser.newPage({ viewport: { width: 900, height: 700 } }); await pg.clock.install({ time: 0 }); await pg.clock.pauseAt(16); await pg.setContent(html); await pg.clock.runFor(96); return pg; };
  const ref = await mk(page(RUNTIME_CSS, full, p)), cut = await mk(page(liteCss(p, plan, `${W} / ${H}`), lite, cfg));
  // 1. custom properties: the stylesheet-compiled look equals the engine's inline look
  const vars = (pg) => pg.evaluate(() => { const s = getComputedStyle(document.getElementById('c')), o = {}; for (const k of ['--mf-r', '--mf-shadow', '--mf-shadow-a', '--mf-ts', '--mf-stage', '--mf-text', '--mf-br']) o[k] = s.getPropertyValue(k).trim(); return o; });
  const [va, vb] = [await vars(ref), await vars(cut)]; checks++;
  for (const k of Object.keys(va)) if (va[k] !== vb[k]) failures.push(`${label}: ${k} ${va[k]} vs ${vb[k]}`);
  const sizes = async (pg) => pg.evaluate(() => { const r = document.getElementById('c').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
  checks++; const [sa, sb] = [await sizes(ref), await sizes(cut)]; if (sa.join() !== sb.join()) failures.push(`${label}: size ${sa} vs ${sb}`);
  const issues = [];
  compare(label + ' @rest', await read(ref), await read(cut), issues); checks++;
  const dur = p.duration;
  for (const step of steps) {
    // step = { go: 1 | goto: n, at: [ms...] }  (ms multiples of 16, measured from the call)
    await ref.evaluate((s) => (s.go !== undefined ? window.api.go(s.go) : window.api.goTo(s.goto)), step);
    await cut.evaluate((s) => (s.go !== undefined ? window.api.go(s.go) : window.api.goTo(s.goto)), step);
    let elapsed = 0;
    for (const at of step.at) {
      await ref.clock.runFor(at - elapsed); elapsed = at;
      // the compositor-driven path is scrubbed through the Web Animations timeline; the JS path uses the fake clock like the engine
      const scrubbed = await cut.evaluate((t) => { const a = document.getAnimations().filter((x) => !(x instanceof CSSTransition)); a.forEach((x) => { x.pause(); x.currentTime = t; }); return a.length; }, at);
      if (!scrubbed) await cut.clock.runFor(at - (cut.__e || 0)), (cut.__e = at);
      compare(`${label} ${step.go !== undefined ? 'go(' + step.go + ')' : 'goTo(' + step.goto + ')'} @${at}ms`, await read(ref), await read(cut), issues); checks++;
    }
    cut.__e = 0;
    if (step.keep) continue; // leave the move running so the next step interrupts it
    // let both settle, then compare the resting state (animations are cancelled on finish; resume real time for the WAAPI path)
    const settle = Math.ceil((dur * 2 + 400) / 16) * 16; // whole frames, so the next step starts on a frame boundary
    await ref.clock.runFor(settle);
    await cut.evaluate(() => document.getAnimations().filter((x) => !(x instanceof CSSTransition)).forEach((x) => x.finish())); await cut.waitForTimeout(120); await cut.clock.runFor(settle);
    compare(`${label} settled`, await read(ref), await read(cut), issues); checks++;
  }
  const usedWaapi = plan.flags.waapi; failures.push(...issues);
  console.log(`${issues.length ? '✗' : '✓'} ${label.padEnd(34)} tier ${plan.tier}  ${usedWaapi ? 'WAAPI' : 'JS tween'}  ${issues.length ? issues.length + ' differences' : ''}`);
  await ref.close(); await cut.close();
}

const at = (n) => Array.from({ length: n }, (_, i) => 16 * Math.round(((i + 1) / (n + 1)) * 56));
const still = { nav: { drag: false, touch: false, wheel: false } };
for (const motion of ['slide', 'fade', 'zoom', 'lift']) await scenario(`${motion} (CSS-driven)`, project({ motion, ...still }), [{ go: 1, at: at(4) }, { go: -1, at: at(4) }]);
await scenario('slide + drag enabled', project({ motion: 'slide' }), [{ go: 1, at: at(3) }]);
await scenario('slide, vertical layout', project({ layout: 'vertical', ...still }), [{ go: 1, at: at(3) }]);
await scenario('slide, 35° angle', project({ angle: 35, ...still }), [{ go: 1, at: at(3) }]);
await scenario('fade → zoom (motionOut)', project({ motion: 'fade', motionOut: 'zoom', ...still }), [{ go: 1, at: at(3) }]);
for (const easing of ['Linear', 'Expo out', 'Spring', 'Quart in out']) await scenario(`slide, easing ${easing}`, project({ easing, ...still }), [{ go: 1, at: at(4) }]);
await scenario('slide, custom bezier', project({ easing: 'Custom', bezier: [0.1, 0.9, 0.2, 1.2], ...still }), [{ go: 1, at: at(4) }]);
await scenario('slide, delay 160ms', project({ fx: { delay: 160 }, ...still }), [{ go: 1, at: [96, 208, 400] }]);
await scenario('multi-slide jump goTo(3)', project({ motion: 'fade', ...still }), [{ goto: 3, at: at(4) }]);
for (const motion of ['flip', 'tilt', 'zoomthrough', 'depthpush', 'blur', 'parallax', 'wipe', 'circle']) await scenario(`${motion} (JS tween)`, project({ motion, ...still }), [{ go: 1, at: at(3) }]);
for (const layout of ['centered', 'coverflow', 'stack', 'spotlight', 'multi']) await scenario(`layout ${layout}`, project({ layout, ...still }), [{ go: 1, at: at(3) }]);
// interruption: a second move requested halfway through the first must continue from where the first had got to
await scenario('interrupted slide', project({ motion: 'slide', ...still }), [{ go: 1, at: [400], keep: true }, { go: 1, at: at(3) }]);
await scenario('interrupted, reversed direction', project({ motion: 'fade', ...still }), [{ go: 1, at: [320], keep: true }, { go: -1, at: at(3) }]);
await scenario('interrupted three times', project({ motion: 'zoom', ...still }), [{ go: 1, at: [160], keep: true }, { go: 1, at: [208], keep: true }, { go: -1, at: [96], keep: true }, { go: 1, at: at(3) }]);

await browser.close();
console.log(`\n${checks} comparisons, ${failures.length} differences`);
failures.slice(0, 25).forEach((f) => console.log('  ' + f));
process.exit(failures.length ? 1 : 0);
