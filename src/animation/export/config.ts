// The runtime's input: the project reduced to what playback needs. Same JSON for the preview, the exported JS, HTML and React.
import type { Project, Animation, Target } from '../project/types';
import { clone } from '../project/ops';
import type { RuntimeFeature } from './runtime-bundle';

export type RuntimeConfig = {
  version: number;
  settings: Project['settings'];
  targets: Pick<Target, 'id' | 'name' | 'kind' | 'selector' | 'members'>[];
  timelines: Pick<Project['timelines'][number], 'id' | 'parentId' | 'offset' | 'speed' | 'loop' | 'yoyo' | 'autoplay'>[];
  animations: Omit<Animation, 'ui'>[];
};

export type ConfigOptions = {
  /** Export only these animations (the rest of the project is left out). */
  only?: string[];
  /** Keep animations that are switched off (the editor preview does; exports do not). */
  keepDisabled?: boolean;
  /** Keep editor mutes (hidden targets) in the config as disabled animations. The preview passes true. */
  muteHidden?: boolean;
};

export function exportConfig(project: Project, opts: ConfigOptions = {}): RuntimeConfig {
  const hidden = new Set(opts.muteHidden ? project.targets.filter((t) => t.hidden).map((t) => t.id) : []);
  let anims = project.animations.filter((a) => (opts.keepDisabled || a.enabled) && (!opts.only || opts.only.includes(a.id)));
  const animations = anims.map((a) => {
    const { ui: _ui, ...rest } = clone(a);
    rest.tracks.forEach((t) => { delete (t as { id?: string }).id; t.keyframes.forEach((k) => { delete (k as { id?: string }).id; }); });
    (rest.responsive.tablet?.tracks ?? []).concat(rest.responsive.mobile?.tracks ?? []).forEach((t) => { delete (t as { id?: string }).id; t.keyframes.forEach((k) => { delete (k as { id?: string }).id; }); });
    if (hidden.has(a.targetId)) rest.enabled = false;
    return rest;
  });
  anims = anims.filter((a) => !hidden.has(a.targetId));
  // keep every target an animation can reach: its own, its trigger and pin, and group members (recursively)
  const need = new Set<string>();
  const addTarget = (id: string | null | undefined) => {
    if (!id || need.has(id)) return; need.add(id);
    project.targets.find((t) => t.id === id)?.members?.forEach(addTarget);
  };
  anims.forEach((a) => { addTarget(a.targetId); addTarget(a.scroll?.trigger); addTarget(a.scroll?.pin.target); });
  const tl = new Set<string>(['main']);
  const addTl = (id: string | null) => { while (id && !tl.has(id)) { tl.add(id); id = project.timelines.find((t) => t.id === id)?.parentId ?? null; } };
  anims.forEach((a) => { if (a.driver === 'raf' || a.scroll?.mode === 'trigger') addTl(a.timelineId); });
  return {
    version: project.version,
    settings: { breakpoints: project.settings.breakpoints, reducedMotion: project.settings.reducedMotion },
    targets: project.targets.filter((t) => need.has(t.id)).map((t) => ({ id: t.id, name: t.name, kind: t.kind, ...(t.selector !== undefined ? { selector: t.selector } : {}), ...(t.members ? { members: t.members } : {}) })),
    timelines: project.timelines.filter((t) => tl.has(t.id)).map((t) => ({ id: t.id, parentId: t.parentId, offset: t.offset, speed: t.speed, loop: t.loop, yoyo: t.yoyo, autoplay: t.autoplay })),
    animations: animations.filter((a) => !hidden.has(a.targetId)),
  };
}

/** Which optional runtime parts a config needs. */
export function featuresOf(cfg: Pick<RuntimeConfig, 'animations'>): Set<RuntimeFeature> {
  const f = new Set<RuntimeFeature>();
  for (const a of cfg.animations) {
    if (a.enabled === false) continue;
    if (a.driver === 'raf') f.add('raf');
    if (a.driver === 'scroll') f.add('scroll');
    const texts = [a.text, a.responsive.tablet && ('text' in a.responsive.tablet ? (a.responsive.tablet as { text?: unknown }).text : undefined), a.responsive.mobile && ('text' in a.responsive.mobile ? (a.responsive.mobile as { text?: unknown }).text : undefined)];
    if (texts.some((t) => t && (t as { split?: string }).split && (t as { split?: string }).split !== 'none')) f.add('text');
    // reduced-motion "instant" turns scroll animations into time-based ones
    if (a.driver === 'scroll' && (a.reducedMotion === 'instant')) f.add('raf');
  }
  return f;
}
/** JSON that is safe inside an inline <script>. */
export const safeJson = (v: unknown, pretty = true) => JSON.stringify(v, null, pretty ? 2 : 0).replace(/<\//g, '<\\/').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
