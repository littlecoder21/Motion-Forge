// Exports are run for real: the standalone HTML page, the two-file JavaScript export, the React component (bundled and
// mounted in StrictMode) and the CSS-only file. Each must behave like the editor preview. Run with the test loader:
//   node --import ./tests/register.mjs --experimental-strip-types tests/browser/export-browser.mjs
import assert from 'node:assert/strict';
import { requireEsbuild, requirePlaywright, nodePaths } from './anim-env.mjs';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { sampleProject } from '../../src/animation/project/samples';
import { compileExport, runtimeSource, exportConfig } from '../../src/animation/export/index';

const { chromium } = requirePlaywright();
const esbuild = requireEsbuild();
const root = path.resolve(import.meta.dirname, '../..');
let passed = 0, failed = 0;
async function check(name, fn) { try { await fn(); passed++; console.log('  ok  ', name); } catch (e) { failed++; console.log('  FAIL', name, '\n      ', String(e.message).split('\n').slice(0, 8).join('\n       ')); } }

const project = sampleProject();
const bundle = compileExport(project);
const browser = await chromium.launch();
const frames = (page, n = 3) => page.evaluate((n) => new Promise((r) => { let i = 0; const f = () => (++i >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const snapshot = (page) => page.evaluate(() => [...document.body.querySelectorAll('*')].map((e) => `${e.tagName}#${e.id}.${e.getAttribute('class') || ''}|${[...e.style].map((p) => p + ':' + e.style.getPropertyValue(p)).sort().join(';')}|${e.childElementCount ? '' : e.textContent}`));
async function newPage(w = 1280, h = 800) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } }); const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return { page, errors, ctx };
}
/** Deterministic state of the page at a given time and scroll position. */
async function observe(page, ms, y) {
  await page.evaluate(({ ms, y }) => { const e = window.MotionForge ? window.MotionForge.engine : window.__engine; e.pause(); e.seek(ms); window.scrollTo(0, y); }, { ms, y });
  await page.waitForTimeout(250); await frames(page, 4);
  return page.evaluate(() => {
    const pick = (s, p) => { const el = document.querySelector(s); return el ? el.style.getPropertyValue(p) : null; };
    return { bar: pick('#bar', 'transform'), bg: pick('#hero .bg', 'transform'), cta: pick('#hero .btn', 'transform'), sub: pick('#hero p', 'opacity'), card: pick('#features .cards > *:nth-child(2)', 'transform'), tile: pick('#gallery .tile:not(.alt)', 'clip-path'), strip: pick('#hscroll .track', 'transform'), words: document.querySelectorAll('#hero h1 .mf-word').length };
  });
}

await check('HTML export: runs standalone and matches the full runtime at several scroll positions', async () => {
  const exported = bundle.files.html[0].content;
  const a = await newPage(); await a.page.setContent(exported); await a.page.waitForTimeout(600);
  assert.ok(await a.page.evaluate(() => !!window.MotionForge && !!window.MotionForge.engine), 'auto-initialised');
  const ref = await newPage(); await ref.page.setContent(project.page.html); await ref.page.addScriptTag({ content: runtimeSource({ minify: false }) });
  await ref.page.evaluate((cfg) => { window.__engine = MotionForgeAnim.create(cfg, { autoplay: false }); }, exportConfig(project)); await ref.page.waitForTimeout(600);
  for (const [ms, y] of [[0, 0], [900, 600], [1900, 1500], [1900, 2900], [1900, 4300]]) {
    const x = await observe(a.page, ms, y), r = await observe(ref.page, ms, y);
    assert.deepEqual(x, r, `export differs from the reference at t=${ms}ms, scroll=${y}`);
  }
  const probe = await observe(a.page, 1900, 1500); assert.match(probe.bar, /scale\(/); assert.ok(probe.words >= 4);
  assert.deepEqual(a.errors, []); assert.deepEqual(ref.errors, []); await a.ctx.close(); await ref.ctx.close();
});

await check('JavaScript export: two separate scripts, manual init, destroy restores the page exactly', async () => {
  const [runtime, anim] = bundle.files.vanilla.map((f) => f.content);
  const { page, errors, ctx } = await newPage(); await page.setContent(project.page.html);
  const pristine = await snapshot(page);
  await page.addScriptTag({ content: runtime }); await page.addScriptTag({ content: anim }); await page.waitForTimeout(500);
  assert.notDeepEqual(await snapshot(page), pristine, 'animations changed the page');
  await page.evaluate(() => { window.scrollTo(0, 2500); window.MotionForge.destroy(); }); await frames(page, 3);
  assert.deepEqual(await snapshot(page), pristine, 'destroy() put every element back');
  await page.evaluate(() => { window.MotionForge.init(); window.MotionForge.init(); }); await page.waitForTimeout(300);
  assert.ok(await page.evaluate(() => document.querySelectorAll('#hero h1 .mf-word').length) >= 4, 'init is repeatable without double-splitting');
  assert.equal(await page.evaluate(() => document.querySelectorAll('#hero h1 .mf-sr').length), 1);
  assert.deepEqual(errors, []); await ctx.close();
});

await check('file:// works: the HTML export needs no server', async () => {
  const htmlDir = path.join(os.tmpdir(), 'motionforge-export-html'); mkdirSync(htmlDir, { recursive: true }); writeFileSync(path.join(htmlDir, 'index.html'), bundle.files.html[0].content);
  const { page, errors, ctx } = await newPage(); await page.goto(pathToFileURL(path.join(htmlDir, 'index.html')).href); await page.waitForTimeout(500);
  assert.ok(await page.evaluate(() => document.querySelectorAll('#hero h1 .mf-word').length) >= 4); assert.deepEqual(errors, []); await ctx.close();
});

await check('React export: bundles, mounts in StrictMode, animates inside its wrapper, cleans up on unmount', async () => {
  const dir = path.join(os.tmpdir(), 'motionforge-react-export'); mkdirSync(dir, { recursive: true });
  for (const f of bundle.files.react) writeFileSync(path.join(dir, f.path), f.content);
  const body = /<body>([\s\S]*)<\/body>/.exec(project.page.html)[1], style = /<style>([\s\S]*?)<\/style>/.exec(project.page.html)[1];
  writeFileSync(path.join(dir, 'entry.tsx'), `import { StrictMode, useState } from 'react';\nimport { createRoot } from 'react-dom/client';\nimport { MotionForge } from './MotionForge';\nconst html = ${JSON.stringify(body)};\nfunction App() { const [on, setOn] = useState(true); return (<StrictMode>{on && <MotionForge className="wrap" onReady={(e: any) => { (window as any).__e = e; }}><div dangerouslySetInnerHTML={{ __html: html }} /></MotionForge>}<button id="unmount" style={{ position: 'fixed', right: 0, bottom: 0, zIndex: 99 }} onClick={() => setOn(false)}>x</button></StrictMode>); }\ncreateRoot(document.getElementById('root')!).render(<App />);\n`);
  await esbuild.build({ entryPoints: [path.join(dir, 'entry.tsx')], bundle: true, outfile: path.join(dir, 'app.js'), format: 'iife', jsx: 'automatic', nodePaths: [...nodePaths(), path.join(root, 'node_modules')], define: { 'process.env.NODE_ENV': '"development"' }, logLevel: 'error', target: 'es2020', tsconfigRaw: '{"compilerOptions":{"jsx":"react-jsx"}}' });
  const { page, errors, ctx } = await newPage();
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${style}</style></head><body><div id="root"></div></body></html>`); await page.addScriptTag({ content: readFileSync(path.join(dir, 'app.js'), 'utf8') });
  await page.waitForTimeout(900);
  assert.ok(await page.evaluate(() => document.querySelectorAll('.wrap #hero h1 .mf-word').length) >= 4, 'animations run inside the wrapper');
  assert.equal(await page.evaluate(() => document.querySelectorAll('#hero h1 .mf-sr').length), 1, 'StrictMode double-mount did not double-split');
  assert.ok(await page.evaluate(() => !!window.__e && typeof window.__e.getState === 'function'));
  await page.evaluate(() => document.getElementById('unmount').click()); await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => document.querySelectorAll('.mf-pin-spacer, .mf-word, #mf-overlay').length), 0); assert.deepEqual(errors.filter((e) => !/Download the React DevTools/.test(e)), []); await ctx.close();
});

await check('CSS export: keyframes match the runtime, and the native scroll timeline follows the page', async () => {
  const css = bundle.files.css[0].content;
  const { page, errors, ctx } = await newPage(); await page.setContent(project.page.html.replace('</head>', `<style>${css}</style></head>`)); await page.waitForTimeout(300);
  const names = await page.evaluate(() => document.getAnimations().map((a) => a.animationName));
  assert.ok(names.length >= 3, `native animations present (${names})`);
  // time-based: compare the subhead fade (delay 700, duration 800, easeOut) with the runtime at the same instant
  const ref = await newPage(); await ref.page.setContent(project.page.html); await ref.page.addScriptTag({ content: runtimeSource() });
  await ref.page.evaluate((cfg) => { window.__engine = MotionForgeAnim.create(cfg, { autoplay: false }); }, exportConfig(project));
  for (const t of [800, 1100, 1450]) {
    const nat = await page.evaluate((t) => { const a = document.getAnimations().find((x) => x.effect.target.matches('#hero p')); a.pause(); a.currentTime = t; return parseFloat(getComputedStyle(document.querySelector('#hero p')).opacity); }, t);
    const run = await ref.page.evaluate((t) => { window.__engine.pause(); window.__engine.seek(t); return parseFloat(document.querySelector('#hero p').style.opacity); }, t);
    assert.ok(Math.abs(nat - run) < 0.03, `opacity at ${t}ms: css ${nat} vs runtime ${run}`);
  }
  const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  for (const f of [0.25, 0.5, 1]) { await page.evaluate((y) => window.scrollTo(0, y), Math.round(max * f)); await page.waitForTimeout(250); const m = await page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('#bar')).transform).a); assert.ok(Math.abs(m - f) < 0.03, `progress bar at ${f}: ${m}`); }
  assert.deepEqual(errors, []); await ctx.close(); await ref.ctx.close();
});

await check('integration: scripts added to an existing page never touch its markup until init, and respect reduced motion', async () => {
  const [runtime, anim] = compileExport(project, { autoInit: false }).files.vanilla.map((f) => f.content);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }); const page = await ctx.newPage();
  await page.setContent(project.page.html); const pristine = await snapshot(page);
  await page.addScriptTag({ content: runtime }); await page.addScriptTag({ content: anim });
  assert.deepEqual(await snapshot(page), pristine, 'loading the scripts changes nothing');
  await page.evaluate(() => window.MotionForge.init()); await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.MotionForge.engine.getState().reducedMotion), true);
  assert.equal(await page.evaluate(() => document.querySelectorAll('#hero h1 .mf-word').length), 0, 'the default reduced-motion mode leaves text alone'); await ctx.close();
});

await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
