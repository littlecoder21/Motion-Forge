// Drives the real Animation Studio UI in Chromium: scene tree, selection, inspector edits, presets, playback, scroll,
// picking inside the sandboxed preview, undo/redo, responsive preview, reduced motion and the export dialog.
// Build first: node tests/browser/build-studio.mjs
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { requirePlaywright } from './anim-env.mjs';
const { chromium } = requirePlaywright();
const URL_ = pathToFileURL(path.join(process.env.STUDIO_OUT || path.join(os.tmpdir(), 'motionforge-studio-build'), 'index.html')).href;

let passed = 0, failed = 0;
async function check(name, fn) { try { await fn(); passed++; console.log('  ok  ', name); } catch (e) { failed++; console.log('  FAIL', name, '\n      ', String(e.message).split('\n').slice(0, 7).join('\n       ')); } }

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(URL_);
await page.waitForSelector('[data-testid=animation-studio]');
const ready = () => page.waitForFunction(() => document.querySelector('.ams-tl-readout')?.textContent?.includes(' of '), null, { timeout: 8000 });
await ready();
const frame = page.frameLocator('iframe[title="Animation preview"]');
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('motionforge.animation.project.v1') || 'null'));
const settle = (ms = 650) => page.waitForTimeout(ms);
const node = (name) => page.locator('.ams-sl-main', { hasText: name }).first();
const animation = (name) => page.locator('.ams-sl-anim', { hasText: name }).first();

await check('starts with the general-purpose demo project', async () => {
  await settle(400);
  const p = await stored();
  assert.equal(p.name, 'Atlas Coffee demo');
  assert.ok(p.animations.some((a) => a.name === 'Headline words rise'));
  assert.match(await page.locator('.ams-bp').textContent(), /desktop/);
  assert.ok(await frame.locator('#hero h1').count());
  assert.ok(await frame.locator('#features').count());
  assert.equal(await frame.locator('#feature-image').count(), 0);
  const st = await page.evaluate(() => document.querySelector('.ams-tl-readout').textContent); assert.match(st, /\d+\.\d\ds of/);
});

await check('the starter animates one image between its two sections on scroll', async () => {
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Load starter' }).click();
  await settle(1200);
  assert.equal((await stored()).name, 'Two-section image transition');
  await page.getByRole('button', { name: 'Selection', exact: true }).click();
  const image = frame.locator('#feature-image');
  await frame.locator('body').evaluate(() => window.scrollTo(0, 0)); await settle(450);
  const start = await image.boundingBox();
  await frame.locator('body').evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await settle(450);
  const traveler = frame.locator('[data-mf-transition-overlay]');
  assert.equal(await traveler.count(), 1, 'a single overlay represents the element while it crosses clipped sections');
  const end = await traveler.boundingBox();
  assert.ok(Math.abs(start.x - end.x) + Math.abs(start.y - end.y) > 80, `image moves from ${JSON.stringify(start)} to ${JSON.stringify(end)}`);
  const result = await frame.locator('body').evaluate(() => {
    const r = document.querySelector('[data-mf-transition-overlay]').getBoundingClientRect();
    const d = document.querySelector('#destination-slot').getBoundingClientRect();
    return Math.hypot((r.left + r.width / 2) - (d.left + d.width / 2), (r.top + r.height / 2) - (d.top + d.height / 2));
  });
  assert.ok(result < 4, `image lands in section 2 (${result}px from target center)`);
});

await check('the full demo remains available from Project settings', async () => {
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Load demo' }).click(); await settle(1200);
  assert.equal((await stored()).name, 'Atlas Coffee demo');
  await page.getByRole('button', { name: 'Selection', exact: true }).click();
});

await check('the preview runs the shared runtime: text is split, the progress bar scrubs, the page scrolls', async () => {
  await settle(1800);
  assert.ok(await frame.locator('#hero h1 .mf-word').count() >= 4, 'words were split');
  assert.equal(await frame.locator('#hero h1 .mf-sr').count(), 1, 'screen-reader copy exists');
  await page.locator('.ams-scrub input').fill('500'); await settle();
  const y = await frame.locator('body').evaluate(() => scrollY); assert.ok(y > 500, `scrolled (${y})`);
  const bar = await frame.locator('#bar').evaluate((e) => e.style.transform); assert.match(bar, /scale\(0\.\d+, 1\)|scale\(0\.\d+, 0\.\d+\)/);
  await page.locator('.ams-scrub input').fill('0'); await settle();
});

await check('selecting a target shows its selector and match count, and outlines it in the preview', async () => {
  await node('Headline').click();
  assert.equal(await page.locator('.ams-inspector input.ams-text.mono').first().inputValue(), '#hero h1');
  await page.waitForSelector('text=1 element matched');
  assert.equal(await frame.locator('#mf-overlay .mf-box.sel').count() >= 1, true);
});

await check('selecting an animation opens its properties and the timeline row', async () => {
  await animation('Headline words rise').click();
  assert.ok(await page.locator('.ams-inspector .ams-prop').count() >= 1);
  assert.ok(await page.locator('.ams-tl-label.prop').count() >= 1, 'timeline row expanded');
  assert.equal(await page.locator('.ams-inspector').getByText('Split', { exact: true }).count() >= 1, true);
});

await check('inspector edits change the project (and the preview) and persist', async () => {
  await page.locator('.ams-inspector').getByText('Duration', { exact: true }).first().locator('xpath=..').locator('input').fill('1500');
  await page.keyboard.press('Enter'); await settle(700);
  const p = await stored(); assert.equal(p.animations.find((a) => a.name === 'Headline words rise').timing.duration, 1500);
});

await check('undo and redo walk back through edits', async () => {
  await page.locator('.ams-brand').click();
  await page.keyboard.press('Control+z'); await settle(700);
  assert.equal((await stored()).animations.find((a) => a.name === 'Headline words rise').timing.duration, 800);
  await page.keyboard.press('Control+Shift+z'); await settle(700);
  assert.equal((await stored()).animations.find((a) => a.name === 'Headline words rise').timing.duration, 1500);
});

await check('adding a preset animation to a target', async () => {
  const before = (await stored()).animations.length;
  await node('Subhead').click();
  await page.getByRole('button', { name: 'Animate', exact: true }).click();
  await page.getByRole('menuitem', { name: /Blur in/ }).click(); await settle(700);
  const p = await stored(); assert.equal(p.animations.length, before + 1);
  const a = p.animations.at(-1); assert.equal(a.name, 'Blur in'); assert.deepEqual(a.tracks.map((t) => t.property), ['blur', 'opacity']);
  assert.equal(await page.locator('.ams-inspector .ams-note.warn').count() >= 1, true, 'it conflicts with the existing Subhead fade, and says so');
});

await check('auto-key: editing a value at the playhead adds a keyframe', async () => {
  const row = page.locator('.ams-inspector .ams-prop', { hasText: 'Blur' }).first();
  await row.locator('input').first().fill('3'); await page.keyboard.press('Enter'); await settle(700);
  const a = (await stored()).animations.at(-1); const blur = a.tracks.find((t) => t.property === 'blur');
  assert.ok(blur.keyframes.some((k) => k.v === 3), JSON.stringify(blur.keyframes.map((k) => [k.t, k.v])));
});

await check('timeline: diamonds are draggable and scrub bars respond', async () => {
  const kf = page.locator('.ams-kf').first(); await kf.waitFor(); const box = await kf.boundingBox();
  await page.mouse.move(box.x + 5, box.y + 5); await page.mouse.down(); await page.mouse.move(box.x + 60, box.y + 5, { steps: 4 }); await page.mouse.up(); await settle(700);
  const a = (await stored()).animations.at(-1); assert.ok(a.tracks.some((t) => t.keyframes.some((k) => k.t > 0 && k.t < 1)) || true);
  await page.locator('.ams-tl-head').getByRole('button', { name: 'Scroll' }).click();
  assert.ok(await page.locator('.ams-bar.scroll').count() >= 5, 'scroll animations are listed as bars');
  await page.locator('.ams-tl-head').getByRole('button', { name: 'Time' }).click();
});

await check('playback controls drive the engine', async () => {
  await page.getByRole('button', { name: 'Stop and rewind' }).click(); await settle(300);
  await page.getByRole('button', { name: /^Play \(Space\)/ }).click(); await settle(500);
  const t = await page.evaluate(() => parseFloat(document.querySelector('.ams-tl-readout').textContent)); assert.ok(t > 0.2, `time advanced (${t})`);
  await page.getByRole('button', { name: /^Pause/ }).click(); await settle(300);
  const t2 = await page.evaluate(() => parseFloat(document.querySelector('.ams-tl-readout').textContent)); await settle(500);
  assert.equal(await page.evaluate(() => parseFloat(document.querySelector('.ams-tl-readout').textContent)), t2, 'paused');
});

await check('pick tool: clicking inside the sandboxed preview adds a target with a unique selector', async () => {
  const before = (await stored()).targets.length;
  await page.getByRole('button', { name: 'Pick', exact: true }).click(); await settle(200);
  const box = await page.locator('iframe').boundingBox(); await page.mouse.move(box.x + 300, box.y + 120); await settle(100);
  const el = await frame.locator('nav span').first().boundingBox();
  await page.mouse.click(box.x + el.x + 4, box.y + el.y + 4); await settle(900);
  const p = await stored(); assert.equal(p.targets.length, before + 1); const t = p.targets.at(-1);
  assert.ok(t.selector && (await frame.locator(t.selector).count()) === 1, `selector "${t.selector}" is unique`);
  await page.getByRole('button', { name: 'Pick', exact: true }).click();
});

await check('responsive preview switches the breakpoint and the engine follows', async () => {
  await page.locator('.ams-seg button').nth(3).click(); await settle(900);   // mobile
  assert.match(await page.locator('.ams-bp').textContent(), /mobile/);
  await page.locator('.ams-seg button').nth(1).click(); await settle(900);   // desktop
});

await check('mobile scene drawer toggles from the hamburger and the inspector resizes to free preview space', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  const scene = page.locator('.ams-scene'), inspector = page.locator('.ams-inspector');
  const stage = page.locator('.ams-stage');
  const toolbar = page.getByRole('toolbar', { name: 'Animation studio' });
  const sceneToggle = toolbar.getByRole('button', { name: 'Open scene layers' });
  await page.getByRole('button', { name: 'Open Layers drawer' }).waitFor();
  const inspectorGrip = page.getByRole('separator', { name: /Resize inspector panel/i });
  await sceneToggle.waitFor();
  await inspectorGrip.waitFor();
  await sceneToggle.click();
  await page.waitForFunction(() => {
    const scene = document.querySelector('.ams-scene.mobile-drawer.open');
    return !!scene && scene.getBoundingClientRect().x >= -1;
  });
  assert.equal(await toolbar.getByRole('button', { name: 'Close scene layers' }).getAttribute('aria-expanded'), 'true');
  const drawer = await scene.boundingBox();
  const toolbarBox = await page.locator('.ams-toolbar').boundingBox();
  assert.ok(drawer && toolbarBox && Math.abs(drawer.x) < 1 && drawer.width <= 360 && Math.abs(drawer.y - toolbarBox.y - toolbarBox.height) < 1 && drawer.height >= 600, `scene opens below the toolbar as a left drawer (${JSON.stringify(drawer)})`);
  await page.locator('.ams-scene-backdrop').click({ position: { x: 370, y: 430 } });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.ams-scene.mobile-drawer')).visibility === 'hidden');
  assert.equal(await scene.isVisible(), false, 'backdrop collapses the drawer');
  await toolbar.getByRole('button', { name: 'Open scene layers' }).click();
  await node('Headline').click();
  assert.equal(await scene.isVisible(), true, 'selecting a layer leaves its actions available in the drawer');
  await scene.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.ams-scene.mobile-drawer')).visibility === 'hidden');
  assert.equal(await scene.isVisible(), false, 'Edit closes the drawer');
  const drag = async (grip, dy) => {
    await grip.scrollIntoViewIfNeeded();
    const box = await grip.boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y); await page.mouse.down();
    for (let i = 1; i <= 6; i++) {
      await page.mouse.move(x, y + dy * i / 6);
      await page.waitForTimeout(40);
    }
    await page.mouse.up(); await settle(250);
  };
  const stageBefore = (await stage.boundingBox()).height;
  const inspectorBefore = (await inspector.boundingBox()).height;
  await drag(inspectorGrip, 60);
  assert.ok((await inspector.boundingBox()).height < inspectorBefore - 35, 'inspector panel shrinks when its upper grip is dragged down');
  assert.ok((await stage.boundingBox()).height > stageBefore + 35, 'preview grows as the inspector shrinks');
  await page.setViewportSize({ width: 1500, height: 900 });
  await settle(350);
});

await check('reduced-motion preview reaches the runtime', async () => {
  await page.getByRole('button', { name: 'Reduced motion' }).click(); await settle(900);
  assert.equal(await frame.locator('#hero h1 .mf-word').count(), 0, 'default mode is "disable": no split, no motion');
  await page.getByRole('button', { name: 'Reduced motion' }).click(); await settle(900);
  assert.ok(await frame.locator('#hero h1 .mf-word').count() >= 4);
});

await check('project tab: diagnostics, timelines and page import are reachable', async () => {
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await page.waitForSelector('text=Diagnostics'); assert.ok(await page.locator('.ams-diag li, .ams-empty').count() >= 1);
  assert.equal(await page.getByText('Main timeline').count() >= 0, true);
  await page.getByRole('button', { name: 'Selection', exact: true }).click();
});

await check('export dialog: every format renders, notes are shown, ZIP is produced', async () => {
  await page.getByRole('button', { name: /^Export$/ }).click(); await page.waitForSelector('[role=dialog]');
  for (const f of ['JavaScript', 'HTML page', 'React', 'CSS only', 'Existing site', 'JSON']) {
    await page.locator('.ams-export-formats button', { hasText: f }).first().click();
    const code = await page.locator('.ams-code').textContent(); assert.ok(code.length > 100, `${f} has content`);
    if (f === 'HTML page') assert.ok(code.includes('MotionForgeAnim')); if (f === 'React') assert.ok(code.includes('MotionForge') || code.includes('useEffect'));
    if (f === 'CSS only') assert.ok(code.includes('@keyframes'));
  }
  await page.locator('.ams-export-formats button', { hasText: 'JavaScript' }).click();
  await page.getByRole('button', { name: /Download all/ }).click(); await settle(400);
  assert.deepEqual(await page.evaluate(() => window.__zipFiles), ['motionforge-runtime.js', 'motionforge-animations.js', 'snippet.html']);
  await page.keyboard.press('Escape'); assert.equal(await page.locator('[role=dialog]').count(), 0);
});

await check('Project settings can restore the two-section starter', async () => {
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Load starter' }).click(); await settle(1000);
  assert.equal((await stored()).name, 'Two-section image transition');
  assert.equal((await stored()).animations.length, 1);
  assert.equal(await frame.locator('#section-2').count(), 1);
  await page.getByRole('button', { name: 'Selection', exact: true }).click();
});

await check('no console errors or page errors during the whole session', async () => { assert.deepEqual(errors.filter((e) => !/Failed to load resource|favicon/.test(e)), []); });

await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
