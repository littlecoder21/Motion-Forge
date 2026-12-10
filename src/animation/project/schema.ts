// Versioned project schema: validation (sanitising, never throwing), migration, serialisation and default filling.
import { SCHEMA_ID, SCHEMA_VERSION, type Animation, type Composition, type EasingSpec, type Keyframe, type Page, type Project, type ResponsiveOverride, type ScrollConfig, type Target, type Timeline, type Timing, type Track } from './types';
import { CHANNEL_BY_ID, EASING_PRESETS, channelMeta, isVarChannel } from './channels';
import { defaultContainerTransition, defaultScroll, defaultSettings, defaultTiming, defaultTimeline, uid } from './defaults';

export type Issue = { level: 'error' | 'warning'; path: string; message: string };
export type ValidationResult = { project: Project; issues: Issue[] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, d: number, min = -Infinity, max = Infinity): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : d);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);

const COMPOSITIONS = ['replace', 'add', 'multiply', 'blend'] as const;
const FILLS = ['none', 'forwards', 'backwards', 'both'] as const;
const DIRECTIONS = ['normal', 'reverse', 'alternate', 'alternate-reverse'] as const;
const REDUCED = ['', 'disable', 'instant', 'simplify', 'ignore'] as const;
const SCROLL_MODES = ['trigger', 'scrub', 'progress', 'sticky', 'pin', 'horizontal'] as const;
const ACTIONS = ['none', 'play', 'pause', 'resume', 'reverse', 'restart', 'reset', 'complete'] as const;
const TARGET_KINDS = ['page', 'section', 'element', 'group', 'selector', 'children', 'component'] as const;
const CONTAINER_STRATEGIES = ['auto', 'flip', 'overlay', 'reparent'] as const;
const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|transparent|black|white|red|green|blue|yellow|orange|purple|gray|grey)$/i;
const PRESET_SET = new Set<string>(EASING_PRESETS);

/** True when the easing is something the runtime can resolve. */
export function isEasingValid(e: unknown): boolean {
  if (typeof e === 'string') return PRESET_SET.has(e) || /^cubic-bezier\(\s*[-\d.]+\s*(,\s*[-\d.]+\s*){3}\)$/.test(e) || /^steps\(\s*\d+\s*(,\s*(start|end|both|none)\s*)?\)$/.test(e) || /^spring\(/.test(e);
  if (!isObj(e)) return false;
  switch (e.type) {
    case 'bezier': return Array.isArray(e.points) && e.points.length === 4 && e.points.every((p) => typeof p === 'number' && Number.isFinite(p));
    case 'steps': return typeof e.count === 'number' && e.count >= 1;
    case 'spring': case 'bounce': case 'elastic': case 'inertia': return true;
    case 'custom': return typeof e.name === 'string' && e.name.length > 0;
    default: return false;
  }
}
function easing(v: unknown, fallback: EasingSpec, issues: Issue[], path: string): EasingSpec {
  if (v === undefined || v === null) return fallback;
  if (isEasingValid(v)) return v as EasingSpec;
  issues.push({ level: 'warning', path, message: `Unknown easing, using "${typeof fallback === 'string' ? fallback : 'default'}"` });
  return fallback;
}

/* ---------------------------------------------------------------- sanitisers */

function sanitizeKeyframes(raw: unknown, meta: ReturnType<typeof channelMeta>, issues: Issue[], path: string, used: Set<string>): Keyframe[] {
  const out: Keyframe[] = [];
  (Array.isArray(raw) ? raw : []).forEach((k, i) => {
    if (!isObj(k) || typeof k.t !== 'number' || !Number.isFinite(k.t)) { issues.push({ level: 'warning', path: `${path}[${i}]`, message: 'Keyframe without a valid time was dropped' }); return; }
    let v: number | string;
    if (meta?.color) {
      if (typeof k.v !== 'string' || !COLOR_RE.test(k.v.trim())) { issues.push({ level: 'warning', path: `${path}[${i}]`, message: 'Colour keyframe without a valid colour was dropped' }); return; }
      v = k.v.trim();
    } else {
      const n = typeof k.v === 'string' && k.v.trim() !== '' ? Number(k.v) : k.v;
      if (typeof n !== 'number' || !Number.isFinite(n)) { issues.push({ level: 'warning', path: `${path}[${i}]`, message: 'Keyframe without a numeric value was dropped' }); return; }
      v = n;
    }
    let id = str(k.id) || uid('kf'); while (used.has(id)) id = uid('kf'); used.add(id);
    const kf: Keyframe = { id, t: num(k.t, 0, 0, 1), v };
    if (k.e !== undefined && k.e !== null) kf.e = easing(k.e, 'linear', issues, `${path}[${i}].e`);
    if (k.hold === true) kf.hold = true;
    out.push(kf);
  });
  out.sort((a, b) => a.t - b.t);
  return out;
}
function sanitizeTracks(raw: unknown, issues: Issue[], path: string, used: Set<string>): Track[] {
  const out: Track[] = [], seen = new Set<string>();
  (Array.isArray(raw) ? raw : []).forEach((t, i) => {
    if (!isObj(t)) return;
    const property = str(t.property), meta = channelMeta(property);
    if (!meta) { issues.push({ level: 'warning', path: `${path}[${i}]`, message: `Unknown property "${property}" was dropped` }); return; }
    if (seen.has(property)) { issues.push({ level: 'warning', path: `${path}[${i}]`, message: `Duplicate track for "${property}" was dropped` }); return; }
    const keyframes = sanitizeKeyframes(t.keyframes, meta, issues, `${path}[${i}].keyframes`, used);
    if (!keyframes.length) { issues.push({ level: 'warning', path: `${path}[${i}]`, message: `Track "${property}" has no keyframes and was dropped` }); return; }
    seen.add(property);
    const track: Track = { id: str(t.id) || uid('trk'), property, unit: meta.units && typeof t.unit === 'string' && meta.units.includes(t.unit) ? t.unit : meta.unit, keyframes };
    if (t.e !== undefined && t.e !== null) track.e = easing(t.e, 'linear', issues, `${path}[${i}].e`);
    if (t.mode !== undefined) track.mode = oneOf(t.mode, COMPOSITIONS, 'replace');
    out.push(track);
  });
  return out;
}
function sanitizeTiming(raw: unknown, base: Timing, issues: Issue[], path: string): Timing {
  const r = isObj(raw) ? raw : {};
  const rep = r.repeat === Infinity ? -1 : Math.round(num(r.repeat, base.repeat, -1, 1000));
  return {
    duration: num(r.duration, base.duration, 0, 600000), delay: num(r.delay, base.delay, 0, 600000),
    easing: easing(r.easing, base.easing, issues, `${path}.easing`), repeat: rep, yoyo: bool(r.yoyo, base.yoyo), reverse: bool(r.reverse, base.reverse),
    direction: oneOf(r.direction, DIRECTIONS, base.direction), fill: oneOf(r.fill, FILLS, base.fill),
  };
}
function sanitizeScroll(raw: unknown, base: ScrollConfig): ScrollConfig {
  const r = isObj(raw) ? raw : {};
  const mode = oneOf(r.mode, SCROLL_MODES, base.mode);
  const d = mode === base.mode ? base : { ...defaultScroll(mode) };
  const s = isObj(r.start) ? r.start : {}, e = isObj(r.end) ? r.end : {}, a = isObj(r.actions) ? r.actions : {}, p = isObj(r.pin) ? r.pin : {};
  const span = Array.isArray(r.span) && r.span.length === 2 ? [num(r.span[0], 0, 0, 1), num(r.span[1], 1, 0, 1)] as [number, number] : d.span;
  return {
    mode, axis: oneOf(r.axis, ['x', 'y'] as const, d.axis),
    trigger: typeof r.trigger === 'string' && r.trigger ? r.trigger : null, container: str(r.container),
    start: { trigger: num(s.trigger, d.start.trigger, -1, 2), viewport: num(s.viewport, d.start.viewport, -1, 2), offset: num(s.offset, d.start.offset, -100000, 100000) },
    end: {
      mode: oneOf(e.mode, ['position', 'distance'] as const, d.end.mode), trigger: num(e.trigger, d.end.trigger, -1, 2), viewport: num(e.viewport, d.end.viewport, -1, 2), offset: num(e.offset, d.end.offset, -100000, 100000),
      distance: num(e.distance, d.end.distance, 0, 100000), unit: oneOf(e.unit, ['px', 'vh', '%'] as const, d.end.unit),
    },
    span: span[1] > span[0] ? span : [span[0], Math.min(1, span[0] + 0.01)],
    direction: oneOf(r.direction, ['both', 'down', 'up'] as const, d.direction), smooth: num(r.smooth, d.smooth, 0, 5),
    actions: { enter: oneOf(a.enter, ACTIONS, d.actions.enter), leave: oneOf(a.leave, ACTIONS, d.actions.leave), enterBack: oneOf(a.enterBack, ACTIONS, d.actions.enterBack), leaveBack: oneOf(a.leaveBack, ACTIONS, d.actions.leaveBack) },
    pin: { enabled: bool(p.enabled, d.pin.enabled), target: typeof p.target === 'string' && p.target ? p.target : null, spacing: oneOf(p.spacing, ['margin', 'padding', 'none'] as const, d.pin.spacing), type: oneOf(p.type, ['auto', 'fixed', 'transform'] as const, d.pin.type) },
    sticky: { top: num(isObj(r.sticky) ? r.sticky.top : undefined, d.sticky.top, -10000, 10000) },
    horizontal: { extra: num(isObj(r.horizontal) ? r.horizontal.extra : undefined, d.horizontal.extra, -10000, 10000) },
    refresh: { resize: bool(isObj(r.refresh) ? r.refresh.resize : undefined, true), fonts: bool(isObj(r.refresh) ? r.refresh.fonts : undefined, true), images: bool(isObj(r.refresh) ? r.refresh.images : undefined, true), mutations: bool(isObj(r.refresh) ? r.refresh.mutations : undefined, false) },
  };
}
function sanitizeContainerTransition(raw: unknown, issues: Issue[], path: string) {
  const base = defaultContainerTransition();
  if (!isObj(raw)) return undefined;
  const source = isObj(raw.source) ? raw.source : {};
  const destination = isObj(raw.destination) ? raw.destination : {};
  const transform = (v: unknown, fallback: typeof base.startTransform) => {
    const r = isObj(v) ? v : {};
    return {
      translateX: num(r.translateX, fallback.translateX, -100000, 100000),
      translateY: num(r.translateY, fallback.translateY, -100000, 100000),
      scaleX: num(r.scaleX, fallback.scaleX, 0.0001, 10000),
      scaleY: num(r.scaleY, fallback.scaleY, 0.0001, 10000),
      rotateZ: num(r.rotateZ, fallback.rotateZ, -360000, 360000),
      opacity: num(r.opacity, fallback.opacity, 0, 1),
    };
  };
  const alignment = (v: unknown, fallback: 'start' | 'center' | 'end') => oneOf(v, ['start', 'center', 'end'] as const, fallback);
  const strategy = oneOf(raw.strategy, CONTAINER_STRATEGIES, base.strategy);
  if (raw.strategy !== undefined && raw.strategy !== strategy) issues.push({ level: 'warning', path: `${path}.strategy`, message: `Unknown movement strategy "${String(raw.strategy)}"; using "${strategy}"` });
  return {
    enabled: bool(raw.enabled, base.enabled),
    strategy,
    source: {
      container: typeof source.container === 'string' && source.container.trim() ? source.container.trim() : null,
      alignment: alignment(source.alignment, base.source.alignment),
      offsetX: num(source.offsetX, base.source.offsetX, -100000, 100000),
      offsetY: num(source.offsetY, base.source.offsetY, -100000, 100000),
      width: typeof source.width === 'number' && Number.isFinite(source.width) ? num(source.width, 0, 0, 100000) : null,
      height: typeof source.height === 'number' && Number.isFinite(source.height) ? num(source.height, 0, 0, 100000) : null,
    },
    destination: {
      container: typeof destination.container === 'string' && destination.container.trim() ? destination.container.trim() : null,
      alignment: alignment(destination.alignment, base.destination.alignment),
      offsetX: num(destination.offsetX, base.destination.offsetX, -100000, 100000),
      offsetY: num(destination.offsetY, base.destination.offsetY, -100000, 100000),
      width: typeof destination.width === 'number' && Number.isFinite(destination.width) ? num(destination.width, 0, 0, 100000) : null,
      height: typeof destination.height === 'number' && Number.isFinite(destination.height) ? num(destination.height, 0, 0, 100000) : null,
    },
    startTransform: transform(raw.startTransform, base.startTransform),
    endTransform: transform(raw.endTransform, base.endTransform),
    preserveAspectRatio: bool(raw.preserveAspectRatio, base.preserveAspectRatio),
    autoRange: bool(raw.autoRange, base.autoRange),
  };
}
function sanitizeOverride(raw: unknown, driver: Animation['driver'], issues: Issue[], path: string, used: Set<string>): ResponsiveOverride | undefined {
  if (!isObj(raw)) return undefined;
  const o: ResponsiveOverride = {};
  if (raw.disabled === true) o.disabled = true;
  if (isObj(raw.timing)) {
    const t: Partial<Timing> = {}, r = raw.timing;
    if (r.duration !== undefined) t.duration = num(r.duration, 1000, 0, 600000);
    if (r.delay !== undefined) t.delay = num(r.delay, 0, 0, 600000);
    if (r.easing !== undefined) t.easing = easing(r.easing, 'linear', issues, `${path}.timing.easing`);
    if (r.repeat !== undefined) t.repeat = Math.round(num(r.repeat, 0, -1, 1000));
    if (r.fill !== undefined) t.fill = oneOf(r.fill, FILLS, 'both');
    o.timing = t;
  }
  if (driver === 'scroll' && isObj(raw.scroll)) o.scroll = raw.scroll as ResponsiveOverride['scroll'];
  if (isObj(raw.stagger)) o.stagger = raw.stagger as ResponsiveOverride['stagger'];
  if (Array.isArray(raw.tracks)) o.tracks = sanitizeTracks(raw.tracks, issues, `${path}.tracks`, used);
  return Object.keys(o).length ? o : undefined;
}

function sanitizeAnimation(raw: unknown, i: number, issues: Issue[], usedIds: Set<string>, usedKf: Set<string>): Animation | null {
  if (!isObj(raw)) { issues.push({ level: 'warning', path: `animations[${i}]`, message: 'Not an object, dropped' }); return null; }
  const path = `animations[${i}]`;
  const driver = oneOf(raw.driver, ['scroll', 'raf'] as const, 'raf');
  if (raw.driver !== 'scroll' && raw.driver !== 'raf') issues.push({ level: 'warning', path: `${path}.driver`, message: `Unknown driver "${String(raw.driver)}", using raf` });
  let id = str(raw.id) || uid('anim'); if (usedIds.has(id)) { issues.push({ level: 'warning', path: `${path}.id`, message: `Duplicate id "${id}" was renamed` }); id = uid('anim'); } usedIds.add(id);
  const a: Animation = {
    id, name: str(raw.name, 'Animation').slice(0, 80) || 'Animation', targetId: str(raw.targetId), driver, enabled: bool(raw.enabled, true), timelineId: str(raw.timelineId) || 'main',
    tracks: sanitizeTracks(raw.tracks, issues, `${path}.tracks`, usedKf), timing: sanitizeTiming(raw.timing, defaultTiming(driver), issues, `${path}.timing`),
    stagger: null, text: null, priority: Math.round(num(raw.priority, 0, -1000, 1000)), composition: oneOf(raw.composition, COMPOSITIONS, 'replace'), weight: num(raw.weight, 1, 0, 1),
    reducedMotion: oneOf(raw.reducedMotion, REDUCED, ''), responsive: {},
  };
  if (raw.method !== undefined) {
    if (raw.method === 'container' || raw.method === 'keyframes') a.method = raw.method;
    else {
      a.method = 'keyframes';
      issues.push({ level: 'warning', path: `${path}.method`, message: `Animation method "${String(raw.method)}" is not supported; using keyframes` });
    }
  }
  const containerTransition = sanitizeContainerTransition(raw.containerTransition, issues, `${path}.containerTransition`) ?? (a.method === 'container' ? defaultContainerTransition() : undefined);
  if (containerTransition) a.containerTransition = containerTransition;
  if (driver === 'scroll') a.scroll = sanitizeScroll(raw.scroll, defaultScroll('scrub'));
  if (isObj(raw.stagger)) {
    const s = raw.stagger, from = typeof s.from === 'number' ? Math.max(0, Math.round(s.from)) : oneOf(s.from, ['start', 'end', 'center', 'edges', 'random', 'custom'] as const, 'start');
    a.stagger = { each: num(s.each, driver === 'scroll' ? 0.08 : 80, 0, driver === 'scroll' ? 1 : 10000), from, direction: oneOf(s.direction, ['forward', 'reverse'] as const, 'forward') };
    if (typeof s.amount === 'number' && Number.isFinite(s.amount)) a.stagger.amount = Math.max(0, s.amount);
    if (isObj(s.grid) && num(s.grid.cols, 0) >= 1) a.stagger.grid = { cols: Math.round(num(s.grid.cols, 1, 1, 100)), rows: Math.round(num(s.grid.rows, 0, 0, 100)) };
    if (Array.isArray(s.order)) a.stagger.order = s.order.filter((n): n is number => typeof n === 'number' && Number.isFinite(n)).slice(0, 2000);
    if (typeof s.seed === 'number') a.stagger.seed = Math.round(s.seed);
    if (s.ease !== undefined) a.stagger.ease = easing(s.ease, 'linear', issues, `${path}.stagger.ease`);
  }
  if (isObj(raw.text) && raw.text.split && raw.text.split !== 'none') a.text = { split: oneOf(raw.text.split, ['words', 'chars', 'lines'] as const, 'words'), mask: bool(raw.text.mask, false) };
  if (isObj(raw.responsive)) {
    const t = sanitizeOverride(raw.responsive.tablet, driver, issues, `${path}.responsive.tablet`, usedKf), m = sanitizeOverride(raw.responsive.mobile, driver, issues, `${path}.responsive.mobile`, usedKf);
    if (t) a.responsive.tablet = t; if (m) a.responsive.mobile = m;
  }
  if (isObj(raw.ui)) { const u: NonNullable<Animation['ui']> = {}; if (raw.ui.locked === true) u.locked = true; if (raw.ui.hidden === true) u.hidden = true; if (raw.ui.collapsed === true) u.collapsed = true; if (typeof raw.ui.color === 'string') u.color = raw.ui.color.slice(0, 24); if (Object.keys(u).length) a.ui = u; }
  if (!a.tracks.length && driver === 'scroll' && a.scroll?.mode !== 'horizontal' && a.method !== 'container' && !a.containerTransition?.enabled) {
    issues.push({ level: 'warning', path, message: 'This animation has no keyframes yet' });
  }
  return a;
}

function sanitizeTargets(raw: unknown, issues: Issue[]): Target[] {
  const out: Target[] = [], used = new Set<string>();
  (Array.isArray(raw) ? raw : []).forEach((t, i) => {
    if (!isObj(t)) return;
    let id = str(t.id) || uid('tgt'); if (used.has(id)) { issues.push({ level: 'warning', path: `targets[${i}].id`, message: `Duplicate id "${id}" was renamed` }); id = uid('tgt'); } used.add(id);
    const kind = oneOf(t.kind, TARGET_KINDS, 'element');
    const target: Target = { id, name: str(t.name, 'Target').slice(0, 80) || 'Target', kind, parentId: typeof t.parentId === 'string' ? t.parentId : null };
    if (typeof t.selector === 'string') target.selector = t.selector.trim();
    if (kind === 'group') target.members = Array.isArray(t.members) ? t.members.filter((m): m is string => typeof m === 'string') : [];
    if (t.hidden === true) target.hidden = true; if (t.locked === true) target.locked = true;
    if (kind === 'page' && !target.selector) target.selector = 'body';
    out.push(target);
  });
  const ids = new Set(out.map((t) => t.id));
  out.forEach((t) => { if (t.parentId && (!ids.has(t.parentId) || t.parentId === t.id)) t.parentId = null; if (t.members) t.members = t.members.filter((m) => ids.has(m) && m !== t.id); });
  // break parent cycles
  out.forEach((t) => { const seen = new Set<string>([t.id]); let p = t.parentId; while (p) { if (seen.has(p)) { t.parentId = null; issues.push({ level: 'warning', path: `targets.${t.id}`, message: 'Parent cycle was broken' }); break; } seen.add(p); p = out.find((x) => x.id === p)?.parentId ?? null; } });
  return out;
}
function sanitizeTimelines(raw: unknown): Timeline[] {
  const out: Timeline[] = [], used = new Set<string>();
  (Array.isArray(raw) ? raw : []).forEach((t) => {
    if (!isObj(t)) return;
    const id = str(t.id) || uid('tl'); if (used.has(id)) return; used.add(id);
    out.push({ id, name: str(t.name, id).slice(0, 80), parentId: typeof t.parentId === 'string' ? t.parentId : null, offset: num(t.offset, 0, 0, 600000), speed: num(t.speed, 1, 0.05, 20), loop: Math.round(num(t.loop, 0, -1, 1000)), yoyo: bool(t.yoyo, false), autoplay: bool(t.autoplay, true) });
  });
  if (!out.some((t) => t.id === 'main')) out.unshift(defaultTimeline());
  out.forEach((t) => { if (t.parentId && (!used.has(t.parentId) || t.parentId === t.id)) t.parentId = null; });
  out.forEach((t) => { const seen = new Set<string>([t.id]); let p = t.parentId; while (p) { if (seen.has(p)) { t.parentId = null; break; } seen.add(p); p = out.find((x) => x.id === p)?.parentId ?? null; } });
  return out;
}

/* ---------------------------------------------------------------- migration */

export type Migration = { from: number; to: number; run: (raw: Record<string, unknown>) => Record<string, unknown> };
/** Ordered upgrade steps. Add one entry whenever SCHEMA_VERSION changes; never edit an old one. */
export const MIGRATIONS: Migration[] = [];

/** Upgrades raw project data to `target` by applying every step in order. Unversioned data is treated as version 1. */
export function migrate(raw: unknown, target = SCHEMA_VERSION, steps: Migration[] = MIGRATIONS): { data: Record<string, unknown>; from: number } {
  if (!isObj(raw)) throw new Error('Not a Motion Forge animation project');
  let data = { ...raw }, v = typeof data.version === 'number' && Number.isFinite(data.version) ? Math.floor(data.version) : 1;
  const from = v;
  if (v > target) throw new Error(`This project was made with a newer version of Motion Forge (schema ${v}, this app understands ${target}).`);
  while (v < target) {
    const step = steps.find((s) => s.from === v);
    if (!step) throw new Error(`No migration from schema ${v}`);
    data = step.run(data); v = step.to; data.version = v;
  }
  data.version = v;
  return { data, from };
}

/* ---------------------------------------------------------------- public API */

const blankPage = (): Page => ({ kind: 'custom', html: '<!doctype html><html><head><meta charset="utf-8"><title>Page</title></head><body></body></html>' });

/**
 * Turns anything into a valid project and lists what had to be repaired. Never throws on content problems
 * (only on "this is not a project" and "from the future").
 */
export function validateProject(raw: unknown): ValidationResult {
  const issues: Issue[] = [];
  const { data, from } = migrate(raw);
  if (data.schema !== undefined && data.schema !== SCHEMA_ID) throw new Error(`Not a Motion Forge animation project (schema "${String(data.schema)}")`);
  if (from < SCHEMA_VERSION) issues.push({ level: 'warning', path: 'version', message: `Upgraded from schema ${from} to ${SCHEMA_VERSION}` });
  const usedAnim = new Set<string>(), usedKf = new Set<string>();
  const targets = sanitizeTargets(data.targets, issues);
  const animations = (Array.isArray(data.animations) ? data.animations : []).map((a, i) => sanitizeAnimation(a, i, issues, usedAnim, usedKf)).filter((a): a is Animation => !!a);
  const timelines = sanitizeTimelines(data.timelines);
  const tIds = new Set(targets.map((t) => t.id)), tlIds = new Set(timelines.map((t) => t.id));
  animations.forEach((a) => {
    if (!tIds.has(a.targetId)) issues.push({ level: 'error', path: `animations.${a.id}`, message: `"${a.name}" points at a target that does not exist` });
    if (!tlIds.has(a.timelineId)) { issues.push({ level: 'warning', path: `animations.${a.id}`, message: `Unknown timeline "${a.timelineId}", moved to the main timeline` }); a.timelineId = 'main'; }
    if (a.scroll?.trigger && !tIds.has(a.scroll.trigger)) { issues.push({ level: 'warning', path: `animations.${a.id}.scroll.trigger`, message: 'Trigger target does not exist, using the animated element' }); a.scroll.trigger = null; }
    if (a.scroll?.pin.target && !tIds.has(a.scroll.pin.target)) { issues.push({ level: 'warning', path: `animations.${a.id}.scroll.pin`, message: 'Pin target does not exist, pinning the trigger' }); a.scroll.pin.target = null; }
  });
  const page: Page = isObj(data.page) && typeof data.page.html === 'string' ? { kind: data.page.kind === 'sample' ? 'sample' : 'custom', html: data.page.html, ...(typeof data.page.baseUrl === 'string' ? { baseUrl: data.page.baseUrl } : {}) } : blankPage();
  const set = isObj(data.settings) ? data.settings : {}, bp = isObj(set.breakpoints) ? set.breakpoints : {};
  const dflt = defaultSettings();
  const tablet = num(bp.tablet, dflt.breakpoints.tablet, 320, 4000), mobile = Math.min(num(bp.mobile, dflt.breakpoints.mobile, 200, 4000), tablet - 1);
  const components = (Array.isArray(data.components) ? data.components : []).filter(isObj).map((c) => {
    const probe = sanitizeAnimation({ ...(isObj(c.animation) ? c.animation : {}), id: 'component', targetId: 'component' }, 0, [], new Set(), new Set());
    if (!probe) return null;
    const { id: _id, targetId: _t, ui: _u, ...rest } = probe;
    return { id: str(c.id) || uid('cmp'), name: str(c.name, 'Component').slice(0, 80), animation: rest };
  }).filter((c): c is NonNullable<typeof c> => !!c);
  const project: Project = {
    schema: SCHEMA_ID, version: SCHEMA_VERSION, id: str(data.id) || uid('proj'), name: str(data.name, 'Untitled animation').slice(0, 120) || 'Untitled animation',
    page, targets, animations, timelines, components,
    settings: { breakpoints: { tablet, mobile }, reducedMotion: oneOf(set.reducedMotion, ['disable', 'instant', 'simplify', 'ignore'] as const, dflt.reducedMotion), ...(typeof set.previewHeight === 'number' ? { previewHeight: num(set.previewHeight, 0, 0, 100000) } : {}) },
  };
  return { project, issues };
}

/** Parse a JSON string (or an already parsed value). */
export function parseProject(input: string | unknown): { ok: true; project: Project; issues: Issue[] } | { ok: false; error: string } {
  try {
    const raw = typeof input === 'string' ? JSON.parse(input) : input;
    const { project, issues } = validateProject(raw);
    return { ok: true, project, issues };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}

const TARGET_KEYS = ['id', 'name', 'kind', 'selector', 'members', 'parentId', 'hidden', 'locked'];
const ANIM_KEYS = ['id', 'name', 'targetId', 'driver', 'enabled', 'timelineId', 'method', 'containerTransition', 'tracks', 'timing', 'scroll', 'stagger', 'text', 'priority', 'composition', 'weight', 'reducedMotion', 'responsive', 'ui'];
const ordered = <T extends object>(o: T, keys: string[]): T => { const src = o as Record<string, unknown>; const out: Record<string, unknown> = {}; keys.forEach((k) => { if (k in src) out[k] = src[k]; }); Object.keys(src).forEach((k) => { if (!(k in out)) out[k] = src[k]; }); return out as T; };

/** Stable, readable JSON: fixed key order at every level that matters, two-space indentation. */
export function serializeProject(project: Project): string {
  const { schema, version, id, name, page, targets, animations, timelines, components, settings } = project;
  return JSON.stringify({ schema, version, id, name, settings, page, timelines, targets: targets.map((t) => ordered(t, TARGET_KEYS)), animations: animations.map((a) => ordered(a, ANIM_KEYS)), components }, null, 2);
}
export { CHANNEL_BY_ID };
export const hasErrors = (issues: Issue[]) => issues.some((i) => i.level === 'error');
export type { Composition };
export { isVarChannel };
