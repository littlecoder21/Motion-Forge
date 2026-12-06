// Pro effect pack on a real GPU pipeline (headless Chromium; WebGL2 through SwiftShader works without a GPU).
//   node tests/browser/studio-pro-gl.mjs            run all checks
//   MF_SHEET=out.png node tests/browser/studio-pro-gl.mjs   also write a contact sheet of every Pro preset (p = 0, .2 ... 1)
// Needs the `playwright` package with Chromium. Without it, or without WebGL, it says so and exits 0 so CI is not blocked.
import { writeFileSync } from 'node:fs';
import { loadPlaywright, registry, PAGE_SETUP } from './pro-harness.mjs';
import { PRO_PRESETS as P3 } from '../../src/lib/studio/presets-studio-3.js';
import { PRO_PRESETS_2 } from '../../src/lib/studio/presets-studio-4.js';
const PRO_PRESETS = [...P3, ...PRO_PRESETS_2];

const pw = await loadPlaywright();
if (!pw) { console.log('SKIP: playwright is not installed'); process.exit(0); }
const R = await registry();
const browser = await pw.chromium.launch({ args: ['--use-gl=swiftshader', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.setContent('<body style="margin:0"><canvas id="c" width="192" height="108"></canvas></body>');
await page.evaluate(PAGE_SETUP);

const result = await page.evaluate(async ({ kitSrc, MODS, HELP, proIds, presets, sheet }) => {
  const kit = window.__mk(kitSrc, MODS, HELP), fails = [], note = [];
  const fail = (m) => fails.push(m);
  const canvas = document.getElementById('c');
  const rend = kit.createRenderer(canvas, { quality: 'high', keep: true });
  if (!rend) return { skip: 'WebGL is not available in this browser' };
  const A = rend.image({ image: window.__pic(0) }), B = rend.image({ image: window.__pic(1) });
  for (let i = 0; i < 200 && (A.state !== 'ready' || B.state !== 'ready'); i++) await new Promise((r) => setTimeout(r, 25));
  if (A.state !== 'ready' || B.state !== 'ready') return { skip: 'test pictures failed to load' };
  rend.resize(192, 108, 1, 1);
  const gl = rend.gl, W = canvas.width, H = canvas.height;
  const draw = (cfg, p) => { const d = kit.dirOf(cfg, 0, 1); if (!rend.draw({ cfg, a: A, b: B, p, dir: d.dir, ds: d.ds })) throw new Error(rend.error || 'draw failed'); const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
  const diff = (a, b) => { let sum = 0, bad = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); sum += d; if (d > 6) bad++; } return { mean: sum / (a.length / 4), bad: bad / (a.length / 4) }; };
  const cut = kit.normalize({ on: true, layers: [{ m: 'r_fade', p: { at: 0.5, soft: 0 } }] });
  const pureA = draw(cut, 0), pureB = draw(cut, 1);
  const cfgOf = (layers, extra) => kit.normalize({ on: true, seed: 3, ...(extra || {}), layers });

  // 1. every module compiles alone on WebGL2 and WebGL1, at every quality level
  for (const id of proIds) {
    const m = MODS[id], layers = m.kind === 'reveal' ? [{ m: id }] : [{ m: 'r_linear' }, { m: id }];
    for (const gl1 of [false, true]) { const r = kit.lint(cfgOf(layers), document, gl1); if (!r.ok) fail(`compile ${gl1 ? 'WebGL1' : 'WebGL2'} ${id}: ${r.error.split('\n')[0]}`); }
    for (const q of ['performance', 'balanced', 'high']) { const c = document.createElement('canvas'); c.width = c.height = 8; const r2 = kit.createRenderer(c, { quality: q }); if (!r2) continue; if (!r2.prime(cfgOf(layers))) fail(`compile quality ${q} ${id}: ${r2.error.split('\n')[0]}`); r2.dispose(); }
  }

  // 2. masks reach exactly "outgoing" at p = 0 and "incoming" at p = 1
  for (const id of proIds.filter((i) => MODS[i].kind === 'reveal')) {
    const cfg = cfgOf([{ m: id }]); const a = diff(draw(cfg, 0), pureA), b = diff(draw(cfg, 1), pureB);
    if (a.mean > 1.5 || a.bad > 0.002) fail(`mask ${id} is not fully hidden at p=0 (${a.mean.toFixed(1)})`);
    if (b.mean > 1.5 || b.bad > 0.002) fail(`mask ${id} is not fully revealed at p=1 (${b.mean.toFixed(1)})`);
  }

  // 3. every non-mask effect is neutral at strength 0
  const baseline = draw(cfgOf([{ m: 'r_linear' }]), 0.5);
  for (const id of proIds.filter((i) => MODS[i].kind !== 'reveal')) {
    const d = diff(draw(cfgOf([{ m: 'r_linear' }, { m: id, str: 0 }]), 0.5), baseline);
    if (d.mean > 1 || d.bad > 0.001) fail(`effect ${id} changes the picture at strength 0 (${d.mean.toFixed(2)})`);
  }

  // 3b. layer timing and step curves keep the endpoints exact, and a repeating layer really repeats (a distortion at p = .25 and .75 of a 2x repeat is identical)
  for (const extra of [{ hd: 0.2 }, { rp: 3, pp: 1 }, { rp: 2, hd: 0.1 }, { shape: { t: 'step4' } }, { shape: { t: 'step' }, rev: true }]) {
    const cfg = cfgOf([{ m: 'r_linear' }, { m: 'd_wave', ...extra }]);
    const e0 = diff(draw(cfg, 0), pureA), e1 = diff(draw(cfg, 1), pureB);
    if (e0.mean > 1.5 || e1.mean > 1.5) fail('timing ' + JSON.stringify(extra) + ' broke the endpoints');
  }
  { const only = (p) => draw(cfgOf([{ m: 'r_fade', p: { at: 2, soft: 0 } }, { m: 'd_wave', p: { amp: 0.08 }, rp: 2 }]), p); const d = diff(only(0.25), only(0.75)); if (d.mean > 1) fail('a 2x repeat should show the same distortion at 25% and 75% (' + d.mean.toFixed(2) + ')'); }

  // 4. every Pro preset: compiles, is exact at both ends, produces motion in the middle, and is deterministic
  const rows = [];
  for (const p of presets) {
    const cfg = kit.normalize({ on: true, preset: p.id, name: p.name, duration: p.dur, layers: p.layers.map((l, i) => ({ id: 'l' + i, ...l })) });
    try {
      const e0 = diff(draw(cfg, 0), pureA), e1 = diff(draw(cfg, 1), pureB);
      if (e0.mean > 1.5 || e0.bad > 0.002) fail(`preset ${p.name}: p=0 is not the outgoing picture (${e0.mean.toFixed(1)})`);
      if (e1.mean > 1.5 || e1.bad > 0.002) fail(`preset ${p.name}: p=1 is not the incoming picture (${e1.mean.toFixed(1)})`);
      draw(cfg, 0.5); // warm-up: the first frame after a compile can differ by a few levels on a handful of pixels (software GL), later frames are stable
      const mid = draw(cfg, 0.5), mixd = diff(mid, draw(cfgOf([{ m: 'r_fade', p: { soft: 1 } }]), 0.5));
      if (mixd.mean < 4) fail(`preset ${p.name}: the middle of the transition looks like a plain crossfade`);
      const again = diff(mid, draw(cfg, 0.5));
      if (again.mean > 0.05 || again.bad > 0) fail(`preset ${p.name}: two draws of the same frame differ (${again.mean.toFixed(3)})`);
      let prev = null, jump = 0;
      for (let i = 0; i <= 20; i++) { const f = draw(cfg, i / 20); if (prev) jump = Math.max(jump, diff(f, prev).mean); prev = f; }
      note.push(`${p.name}: largest frame-to-frame change ${jump.toFixed(1)}`);
    } catch (err) { fail(`preset ${p.name}: ${err.message}`); }
    if (sheet) rows.push(p);
  }

  let png = null;
  if (sheet) {
    const S = document.createElement('canvas'), ps = [0, 0.2, 0.4, 0.6, 0.8, 1]; S.width = W * ps.length; S.height = H * rows.length; const x = S.getContext('2d');
    rows.forEach((p, r) => { const cfg = kit.normalize({ on: true, layers: p.layers.map((l, i) => ({ id: 'l' + i, ...l })) }); ps.forEach((pp, c) => { draw(cfg, pp); x.drawImage(canvas, c * W, r * H); }); x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect(0, r * H, 130, 15); x.fillStyle = '#fff'; x.font = '11px sans-serif'; x.fillText(p.name, 4, r * H + 11); });
    png = S.toDataURL('image/png');
  }
  return { fails, note, png, checked: { modules: proIds.length, presets: presets.length } };
}, { kitSrc: R.kitSrc, MODS: R.MODS, HELP: R.HELP, proIds: Object.keys(R.s3.STUDIO3_MODULES), presets: PRO_PRESETS, sheet: !!process.env.MF_SHEET });

await browser.close();
if (result.skip) { console.log('SKIP:', result.skip); process.exit(0); }
if (process.env.MF_SHEET && result.png) { writeFileSync(process.env.MF_SHEET, Buffer.from(result.png.split(',')[1], 'base64')); console.log('contact sheet:', process.env.MF_SHEET); }
if (process.env.MF_VERBOSE) result.note.forEach((n) => console.log('  ' + n));
if (result.fails.length) { console.error(`FAIL (${result.fails.length})`); result.fails.forEach((f) => console.error('  - ' + f)); process.exit(1); }
console.log(`PASS: ${result.checked.modules} modules compile on WebGL2 + WebGL1 at 3 quality levels, masks are exact at both ends, effects are neutral at strength 0, ${result.checked.presets} presets render exactly at p=0 and p=1.`);
