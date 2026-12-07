// Pure-CSS export: @keyframes plus, for scroll animations, native animation-timeline. Everything sampled comes from the
// same runtime as the preview. What CSS cannot express (pinning, stagger, text splitting, spring easing between tracks...)
// is reported, not silently approximated.
import type { Animation, Project, Target } from '../project/types';
import { getRuntime } from '../ui/runtime-host';
import { exportConfig } from './config';
import type { ExportNote } from './types';

type Rt = { channels: Record<string, { min?: number; max?: number }>; internals: { sampleTrack(t: unknown, p: number, e: unknown): number | string | undefined; composeStyle(r: Record<string, { v: unknown; unit: string }>, base: unknown): Record<string, string>; normalizeAnim(a: unknown): Animation } };

const BEZIER: Record<string, string> = {
  linear: 'linear', ease: 'ease', easeIn: 'ease-in', easeOut: 'ease-out', easeInOut: 'ease-in-out',
  smooth: 'cubic-bezier(0.4, 0, 0.2, 1)', snappy: 'cubic-bezier(0.2, 0.9, 0.1, 1)', emphasized: 'cubic-bezier(0.2, 0, 0, 1)', anticipate: 'cubic-bezier(0.5, -0.4, 0.5, 1.4)',
  sineIn: 'cubic-bezier(0.12, 0, 0.39, 0)', sineOut: 'cubic-bezier(0.61, 1, 0.88, 1)', sineInOut: 'cubic-bezier(0.37, 0, 0.63, 1)',
  quadIn: 'cubic-bezier(0.11, 0, 0.5, 0)', quadOut: 'cubic-bezier(0.5, 1, 0.89, 1)', quadInOut: 'cubic-bezier(0.45, 0, 0.55, 1)',
  cubicIn: 'cubic-bezier(0.32, 0, 0.67, 0)', cubicOut: 'cubic-bezier(0.33, 1, 0.68, 1)', cubicInOut: 'cubic-bezier(0.65, 0, 0.35, 1)',
  quartIn: 'cubic-bezier(0.5, 0, 0.75, 0)', quartOut: 'cubic-bezier(0.25, 1, 0.5, 1)', quartInOut: 'cubic-bezier(0.76, 0, 0.24, 1)',
  expoIn: 'cubic-bezier(0.7, 0, 0.84, 0)', expoOut: 'cubic-bezier(0.16, 1, 0.3, 1)', expoInOut: 'cubic-bezier(0.87, 0, 0.13, 1)',
  backIn: 'cubic-bezier(0.36, 0, 0.66, -0.56)', backOut: 'cubic-bezier(0.34, 1.56, 0.64, 1)', backInOut: 'cubic-bezier(0.68, -0.6, 0.32, 1.6)',
};
/** A CSS timing function that is exactly (or, for the published Penner curves, within rounding of) the runtime easing; null if there is none. */
function cssEasing(e: unknown): string | null {
  if (typeof e === 'string') {
    if (BEZIER[e]) return BEZIER[e];
    const m = /^cubic-bezier\(([^)]+)\)$/.exec(e); if (m) return `cubic-bezier(${m[1]})`;
    const s = /^steps\(\s*(\d+)\s*(?:,\s*(start|end|both|none))?\s*\)$/.exec(e); if (s) return `steps(${s[1]}, jump-${s[2] ?? 'end'})`;
    return null;
  }
  if (e && typeof e === 'object') {
    const o = e as { type?: string; points?: number[]; count?: number; jump?: string };
    if (o.type === 'bezier' && o.points) return `cubic-bezier(${o.points.join(', ')})`;
    if (o.type === 'steps') return `steps(${o.count}, jump-${o.jump ?? 'end'})`;
  }
  return null;
}

function selectorOf(project: Project, t: Target, seen = new Set<string>()): string | null {
  if (seen.has(t.id)) return null; seen.add(t.id);
  if (t.kind === 'page') return 'body';
  if (t.kind === 'group') { const parts = (t.members ?? []).map((m) => project.targets.find((x) => x.id === m)).map((x) => (x ? selectorOf(project, x, seen) : null)); return parts.every(Boolean) && parts.length ? parts.join(', ') : null; }
  if (!t.selector) return null;
  if (t.kind === 'children') return `${t.selector} > *`;
  if (t.kind === 'element' || t.kind === 'section') return `${t.selector}`;   // first match only in the runtime; CSS styles all matches
  return t.selector;
}

const RANGE_NAME: Record<string, string> = { '0,1': 'entry 0%', '1,1': 'entry 100%', '0,0': 'exit 0%', '1,0': 'exit 100%' };
const fmt = (n: number) => String(Math.round(n * 10000) / 10000);

export type CssResult = { css: string; included: string[]; skipped: { id: string; name: string; reason: string }[]; notes: ExportNote[] };

export function cssExport(project: Project, only?: string[]): CssResult {
  const rt = getRuntime() as unknown as Rt;
  const cfg = exportConfig(project, { only });
  const out: string[] = [], included: string[] = [], skipped: CssResult['skipped'] = [], notes: ExportNote[] = [];
  const byTarget = new Map<string, string[]>();
  const claims = new Map<string, string>();
  const rules: { sel: string; decl: string; media?: string; supports?: string }[] = [];
  const reduceRules: string[] = [];

  for (const raw of cfg.animations) {
    const a = rt.internals.normalizeAnim(raw) as Animation;
    const name = a.name || a.id, skip = (reason: string) => { skipped.push({ id: a.id, name, reason }); };
    const target = project.targets.find((t) => t.id === a.targetId);
    if (!target) { skip('its target does not exist'); continue; }
    const sel = selectorOf(project, target);
    if (!sel) { skip('its target has no usable selector'); continue; }
    if (a.text) { skip('text splitting needs JavaScript'); continue; }
    if (a.stagger) { skip('stagger needs JavaScript (CSS cannot offset each matched element)'); continue; }
    if (!a.tracks.length) { skip('it has no keyframes'); continue; }
    const tl = project.timelines.find((t) => t.id === a.timelineId);
    if (a.driver === 'raf' && tl && (tl.id !== 'main' || tl.offset || tl.speed !== 1 || tl.parentId)) { skip('nested timelines need JavaScript'); continue; }
    if (a.driver === 'raf' && project.timelines.find((t) => t.id === 'main')?.loop) notes.push({ level: 'info', message: `"${name}": timeline looping is not applied in CSS` });

    // stops
    const times = [...new Set([0, 1, ...a.tracks.flatMap((t) => t.keyframes.map((k) => Math.round(k.t * 10000) / 10000))])].sort((x, y) => x - y);
    const aligned = a.tracks.every((t) => t.keyframes.length === times.length && t.keyframes.every((k, i) => Math.abs(k.t - times[i]) < 1e-4));
    const intervalEase = (i: number): string | null => {
      const es = a.tracks.map((t) => cssEasing(t.keyframes[i].e ?? t.e ?? a.timing.easing));
      return es.every((e) => e && e === es[0]) ? es[0] : null;
    };
    const holds = a.tracks.some((t) => t.keyframes.some((k) => k.hold));
    const exact = aligned && !holds && times.slice(0, -1).every((_, i) => intervalEase(i) !== null);
    const stops = exact ? times : Array.from({ length: 49 }, (_, i) => i / 48);
    const style = (p: number) => {
      const res: Record<string, { v: unknown; unit: string }> = {};
      a.tracks.forEach((t) => {
        let v = rt.internals.sampleTrack({ ...t, keyframes: t.keyframes }, p, a.timing.easing);
        if (typeof v === 'number') { const ch = rt.channels[t.property]; if (ch && typeof ch.min === 'number') v = Math.max(ch.min, v); if (ch && typeof ch.max === 'number') v = Math.min(ch.max, v); v = Math.round(v * 10000) / 10000; }
        if (v !== undefined) res[t.property] = { v, unit: t.unit ?? '' };
      });
      const css = rt.internals.composeStyle(res as never, {});
      delete css['will-change'];
      return css;
    };
    // conflicts: two CSS animations on one element share a property and the later one wins
    const claimed = new Set(a.tracks.map((t) => (['translateX', 'translateY', 'translateZ', 'rotateX', 'rotateY', 'rotateZ', 'scale', 'scaleX', 'scaleY', 'scaleZ', 'skewX', 'skewY', 'perspective'].includes(t.property) ? 'transform' : t.property)));
    for (const c of claimed) {
      const k = `${sel}|${c}`;
      if (claims.has(k)) notes.push({ level: 'warning', message: `"${name}" and "${claims.get(k)}" both animate ${c} on ${sel}. CSS cannot combine them; the later one wins. Use the JavaScript export to compose them.` });
      else claims.set(k, name);
    }
    const kf = stops.map((p, i) => {
      const decls = Object.entries(style(p)).map(([k, v]) => `${k}: ${v};`).join(' ');
      const ease = exact && i < stops.length - 1 ? ` animation-timing-function: ${intervalEase(i)};` : '';
      return `  ${fmt(p * 100)}% { ${decls}${ease} }`;
    });
    const kName = `mf-${a.id.replace(/[^\w-]/g, '')}`;
    out.push(`@keyframes ${kName} {\n${kf.join('\n')}\n}`);

    let decl: string, supports: string | undefined;
    if (a.driver === 'raf') {
      const rep = a.timing.repeat === -1 ? 'infinite' : String(a.timing.repeat + 1);
      const alt = a.timing.yoyo || a.timing.direction.startsWith('alternate'), rev = a.timing.direction.endsWith('reverse') || a.timing.direction === 'reverse';
      const dir = alt ? ((rev !== a.timing.reverse) ? 'alternate-reverse' : 'alternate') : ((rev !== a.timing.reverse) ? 'reverse' : 'normal');
      decl = `animation: ${kName} ${a.timing.duration}ms linear ${a.timing.delay}ms ${rep} ${dir} ${a.timing.fill};`;
      if (a.timing.delay > 0 && (a.timing.fill === 'both' || a.timing.fill === 'backwards')) { /* CSS fill-mode both holds the first frame during the delay, like the runtime */ }
      if (!exact) decl = decl.replace(/ linear /, ' linear ');
    } else {
      const sc = a.scroll!;
      if (sc.mode === 'progress') {
        if (sc.container) { skip('a custom scroll container needs JavaScript'); out.pop(); continue; }
        decl = `animation: ${kName} linear ${a.timing.fill}; animation-timeline: scroll(root ${sc.axis === 'x' ? 'inline' : 'block'}); animation-range: 0% 100%;`;
      } else if (sc.mode === 'scrub') {
        const own = !sc.trigger || sc.trigger === a.targetId;
        const s = sc.start, e = sc.end;
        const sName = RANGE_NAME[`${s.trigger},${s.viewport}`], eName = RANGE_NAME[`${e.trigger},${e.viewport}`];
        if (!own) { skip('it is triggered by another element (needs JavaScript)'); out.pop(); continue; }
        if (sc.container) { skip('a custom scroll container needs JavaScript'); out.pop(); continue; }
        if (s.offset || e.offset || e.mode !== 'position' || !sName || !eName) { skip('its start/end positions are not one of the four native view() ranges'); out.pop(); continue; }
        if (sc.span[0] !== 0 || sc.span[1] !== 1) { skip('a partial span needs JavaScript'); out.pop(); continue; }
        if (sc.direction !== 'both') { skip('one-way scrubbing needs JavaScript'); out.pop(); continue; }
        if (sc.smooth > 0) notes.push({ level: 'info', message: `"${name}": scroll smoothing is not available natively; it follows the scrollbar exactly.` });
        decl = `animation: ${kName} linear ${a.timing.fill}; animation-timeline: view(${sc.axis === 'x' ? 'inline' : 'block'}); animation-range: ${sName} ${eName};`;
        supports = 'animation-timeline: view()';
      } else { skip(`"${sc.mode}" scroll behaviour needs JavaScript`); out.pop(); continue; }
      supports = supports ?? 'animation-timeline: scroll()';
    }
    // responsive: disable and duration overrides map to media queries
    const mobile = a.responsive.mobile, tablet = a.responsive.tablet, bp = project.settings.breakpoints;
    const add = (media: string | undefined, d: string) => rules.push({ sel, decl: d, media, supports });
    add(undefined, decl);
    if (tablet?.disabled) add(`(max-width: ${bp.tablet}px)`, 'animation: none;');
    if (mobile?.disabled) add(`(max-width: ${bp.mobile}px)`, 'animation: none;');
    if ((tablet && (tablet.tracks || tablet.scroll || tablet.stagger)) || (mobile && (mobile.tracks || mobile.scroll || mobile.stagger))) notes.push({ level: 'warning', message: `"${name}": per-breakpoint keyframes/scroll overrides are not applied in CSS (only "disabled").` });
    // reduced motion
    const mode = a.reducedMotion || project.settings.reducedMotion;
    if (mode === 'instant') reduceRules.push(`  ${sel} { animation: none; ${Object.entries(style(1)).map(([k, v]) => `${k}: ${v};`).join(' ')} }`);
    if (mode === 'simplify') notes.push({ level: 'info', message: `"${name}": "simplify" reduced motion is applied as "disable" in CSS.` });
    (byTarget.get(sel) ?? byTarget.set(sel, []).get(sel)!).push(kName);
    included.push(a.id);
    (rules[rules.length - 1] as { mode?: string }).mode = mode;
  }

  const body: string[] = [];
  const respects = (r: { mode?: string }) => r.mode !== 'ignore';
  const render = (r: { sel: string; decl: string; media?: string; supports?: string }) => {
    let s = `${r.sel} { ${r.decl} }`;
    if (r.media) s = `@media ${r.media} { ${s} }`;
    if (r.supports) s = `@supports (${r.supports}) { ${s} }`;
    return s;
  };
  const always = rules.filter((r) => !respects(r as never)).map(render), guarded = rules.filter((r) => respects(r as never)).map(render);
  if (guarded.length) body.push(`@media (prefers-reduced-motion: no-preference) {\n${guarded.map((g) => g.split('\n').map((l) => `  ${l}`).join('\n')).join('\n')}\n}`);
  if (always.length) body.push(always.join('\n'));
  if (reduceRules.length) body.push(`@media (prefers-reduced-motion: reduce) {\n${reduceRules.join('\n')}\n}`);
  const header = `/* Motion Forge: pure CSS animations from "${project.name.replace(/\*\//g, '')}". Scroll-driven rules need animation-timeline support (Chromium, Safari 26+); elsewhere those elements simply stay in their normal state. */`;
  if (!included.length) notes.push({ level: 'warning', message: 'Nothing in this project can be expressed as pure CSS. Use the JavaScript export.' });
  return { css: `${header}\n${out.join('\n\n')}\n\n${body.join('\n\n')}\n`, included, skipped, notes };
}
