// Pure, immutable edit operations. The editor never mutates a project in place; every change goes through here,
// which keeps undo/redo trivial and makes every edit testable without a DOM.
import type { Animation, AnimationComponent, Breakpoint, DeepPartial, Keyframe, Project, ResponsiveOverride, ScrollConfig, Target, TargetKind, Timeline, Timing, Track } from './types';
import { channelMeta } from './channels';
import { defaultTimeline, newAnimation, newKeyframe, newTrack, uid } from './defaults';
import { sampleTrack } from '../ui/runtime-host';

export const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
function edit(project: Project, fn: (p: Project) => void): Project { const next = clone(project); fn(next); return next; }
const EPS = 0.0005;

/* ---------------------------------------------------------------- targets */

export function addTarget(project: Project, t: { name: string; kind: TargetKind; selector?: string; parentId?: string | null; members?: string[] }): { project: Project; id: string } {
  const id = uid('tgt');
  return { id, project: edit(project, (p) => { const target: Target = { id, name: t.name, kind: t.kind, parentId: t.parentId ?? null }; if (t.selector !== undefined) target.selector = t.selector; if (t.members) target.members = t.members; p.targets.push(target); }) };
}
export const updateTarget = (project: Project, id: string, patch: Partial<Omit<Target, 'id'>>) => edit(project, (p) => { const t = p.targets.find((x) => x.id === id); if (t) Object.assign(t, patch); });

export function removeTarget(project: Project, id: string): Project {
  return edit(project, (p) => {
    const t = p.targets.find((x) => x.id === id); if (!t) return;
    p.targets.forEach((x) => { if (x.parentId === id) x.parentId = t.parentId; if (x.members) x.members = x.members.filter((m) => m !== id); });
    p.targets = p.targets.filter((x) => x.id !== id);
    p.animations = p.animations.filter((a) => a.targetId !== id);
    p.animations.forEach((a) => { if (a.scroll?.trigger === id) a.scroll.trigger = null; if (a.scroll?.pin.target === id) a.scroll.pin.target = null; });
  });
}
const isDescendant = (p: Project, id: string, ancestor: string): boolean => { for (let cur = p.targets.find((t) => t.id === id)?.parentId; cur; cur = p.targets.find((t) => t.id === cur)?.parentId) if (cur === ancestor) return true; return false; };
/** Re-parent a target (and optionally position it among its new siblings). Refuses cycles. */
export function moveTarget(project: Project, id: string, parentId: string | null, index?: number): Project {
  if (id === parentId || (parentId && isDescendant(project, parentId, id))) return project;
  return edit(project, (p) => {
    const t = p.targets.find((x) => x.id === id); if (!t) return;
    p.targets = p.targets.filter((x) => x.id !== id); t.parentId = parentId;
    const sibs = p.targets.map((x, i) => ({ x, i })).filter((o) => o.x.parentId === parentId);
    if (index === undefined || index >= sibs.length) p.targets.push(t);
    else p.targets.splice(sibs[Math.max(0, index)].i, 0, t);
  });
}
export function groupTargets(project: Project, ids: string[], name = 'Group'): { project: Project; id: string } {
  const id = uid('tgt');
  return { id, project: edit(project, (p) => { const first = p.targets.find((t) => ids.includes(t.id)); p.targets.push({ id, name, kind: 'group', members: ids.filter((i) => p.targets.some((t) => t.id === i)), parentId: first?.parentId ?? null }); }) };
}
export const ungroup = (project: Project, id: string) => removeTarget(project, id);

/* ---------------------------------------------------------------- animations */

export function addAnimation(project: Project, targetId: string, over: Partial<Animation> & { driver: Animation['driver'] }): { project: Project; id: string } {
  const a = newAnimation(targetId, over.driver, over);
  return { id: a.id, project: edit(project, (p) => { p.animations.push(a); if (!p.timelines.length) p.timelines.push(defaultTimeline()); }) };
}
/** Shallow fields replace; `timing` and `scroll` merge into what is there. */
export type AnimationPatch = Omit<Partial<Animation>, 'timing' | 'scroll'> & { timing?: Partial<Timing>; scroll?: DeepPartial<ScrollConfig> };
export function updateAnimation(project: Project, id: string, patch: AnimationPatch): Project {
  return edit(project, (p) => {
    const a = p.animations.find((x) => x.id === id); if (!a) return;
    const { timing, scroll, ...rest } = patch as Record<string, unknown>;
    Object.assign(a, rest);
    if (timing) a.timing = { ...a.timing, ...(timing as object) };
    if (scroll && a.scroll) a.scroll = deepMerge(a.scroll, scroll) as typeof a.scroll;
  });
}
function deepMerge(a: unknown, b: unknown): unknown {
  if (typeof a !== 'object' || a === null || Array.isArray(a) || typeof b !== 'object' || b === null || Array.isArray(b)) return b;
  const out: Record<string, unknown> = { ...(a as Record<string, unknown>) };
  for (const [k, v] of Object.entries(b as Record<string, unknown>)) out[k] = k in out ? deepMerge(out[k], v) : v;
  return out;
}
export function duplicateAnimation(project: Project, id: string): { project: Project; id: string } {
  const nid = uid('anim');
  return { id: nid, project: edit(project, (p) => {
    const i = p.animations.findIndex((x) => x.id === id); if (i < 0) return;
    const c = clone(p.animations[i]); c.id = nid; c.name = `${c.name} copy`; c.tracks.forEach((t) => { t.id = uid('trk'); t.keyframes.forEach((k) => { k.id = uid('kf'); }); });
    p.animations.splice(i + 1, 0, c);
  }) };
}
export const removeAnimation = (project: Project, id: string) => edit(project, (p) => { p.animations = p.animations.filter((a) => a.id !== id); });
export function moveAnimation(project: Project, id: string, dir: -1 | 1): Project {
  return edit(project, (p) => { const i = p.animations.findIndex((a) => a.id === id), j = i + dir; if (i < 0 || j < 0 || j >= p.animations.length) return; [p.animations[i], p.animations[j]] = [p.animations[j], p.animations[i]]; });
}
export const setAnimationUi = (project: Project, id: string, ui: NonNullable<Animation['ui']>) => edit(project, (p) => { const a = p.animations.find((x) => x.id === id); if (a) { a.ui = { ...a.ui, ...ui }; (Object.keys(a.ui) as (keyof typeof a.ui)[]).forEach((k) => { if (!a.ui![k]) delete a.ui![k]; }); if (!Object.keys(a.ui).length) delete a.ui; } });

/* ---------------------------------------------------------------- tracks and keyframes */

const findTrack = (p: Project, animId: string, property: string): Track | undefined => p.animations.find((a) => a.id === animId)?.tracks.find((t) => t.property === property);
export const addTrack = (project: Project, animId: string, property: string): Project => edit(project, (p) => { const a = p.animations.find((x) => x.id === animId); if (a && channelMeta(property) && !a.tracks.some((t) => t.property === property)) a.tracks.push(newTrack(property)); });
export const removeTrack = (project: Project, animId: string, property: string) => edit(project, (p) => { const a = p.animations.find((x) => x.id === animId); if (a) a.tracks = a.tracks.filter((t) => t.property !== property); });
export const updateTrack = (project: Project, animId: string, property: string, patch: Partial<Pick<Track, 'unit' | 'e' | 'mode'>>) => edit(project, (p) => { const t = findTrack(p, animId, property); if (t) { Object.assign(t, patch); (Object.keys(patch) as (keyof typeof patch)[]).forEach((k) => { if (patch[k] === undefined) delete t[k]; }); } });

/**
 * Auto-key: set the value at progress `t`. Updates a keyframe that is already there, inserts one otherwise, and creates the
 * track when the property is not animated yet (a start keyframe at 0 holding the channel default, plus the new one).
 */
export function setKeyframe(project: Project, animId: string, property: string, t: number, value: number | string): { project: Project; id: string } {
  let id = '';
  const next = edit(project, (p) => {
    const a = p.animations.find((x) => x.id === animId); if (!a || !channelMeta(property)) return;
    let tr = a.tracks.find((x) => x.property === property);
    if (!tr) { tr = newTrack(property); tr.keyframes = [newKeyframe(0, tr.keyframes[0].v)]; if (t > EPS) { /* start keyframe holds the default */ } a.tracks.push(tr); }
    const tt = Math.min(1, Math.max(0, t)), hit = tr.keyframes.find((k) => Math.abs(k.t - tt) < EPS);
    if (hit) { hit.v = value; id = hit.id; }
    else { const k: Keyframe = newKeyframe(tt, value); tr.keyframes.push(k); tr.keyframes.sort((x, y) => x.t - y.t); id = k.id; }
    if (tr.keyframes.length === 1) tr.keyframes.push(newKeyframe(1, tr.keyframes[0].v));
  });
  return { project: next, id };
}
export const moveKeyframe = (project: Project, animId: string, property: string, kfId: string, t: number) => edit(project, (p) => {
  const tr = findTrack(p, animId, property); const k = tr?.keyframes.find((x) => x.id === kfId); if (!tr || !k) return;
  k.t = Math.min(1, Math.max(0, t)); tr.keyframes.sort((x, y) => x.t - y.t);
});
export const updateKeyframe = (project: Project, animId: string, property: string, kfId: string, patch: Partial<Omit<Keyframe, 'id'>>) => edit(project, (p) => {
  const tr = findTrack(p, animId, property); const k = tr?.keyframes.find((x) => x.id === kfId); if (!tr || !k) return;
  Object.assign(k, patch); (Object.keys(patch) as (keyof typeof patch)[]).forEach((key) => { if (patch[key] === undefined || patch[key] === false) delete k[key]; });
  tr.keyframes.sort((x, y) => x.t - y.t);
});
/** Removes a keyframe; a track left empty is removed with it. */
export const removeKeyframe = (project: Project, animId: string, property: string, kfId: string) => edit(project, (p) => {
  const a = p.animations.find((x) => x.id === animId); const tr = a?.tracks.find((x) => x.property === property); if (!a || !tr) return;
  tr.keyframes = tr.keyframes.filter((k) => k.id !== kfId);
  if (!tr.keyframes.length) a.tracks = a.tracks.filter((t) => t !== tr);
});
/** Evaluated value of a property at progress p (null when the property is not animated). */
export function valueAt(a: Animation, property: string, p: number): number | string | null {
  const tr = a.tracks.find((t) => t.property === property); if (!tr) return null;
  return sampleTrack(tr, p, a.timing.easing) ?? null;
}

/* ---------------------------------------------------------------- conflicts, timing, components, timelines */

export type Conflict = { targetId: string; property: string; animationIds: string[] };
/** Two enabled animations that both *replace* the same property of the same target fight: the later / higher-priority one wins. */
export function findConflicts(project: Project): Conflict[] {
  const map = new Map<string, Conflict>();
  for (const a of project.animations) {
    if (!a.enabled) continue;
    for (const t of a.tracks) {
      if ((t.mode ?? a.composition) !== 'replace') continue;
      const key = `${a.targetId}|${t.property}`;
      const c = map.get(key) ?? { targetId: a.targetId, property: t.property, animationIds: [] };
      c.animationIds.push(a.id); map.set(key, c);
    }
  }
  return [...map.values()].filter((c) => c.animationIds.length > 1);
}
/** Length of an animation on its own clock, ms (Infinity for endless loops). Stagger spread included. */
export function animationLength(a: Animation, count = 1): number {
  const rep = a.timing.repeat === -1 ? Infinity : a.timing.repeat;
  const spread = a.stagger && a.driver === 'raf' ? (a.stagger.amount ?? a.stagger.each * Math.max(0, count - 1)) : 0;
  return a.timing.delay + a.timing.duration * (rep + 1) + spread;
}
export function timelineLength(project: Project, timelineId = 'main'): number {
  let len = 0;
  for (const a of project.animations) if (a.driver === 'raf' && a.enabled && a.timelineId === timelineId) len = Math.max(len, animationLength(a));
  for (const t of project.timelines) if (t.parentId === timelineId) len = Math.max(len, t.offset + timelineLength(project, t.id) / Math.max(0.05, t.speed));
  return len;
}
export function createComponent(project: Project, animId: string, name: string): { project: Project; id: string } {
  const id = uid('cmp');
  return { id, project: edit(project, (p) => { const a = p.animations.find((x) => x.id === animId); if (!a) return; const { id: _i, targetId: _t, ui: _u, ...rest } = clone(a); p.components.push({ id, name, animation: rest } as AnimationComponent); }) };
}
export function applyComponent(project: Project, componentId: string, targetId: string): { project: Project; id: string } | null {
  const c = project.components.find((x) => x.id === componentId); if (!c) return null;
  const a: Animation = { ...clone(c.animation), id: uid('anim'), targetId };
  a.tracks.forEach((t) => { t.id = uid('trk'); t.keyframes.forEach((k) => { k.id = uid('kf'); }); });
  if (a.scroll) { a.scroll.trigger = null; a.scroll.pin.target = null; }
  return { id: a.id, project: edit(project, (p) => { p.animations.push(a); }) };
}
export const removeComponent = (project: Project, id: string) => edit(project, (p) => { p.components = p.components.filter((c) => c.id !== id); });
export function addTimeline(project: Project, t: Partial<Timeline> = {}): { project: Project; id: string } {
  const id = uid('tl');
  return { id, project: edit(project, (p) => { p.timelines.push({ ...defaultTimeline(), id, name: 'Timeline', parentId: 'main', ...t }); }) };
}
export const updateTimeline = (project: Project, id: string, patch: Partial<Omit<Timeline, 'id'>>) => edit(project, (p) => { const t = p.timelines.find((x) => x.id === id); if (t) Object.assign(t, patch); });
export const removeTimeline = (project: Project, id: string): Project => id === 'main' ? project : edit(project, (p) => {
  const t = p.timelines.find((x) => x.id === id); if (!t) return;
  p.timelines.forEach((x) => { if (x.parentId === id) x.parentId = t.parentId; });
  p.animations.forEach((a) => { if (a.timelineId === id) a.timelineId = 'main'; });
  p.timelines = p.timelines.filter((x) => x.id !== id);
});
/** Set / clear a responsive override for one breakpoint. */
export const setOverride = (project: Project, animId: string, bp: Exclude<Breakpoint, 'desktop'>, patch: ResponsiveOverride | null) => edit(project, (p) => {
  const a = p.animations.find((x) => x.id === animId); if (!a) return;
  if (!patch || !Object.keys(patch).length) delete a.responsive[bp]; else a.responsive[bp] = { ...a.responsive[bp], ...patch };
});
