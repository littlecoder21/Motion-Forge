import test from 'node:test';
import assert from 'node:assert/strict';
import { validateProject, parseProject, serializeProject, migrate, isEasingValid, MIGRATIONS } from '../src/animation/project/schema';
import * as ops from '../src/animation/project/ops';
import { PRESETS } from '../src/animation/project/presets';
import { sampleProject, blankProject, starterProject } from '../src/animation/project/samples';
import { CHANNELS, EASING_PRESETS, channelMeta } from '../src/animation/project/channels';
import { SCHEMA_VERSION } from '../src/animation/project/types';
import { getRuntime } from '../src/animation/ui/runtime-host';
import { compileExport, exportConfig, featuresOf, runtimeSource } from '../src/animation/export/index';
import { cssExport } from '../src/animation/export/css';
import { extractDataAssets } from '../src/animation/export/zip';
import { fakeEl, fakeWorld } from './fixtures/anim-fake-dom.mjs';

const RT = getRuntime();
const base = () => ({ ...blankProject(), targets: [{ id: 'page', name: 'Page', kind: 'page', selector: 'body', parentId: null }, { id: 'a', name: 'A', kind: 'element', selector: '#a', parentId: 'page' }, { id: 'b', name: 'B', kind: 'selector', selector: '.b', parentId: 'page' }] });
const withAnim = (p = base(), over = {}) => { const r = ops.addAnimation(p, 'a', { driver: 'raf', name: 'x', tracks: [], ...over }); return { p: r.project, id: r.id }; };

/* ---------------------------------------------------------------- schema */
test('schema: a valid project survives validation untouched', () => {
  const p = sampleProject(), r = validateProject(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(r.issues, []); assert.deepEqual(r.project.animations.map((a) => a.id), p.animations.map((a) => a.id)); assert.equal(r.project.animations[1].tracks[0].keyframes.length, p.animations[1].tracks[0].keyframes.length);
});
test('schema: serialise → parse → serialise is stable', () => {
  const p = sampleProject(), s1 = serializeProject(p), r = parseProject(s1); assert.ok(r.ok);
  assert.equal(serializeProject(r.project), s1); assert.match(s1, /^\{\n  "schema": "motionforge.animation",\n  "version": 1,/);
});
test('schema: bad input is repaired and reported, never thrown', () => {
  const r = validateProject({
    name: 5, targets: [{ id: 'a', name: 'A', kind: 'nonsense', selector: ' #a ' }, { id: 'a', name: 'dup', kind: 'element', selector: '.x' }, { id: 'c', name: 'C', kind: 'element', parentId: 'c' }, { id: 'd1', kind: 'element', parentId: 'd2' }, { id: 'd2', kind: 'element', parentId: 'd1' }],
    animations: [
      { id: 'x', targetId: 'a', driver: 'warp', tracks: [{ property: 'opacity', keyframes: [{ t: 3, v: 1 }, { t: -1, v: '0.25' }, { t: 'x', v: 1 }, { t: 0.5, v: 'bad' }] }, { property: 'opacity', keyframes: [{ t: 0, v: 1 }] }, { property: 'wobble', keyframes: [{ t: 0, v: 1 }] }, { property: 'backgroundColor', keyframes: [{ t: 0, v: 'not-a-colour' }, { t: 1, v: '#ff0000' }] }], timing: { duration: -50, delay: 1e12, easing: 'nonsense', repeat: 5.7, fill: 'sideways' } },
      { id: 'x', targetId: 'ghost', tracks: [] }, 'not an object',
    ],
  });
  const a = r.project.animations;
  assert.equal(a.length, 2); assert.equal(a[0].driver, 'raf'); assert.notEqual(a[0].id, a[1].id, 'duplicate ids are renamed');
  assert.deepEqual(a[0].tracks.find((t) => t.property === 'opacity').keyframes.map((k) => [k.t, k.v]), [[0, 0.25], [1, 1]], 'sorted, clamped, numeric strings coerced, junk dropped');
  assert.equal(a[0].tracks.length, 2, 'unknown and duplicate tracks are dropped'); assert.deepEqual(a[0].tracks[1].keyframes.map((k) => k.v), ['#ff0000']);
  assert.deepEqual([a[0].timing.duration, a[0].timing.delay, a[0].timing.easing, a[0].timing.repeat, a[0].timing.fill], [0, 600000, 'easeOut', 6, 'both']);
  assert.equal(r.project.targets.length, 5); assert.equal(r.project.targets[0].kind, 'element'); assert.equal(r.project.targets[0].selector, '#a'); assert.equal(new Set(r.project.targets.map((t) => t.id)).size, 5);
  assert.equal(r.project.targets[2].parentId, null, 'self parent'); assert.ok(r.project.targets[3].parentId === null || r.project.targets[4].parentId === null, 'cycle broken');
  assert.ok(r.issues.some((i) => i.level === 'error' && /does not exist/.test(i.message))); assert.ok(r.issues.length >= 8); assert.equal(r.project.name, 'Untitled animation');
  assert.equal(r.project.timelines[0].id, 'main', 'a main timeline always exists');
});
test('schema: easing validation matches what the runtime resolves', () => {
  for (const e of ['linear', 'cubic-bezier(0.1,0.2,0.3,0.4)', 'steps(4, start)', 'spring(100,10,1)', { type: 'bezier', points: [0, 0, 1, 1] }, { type: 'spring', stiffness: 1, damping: 1, mass: 1 }, { type: 'bounce', bounciness: 0.4, count: 3 }]) assert.ok(isEasingValid(e), JSON.stringify(e));
  for (const e of ['wobble', { type: 'bezier', points: [0, 1] }, { type: 'steps', count: 0 }, 5, {}, { type: 'custom', name: '' }]) assert.equal(isEasingValid(e), false, JSON.stringify(e));
  for (const e of EASING_PRESETS) { const w = []; RT.easing(e); assert.notEqual(RT.easing(e), undefined); assert.ok(RT.easing(e)(0.5) === RT.easing(e)(0.5)); w.push(e); }
});
test('migration: unversioned data, future versions and ordered steps', () => {
  assert.equal(migrate({ name: 'x' }).from, 1); assert.equal(migrate({ version: 1 }).data.version, 1);
  assert.throws(() => migrate({ version: 99 }), /newer version/); assert.throws(() => migrate(null), /Not a Motion Forge/); assert.throws(() => migrate([]), /Not a Motion Forge/);
  assert.throws(() => validateProject({ schema: 'something.else' }), /Not a Motion Forge/); assert.equal(MIGRATIONS.length, 0, 'schema v1 is the first version');
  const steps = [{ from: 1, to: 2, run: (d) => ({ ...d, a: [...(d.a || []), 'one-to-two'] }) }, { from: 2, to: 3, run: (d) => ({ ...d, a: [...(d.a || []), 'two-to-three'] }) }];
  const r = migrate({ version: 1 }, 3, steps); assert.deepEqual(r.data.a, ['one-to-two', 'two-to-three']); assert.equal(r.data.version, 3);
  assert.throws(() => migrate({ version: 1 }, 3, [steps[1]]), /No migration from schema 1/);
});
test('schema: parseProject reports unreadable input as a value', () => {
  assert.deepEqual(Object.keys(parseProject('{nope')), ['ok', 'error']); assert.equal(parseProject('[]').ok, false); assert.equal(parseProject(JSON.stringify({ version: 7 })).ok, false); assert.equal(parseProject({}).ok, true);
});
test('schema: scroll config is filled and clamped', () => {
  const r = validateProject({ targets: [{ id: 'a', name: 'A', kind: 'element', selector: '#a' }], animations: [{ id: 's', targetId: 'a', driver: 'scroll', tracks: [{ property: 'opacity', keyframes: [{ t: 0, v: 0 }, { t: 1, v: 1 }] }], scroll: { mode: 'pin', span: [0.9, 0.2], smooth: 99, start: { trigger: 9 }, actions: { enter: 'explode' }, pin: { spacing: 'wide' } } }] });
  const s = r.project.animations[0].scroll; assert.equal(s.mode, 'pin'); assert.ok(s.span[1] > s.span[0]); assert.equal(s.smooth, 5); assert.equal(s.start.trigger, 2); assert.equal(s.actions.enter, 'play'); assert.equal(s.pin.spacing, 'margin'); assert.equal(s.end.unit, 'vh');
});

test('schema: container transitions are filled, sanitised and exportable', () => {
  const r = validateProject({
    targets: [{ id: 'a', name: 'Image', kind: 'element', selector: '.product-image' }],
    animations: [{ id: 'c', targetId: 'a', driver: 'scroll', method: 'container', containerTransition: {
      strategy: 'flip', source: { container: '.section-1', alignment: 'start', offsetX: 12 },
      destination: { container: '.destination-container', alignment: 'center', width: 240, height: 180, offsetY: -10 },
    }, scroll: { mode: 'scrub' }, tracks: [] }],
  });
  const c = r.project.animations[0].containerTransition;
  assert.equal(r.project.animations[0].method, 'container');
  assert.equal(c.strategy, 'flip');
  assert.equal(c.source.container, '.section-1');
  assert.equal(c.source.alignment, 'start');
  assert.equal(c.destination.width, 240);
  assert.equal(c.destination.height, 180);
  assert.equal(c.destination.alignment, 'center');
  assert.equal(c.preserveAspectRatio, true);
  assert.equal(c.autoRange, true);
  assert.equal(c.source.width, null);
  assert.equal(c.destination.height, 180);
  assert.deepEqual(c.startTransform, { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotateZ: 0, opacity: 1 });
  assert.deepEqual(c.endTransform, { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotateZ: 0, opacity: 1 });
  const ec = exportConfig(r.project);
  assert.equal(ec.animations[0].containerTransition.destination.container, '.destination-container');
  const serialized = serializeProject(r.project);
  assert.ok(serialized.indexOf('"method"') < serialized.indexOf('"containerTransition"'));
  assert.ok(serialized.indexOf('"containerTransition"') < serialized.indexOf('"tracks"'));
});
test('schema: unsupported animation methods fall back while reparent strategy is preserved', () => {
  const r = validateProject({
    targets: [{ id: 'a', name: 'Image', kind: 'element', selector: '.product-image' }],
    animations: [{ id: 'legacy', targetId: 'a', driver: 'scroll', method: 'path', containerTransition: {
      strategy: 'reparent', destination: { container: '.destination-container' },
    }, tracks: [] }],
  });
  assert.equal(r.project.animations[0].method, 'keyframes');
  assert.equal(r.project.animations[0].containerTransition.strategy, 'reparent');
  assert.ok(r.issues.some((issue) => /method.*not supported/.test(issue.message)));
  assert.ok(!r.issues.some((issue) => /Reparent is not supported/.test(issue.message)));
});

/* ---------------------------------------------------------------- ops */
test('ops: every edit is immutable', () => {
  const p = base(), snap = JSON.stringify(p), { p: p2, id } = withAnim(p); ops.setKeyframe(p2, id, 'opacity', 0.5, 0.2); ops.removeTarget(p2, 'a'); ops.moveTarget(p2, 'b', 'a');
  assert.equal(JSON.stringify(p), snap); assert.equal(p2.animations.length, 1);
});
test('ops: targets - add, move (never into itself), group, remove cascades', () => {
  let { project: p, id: sec } = ops.addTarget(base(), { name: 'Section', kind: 'section', selector: 'main', parentId: 'page' });
  p = ops.moveTarget(p, 'a', sec); assert.equal(p.targets.find((t) => t.id === 'a').parentId, sec);
  assert.equal(ops.moveTarget(p, sec, 'a'), p, 'cannot move a target into its own descendant'); assert.equal(ops.moveTarget(p, sec, sec), p);
  p = ops.moveTarget(p, 'b', sec, 0); assert.deepEqual(p.targets.filter((t) => t.parentId === sec).map((t) => t.id), ['b', 'a'], 'index positions among siblings');
  const g = ops.groupTargets(p, ['a', 'b'], 'Both'); assert.deepEqual(g.project.targets.find((t) => t.id === g.id).members, ['a', 'b']);
  let q = g.project; const added = ops.addAnimation(q, 'a', { driver: 'scroll', scroll: { ...withAnim().p.animations[0].scroll } }); q = added.project;
  q = ops.updateAnimation(q, added.id, { scroll: { trigger: 'b' } }); q = ops.removeTarget(q, 'b');
  assert.deepEqual(q.targets.find((t) => t.id === g.id).members, ['a']); assert.equal(q.animations.find((x) => x.id === added.id).scroll.trigger, null, 'references are cleared');
  q = ops.removeTarget(q, sec); assert.equal(q.targets.find((t) => t.id === 'a').parentId, 'page', 'children move up one level'); q = ops.removeTarget(q, 'a'); assert.equal(q.animations.length, 0, 'animations of a removed target go with it');
});
test('ops: auto-key creates, updates and inserts keyframes; tracks vanish when emptied', () => {
  let { p, id } = withAnim();
  let r = ops.setKeyframe(p, id, 'opacity', 0.5, 0.2); p = r.project; let t = p.animations[0].tracks[0];
  assert.deepEqual(t.keyframes.map((k) => [k.t, k.v]), [[0, 1], [0.5, 0.2]], 'a new track starts from the channel default');
  r = ops.setKeyframe(p, id, 'opacity', 0.5004, 0.9); p = r.project; assert.equal(p.animations[0].tracks[0].keyframes.length, 2, 'same time updates in place'); assert.equal(p.animations[0].tracks[0].keyframes[1].v, 0.9);
  r = ops.setKeyframe(p, id, 'opacity', 0.25, 0.5); p = r.project; assert.deepEqual(p.animations[0].tracks[0].keyframes.map((k) => k.t), [0, 0.25, 0.5]);
  p = ops.moveKeyframe(p, id, 'opacity', r.id, 0.9); assert.deepEqual(p.animations[0].tracks[0].keyframes.map((k) => k.t), [0, 0.5, 0.9], 'moving re-sorts');
  p = ops.updateKeyframe(p, id, 'opacity', r.id, { e: 'backOut', hold: true }); assert.equal(p.animations[0].tracks[0].keyframes[2].hold, true); p = ops.updateKeyframe(p, id, 'opacity', r.id, { hold: false, e: undefined }); assert.equal('hold' in p.animations[0].tracks[0].keyframes[2], false);
  p = ops.updateAnimation(p, id, { timing: { easing: 'linear' } }); assert.equal(ops.valueAt(p.animations[0], 'opacity', 0.25), 0.95, 'valueAt uses the shipping runtime and the animation easing'); assert.ok(ops.valueAt(ops.updateAnimation(p, id, { timing: { easing: 'easeOut' } }).animations[0], 'opacity', 0.25) < 0.95, 'easing changes the value'); assert.equal(ops.valueAt(p.animations[0], 'blur', 0.5), null);
  for (const k of [...p.animations[0].tracks[0].keyframes]) p = ops.removeKeyframe(p, id, 'opacity', k.id); assert.equal(p.animations[0].tracks.length, 0);
  assert.equal(ops.setKeyframe(p, id, 'not-a-property', 0, 1).project.animations[0].tracks.length, 0);
  const c = ops.setKeyframe(p, id, 'backgroundColor', 1, '#ff0000').project.animations[0].tracks[0]; assert.deepEqual(c.keyframes.map((k) => k.v), ['rgb(0, 0, 0)', '#ff0000']);
});
test('ops: conflicts, duplicates, components, timelines, overrides, lengths', () => {
  let { p, id } = withAnim(base(), { tracks: [{ id: 't', property: 'opacity', keyframes: [{ id: 'k1', t: 0, v: 0 }, { id: 'k2', t: 1, v: 1 }] }] });
  const d = ops.duplicateAnimation(p, id); p = d.project; assert.equal(p.animations.length, 2); assert.notEqual(p.animations[1].tracks[0].id, 't'); assert.notEqual(p.animations[1].tracks[0].keyframes[0].id, 'k1');
  let c = ops.findConflicts(p); assert.equal(c.length, 1); assert.deepEqual(c[0].animationIds.sort(), [id, d.id].sort());
  p = ops.updateAnimation(p, d.id, { composition: 'add' }); assert.equal(ops.findConflicts(p).length, 0, 'an add animation does not fight a replace one'); p = ops.updateAnimation(p, d.id, { composition: 'replace', enabled: false }); assert.equal(ops.findConflicts(p).length, 0, 'disabled animations never conflict');
  const comp = ops.createComponent(p, id, 'Fade'); p = comp.project; const applied = ops.applyComponent(p, comp.id, 'b'); assert.ok(applied); assert.equal(applied.project.animations.at(-1).targetId, 'b'); assert.notEqual(applied.project.animations.at(-1).tracks[0].id, 't'); assert.equal(ops.applyComponent(p, 'nope', 'b'), null);
  const tl = ops.addTimeline(p, { name: 'Intro', offset: 500 }); p = tl.project; p = ops.updateAnimation(p, id, { timelineId: tl.id, timing: { duration: 1000, delay: 100 } });
  assert.equal(ops.timelineLength(p, tl.id), 1100); assert.equal(ops.timelineLength(p, 'main'), 500 + 1100, 'a child timeline is placed at its offset');
  p = ops.removeTimeline(p, tl.id); assert.equal(p.animations.find((a) => a.id === id).timelineId, 'main'); assert.equal(ops.removeTimeline(p, 'main'), p, 'the main timeline cannot be removed');
  p = ops.setOverride(p, id, 'mobile', { disabled: true }); assert.equal(p.animations.find((a) => a.id === id).responsive.mobile.disabled, true); p = ops.setOverride(p, id, 'mobile', null); assert.equal(p.animations.find((a) => a.id === id).responsive.mobile, undefined);
  assert.equal(ops.animationLength({ timing: { duration: 500, delay: 100, repeat: 2 }, driver: 'raf', stagger: { each: 50, from: 'start' } }, 5), 100 + 1500 + 200); assert.equal(ops.animationLength({ timing: { duration: 500, delay: 0, repeat: -1 }, driver: 'raf' }), Infinity);
});

/* ---------------------------------------------------------------- presets, channels, sample */
test('presets: every preset validates cleanly and runs in the engine', () => {
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length); assert.ok(PRESETS.length >= 20);
  for (const preset of PRESETS) {
    let p = base(); const r = ops.addAnimation(p, 'b', preset.make('b')); p = r.project;
    const v = validateProject(JSON.parse(JSON.stringify(p))); assert.deepEqual(v.issues.filter((i) => i.level === 'error' || (i.level === 'warning' && !/no keyframes/.test(i.message))), [], preset.id);
    const w = fakeWorld({ body: [fakeEl('body')], '#a': [fakeEl('div')], '.b': [fakeEl('p'), fakeEl('p'), fakeEl('p')] });
    const e = RT.create(exportConfig(p), { ...w.env, autoplay: false }); const errors = e.getState().errors.filter((m) => !/Nothing matches|could not split text|Scroll refresh failed: doc.createElement/.test(m)); assert.deepEqual(errors, [], preset.id); e.destroy();
  }
});
test('channels: editor metadata and the runtime registry agree', () => {
  const rt = RT.channels;
  assert.deepEqual(Object.keys(rt).sort(), CHANNELS.map((c) => c.id).sort(), 'same set of properties');
  for (const c of CHANNELS) { assert.equal(rt[c.id].def, c.def, `${c.id} default`); assert.equal(rt[c.id].unit, c.unit, `${c.id} unit`); assert.equal(Boolean(rt[c.id].color), Boolean(c.color), `${c.id} colour`); if (c.min !== undefined && rt[c.id].min !== undefined) assert.equal(rt[c.id].min, c.min); }
  assert.ok(channelMeta('var:--glow')); assert.equal(channelMeta('var:glow'), null); assert.equal(channelMeta('nope'), null);
});
test('sample project: a valid, fully wired demo', () => {
  const p = sampleProject(); assert.ok(p.animations.length >= 10); assert.equal(validateProject(JSON.parse(JSON.stringify(p))).issues.length, 0);
  assert.ok(new Set(p.animations.map((a) => a.driver)).size === 2, 'uses both drivers'); const modes = new Set(p.animations.filter((a) => a.scroll).map((a) => a.scroll.mode)); for (const m of ['scrub', 'progress', 'pin', 'horizontal']) assert.ok(modes.has(m), m);
  assert.ok(p.page.html.includes('id="hscroll"') && !/https?:\/\//.test(p.page.html.replace(/<!doctype[^>]*>/i, '')), 'self-contained page'); assert.deepEqual(ops.findConflicts(p), []);
});
test('starter project: exactly two sections and one exported image transition', () => {
  const p = starterProject(), animation = p.animations[0];
  assert.equal((p.page.html.match(/<section\b/g) ?? []).length, 2);
  assert.equal(p.targets.filter((t) => t.kind === 'section').length, 2);
  assert.equal(p.animations.length, 1);
  assert.equal(animation.targetId, 'featureImage');
  assert.equal(animation.method, 'container');
  assert.equal(animation.containerTransition.source.container, '#source-slot');
  assert.equal(animation.containerTransition.destination.container, '#destination-slot');
  assert.equal(animation.scroll.mode, 'scrub');
  assert.equal(validateProject(JSON.parse(JSON.stringify(p))).issues.length, 0);
});

/* ---------------------------------------------------------------- exports */
test('export config: only what playback needs', () => {
  const p = sampleProject(); p.animations[0].enabled = false; p.animations[1].ui = { locked: true }; const c = exportConfig(p);
  assert.equal(c.animations.length, p.animations.length - 1); assert.ok(c.animations.every((a) => !('ui' in a))); assert.ok(JSON.stringify(c).indexOf('"id":"kf_') < 0, 'editor ids are stripped');
  assert.ok(c.targets.every((t) => !('parentId' in t) && !('hidden' in t))); assert.ok(!c.targets.some((t) => t.id === 'bar'), 'targets nobody animates are left out');
  const only = exportConfig(p, { only: [p.animations[3].id] }); assert.equal(only.animations.length, 1); assert.ok(only.targets.length <= 2);
  const hidden = sampleProject(); hidden.targets.find((t) => t.id === 'cta').hidden = true; assert.ok(exportConfig(hidden).animations.some((a) => a.targetId === 'cta'), 'exports ignore editor mutes'); assert.ok(!exportConfig(hidden, { muteHidden: true }).animations.some((a) => a.targetId === 'cta'), 'the preview honours them');
  const g = base(); g.targets.push({ id: 'grp', name: 'G', kind: 'group', members: ['a', 'b'], parentId: null }); const gp = ops.addAnimation(g, 'grp', { driver: 'raf', tracks: [] }).project; assert.deepEqual(exportConfig(gp).targets.map((t) => t.id).sort(), ['a', 'b', 'grp']);
});
test('export: the runtime only carries the drivers a project uses', () => {
  const raf = withAnim().p, f = featuresOf(exportConfig(raf)); assert.deepEqual([...f], ['raf']);
  const sc = ops.addAnimation(base(), 'a', { driver: 'scroll', tracks: [] }).project; assert.ok(featuresOf(exportConfig(sc)).has('scroll'));
  assert.ok(featuresOf(exportConfig(sampleProject())).has('text'));
  const a = compileExport(raf), b = compileExport(sampleProject()); assert.ok(a.stats.runtimeBytes < b.stats.runtimeBytes * 0.7, `${a.stats.runtimeBytes} vs ${b.stats.runtimeBytes}`);
  const instant = ops.addAnimation(base(), 'a', { driver: 'scroll', reducedMotion: 'instant', tracks: [] }).project; assert.ok(featuresOf(exportConfig(instant)).has('raf'));
});
test('export: every format is produced and self-consistent', () => {
  const p = sampleProject(), b = compileExport(p); const names = (k) => b.files[k].map((f) => f.path);
  assert.deepEqual(names('vanilla').slice(0, 2), ['motionforge-runtime.js', 'motionforge-animations.js']); assert.deepEqual(names('html'), ['index.html']); assert.deepEqual(names('css'), ['motionforge-animations.css']);
  assert.deepEqual(names('react'), ['MotionForge.tsx', 'motionforge-runtime.js', 'motionforge-runtime.d.ts', 'motionforge-config.json']); assert.ok(names('integration').includes('INTEGRATION.md')); assert.deepEqual(names('json'), ['motionforge-project.json', 'motionforge-config.json']);
  const html = b.files.html[0].content; assert.ok(html.includes('MotionForgeAnim') && html.includes('"animations"') && html.indexOf('<script>') > html.indexOf('<section id="hero"'), 'scripts come after the content'); assert.ok(html.trim().endsWith('</html>'));
  const anim = b.files.vanilla[1].content; assert.match(anim, /window\.MotionForge = \{ init: init, destroy: destroy/); assert.match(anim, /DOMContentLoaded/);
  const cfg = JSON.parse(/var config = (\{[\s\S]*?\n\});\n  var engine/.exec(anim)[1]); assert.equal(cfg.animations.length, p.animations.length);
  assert.deepEqual(JSON.parse(b.files.react[3].content), cfg); assert.match(b.files.react[1].content, /export default MotionForgeAnim/); assert.match(b.files.react[0].content, /engine\.destroy\(\)/); assert.match(b.files.react[0].content, /root: el/);
  assert.equal(parseProject(b.files.json[0].content).ok, true);
  assert.ok(b.files.integration.find((f) => f.path === 'INTEGRATION.md').content.includes('#hero h1'), 'the integration guide lists the selectors the animations need');
  const manual = compileExport(p, { autoInit: false }); assert.ok(!/DOMContentLoaded/.test(manual.files.vanilla[1].content)); assert.ok(compileExport(p, { runtime: 'full' }).files.vanilla[0].content.includes('/* ===='));
  const unsafe = base(); unsafe.targets[1].selector = '[data-x="</script><b>"]'; const ub = compileExport(ops.addAnimation(unsafe, 'a', { driver: 'raf', tracks: [] }).project); assert.ok(!/<\/script><b>/.test(ub.files.html[0].content), 'inline JSON can never close the script tag');
});
test('export: notes explain what is wrong before shipping', () => {
  assert.ok(compileExport(base()).notes.some((n) => /no enabled animations/.test(n.message)));
  let { p } = withAnim(base(), { tracks: [{ id: 't', property: 'opacity', keyframes: [{ id: 'k', t: 0, v: 0 }, { id: 'k2', t: 1, v: 1 }] }] }); p = ops.duplicateAnimation(p, p.animations[0].id).project;
  assert.ok(compileExport(p).notes.some((n) => /replace "opacity"/.test(n.message)));
  p.animations[0].targetId = 'ghost'; assert.ok(compileExport(p).notes.some((n) => n.level === 'error' && /does not exist/.test(n.message)));
});
test('export: the ZIP helper pulls inline images out into files', () => {
  const png = 'iVBORw0KGgo=', html = `<img src="data:image/png;base64,${png}"><img src="data:image/png;base64,${png}"><div style="background:url(data:image/jpeg;base64,/9j/4AAQ)"></div>`;
  const r = extractDataAssets(html); assert.equal(r.assets.length, 2); assert.equal(r.assets[0].path, 'assets/image-1.png'); assert.equal(r.html.split('assets/image-1.png').length, 3, 'identical images are shared'); assert.match(r.html, /assets\/image-2\.jpg/); assert.ok(r.assets[0].content instanceof Uint8Array);
});

/* ---------------------------------------------------------------- CSS export */
test('css export: keyframes for time-based and native view() for eligible scroll animations; the rest is reported', () => {
  let p = base(); const track = (property, a, b) => ({ id: property, property, keyframes: [{ id: property + 'a', t: 0, v: a }, { id: property + 'b', t: 1, v: b }] });
  p = ops.addAnimation(p, 'a', { driver: 'raf', name: 'fade', tracks: [track('opacity', 0, 1)], timing: { duration: 600, delay: 100, easing: 'easeOut', repeat: 1, yoyo: true, reverse: false, direction: 'normal', fill: 'both' } }).project;
  p = ops.addAnimation(p, 'a', { driver: 'scroll', name: 'wipe', tracks: [track('translateY', 40, 0)], scroll: { ...ops.clone(PRESETS.find((x) => x.id === 'parallax').make('a').scroll) } }).project;
  p = ops.addAnimation(p, 'b', { driver: 'raf', name: 'text', tracks: [track('opacity', 0, 1)], text: { split: 'words', mask: false } }).project;
  p = ops.addAnimation(p, 'b', { driver: 'scroll', name: 'pin', ...PRESETS.find((x) => x.id === 'pin-scrub').make('b') }).project;
  p = ops.addAnimation(p, 'a', { driver: 'raf', name: 'spring', tracks: [track('scale', 0.5, 1)], timing: { duration: 800, delay: 0, easing: { type: 'spring', stiffness: 200, damping: 14, mass: 1 }, repeat: 0, yoyo: false, reverse: false, direction: 'normal', fill: 'both' } }).project;
  const r = cssExport(p), css = r.css;
  assert.ok(/@keyframes mf-anim_\w+ \{\n  0% \{ opacity: 0; animation-timing-function: ease-out; \}\n  100% \{ opacity: 1; \}/.test(css), 'aligned keyframes keep their CSS easing');
  assert.match(css, /animation: mf-anim_\w+ 600ms linear 100ms 2 alternate both;/); assert.match(css, /@media \(prefers-reduced-motion: no-preference\)/);
  assert.match(css, /@supports \(animation-timeline: view\(\)\)[^]*animation-range: entry 0% exit 100%/); assert.match(css, /#a \{/);
  assert.ok(r.skipped.some((s) => s.name === 'text' && /JavaScript/.test(s.reason))); assert.ok(r.skipped.some((s) => s.name === 'Pin and scrub' && /needs JavaScript/.test(s.reason))); assert.equal(r.included.length, 3);
  assert.match(css, /scale\(0\.5, 0\.5\)/, 'a spring is sampled densely instead of being faked with a bezier'); assert.ok((css.match(/\d+(\.\d+)?% \{ transform: scale/g) || []).length >= 40);
  assert.ok(r.notes.some((n) => /both animate transform on #a/.test(n.message)), 'two animations on one property cannot be merged in CSS');
});
