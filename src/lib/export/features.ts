import type { Layout, Motion, Project } from '../model';
import { easingCurve } from './runtime-config';
import type { FeatureReport } from './types';

export const PAGED_LAYOUTS: Layout[] = ['standard', 'hero', 'vertical'];
/** Layouts the lightweight runtime implements. Everything else needs the full engine. */
export const LITE_LAYOUTS: Layout[] = ['standard', 'hero', 'vertical', 'multi', 'centered', 'coverflow', 'stack', 'spotlight', 'fan', 'wheel', 'deck'];
/** Motions whose card states are linear in position, so a one-slide move can run on the Web Animations API. */
export const CSS_MOTIONS: Motion[] = ['slide', 'fade', 'zoom', 'lift'];
const THREE_D_MOTIONS: Motion[] = ['flip', 'depthpush', 'tilt'];

const isPagedLayout = (l: Layout) => PAGED_LAYOUTS.includes(l);

/** The layouts a project can display: its own, plus the mobile layout when responsive overrides are on. */
export function effectiveLayouts(p: Project): Layout[] {
  const out: Layout[] = [p.layout];
  const m = p.responsive.on ? p.responsive.mobile.layout : '';
  if (m && !out.includes(m)) out.push(m);
  return out;
}

export function analyzeFeatures(p: Project): FeatureReport {
  const layouts = effectiveLayouts(p);
  const paged = layouts.some(isPagedLayout), nonPaged = layouts.some((l) => !isPagedLayout(l));
  const usesMotionField = paged;
  const motions: Motion[] = usesMotionField ? [...new Set<Motion>([p.motion, ...(p.motionOut ? [p.motionOut] : [])])] : [];
  const spring = !!p.fx.spring || (paged && p.motion === 'elastic');
  const pointer = p.nav.drag || p.nav.touch;
  const wheel = p.nav.wheel;
  const mo = !!p.mo;
  // Motion Engine sections are read loosely: this module only reports which of them are switched on.
  const moSections = (p.mo ?? {}) as unknown as Record<string, { on?: boolean } | undefined>;
  const vertical = layouts.some((l) => l === 'vertical') || (paged && Math.abs(Math.sin((p.angle * Math.PI) / 180)) > 0.7);
  const allPaged = layouts.every(isPagedLayout);

  const blockers: FeatureReport['blockers'] = [];
  if (layouts.includes('spatial')) blockers.push({ tier: 5, reason: 'The Spatial layout (3D formations, camera and pointer tilt) needs the full spatial engine.' });
  if (layouts.includes('marquee')) blockers.push({ tier: 4, reason: 'The Marquee layout runs a continuous scrolling loop that only the full engine implements.' });
  if (layouts.includes('accordion')) blockers.push({ tier: 4, reason: 'The Accordion layout resizes cards continuously, which only the full engine implements.' });
  if (mo) blockers.push({ tier: layouts.includes('spatial') ? 5 : 4, reason: 'A Motion Engine profile (per-property timing, paths, secondary motion, camera) is compiled by the full engine.' });
  if (p.fx.stagger > 0) blockers.push({ tier: 4, reason: `Stagger (${p.fx.stagger} ms) needs the engine's position-history renderer.` });

  const motionBlur = motions.includes('blur') || layouts.includes('spotlight');
  const clip = motions.some((m) => ['wipe', 'diagonal', 'wave', 'circle', 'blinds'].includes(m));
  const threeD = motions.some((m) => THREE_D_MOTIONS.includes(m)) || layouts.includes('coverflow') || layouts.includes('spatial');
  const curve = easingCurve(p);
  /** A curve whose control points stay inside 0..1 never overshoots, so a two-keyframe animation reproduces it exactly. */
  const noOvershoot = !curve || (curve[1] >= 0 && curve[1] <= 1 && curve[3] >= 0 && curve[3] <= 1);
  const cssOnlyMotion = paged && motions.every((m) => CSS_MOTIONS.includes(m)) && !spring && noOvershoot;

  const used: string[] = ['Slide navigation'];
  const add = (cond: boolean, label: string) => { if (cond) used.push(label); };
  add(!vertical || nonPaged, 'Horizontal movement'); add(vertical, 'Vertical movement');
  add(motions.includes('fade'), 'Fade'); add(motions.some((m) => ['zoom', 'zoomthrough', 'blur'].includes(m)) || layouts.some((l) => ['centered', 'coverflow', 'stack', 'spotlight', 'fan', 'deck'].includes(l)), 'Scale');
  add(motions.some((m) => ['flip', 'tilt'].includes(m)) || layouts.some((l) => ['coverflow', 'stack', 'fan', 'wheel', 'deck'].includes(l)), 'Rotation');
  add(motionBlur, 'Blur'); add(motions.includes('depthpush') || layouts.includes('coverflow') || layouts.includes('deck'), 'Depth'); add(threeD, '3D transforms');
  add(motions.includes('parallax'), 'Parallax'); add(clip, 'Reveal masks (clip-path)');
  add(layouts.includes('spatial'), 'Spatial formations'); add(!!moSections.cam?.on, 'Camera');
  add(p.nav.drag, 'Drag (mouse)'); add(p.nav.touch, 'Swipe (touch and pen)'); add(wheel, 'Wheel / touchpad'); add(p.nav.keyboard, 'Keyboard');
  add(p.autoplay, 'Autoplay'); add(p.loop, 'Loop'); add(pointer && p.fx.momentum, 'Momentum'); add(pointer && p.fx.momentum && p.fx.inertia > 0, 'Inertia');
  add(spring, 'Spring physics'); add(p.fx.stagger > 0, 'Stagger'); add(!!moSections.path?.on, 'Motion path'); add(!!moSections.sec?.on, 'Secondary motion');
  add(p.responsive.on, 'Responsive behaviour'); used.push('Accessibility (ARIA, reduced motion)');

  return {
    engine: mo ? 'motion-engine' : 'legacy', layouts, motions, paged, nonPaged, vertical, used, blockers,
    facts: {
      pointer, mouse: p.nav.drag, touch: p.nav.touch, wheel, wheelScroll: wheel && p.nav.wheelMode === 'scroll', wheelSwipe: wheel && p.nav.wheelMode === 'swipe', keyboard: p.nav.keyboard,
      autoplay: p.autoplay, loop: p.loop, spring, momentum: p.fx.momentum, stagger: p.fx.stagger > 0, progress: p.nav.progress, thumbs: p.nav.thumbs,
      dots: !p.nav.thumbs && p.nav.pagination === 'dots', fraction: !p.nav.thumbs && p.nav.pagination === 'fraction', arrows: p.nav.arrows,
      responsive: p.responsive.on, images: p.slides.some((s) => !!s.image), slides: p.slides.length, threeD, blur: motionBlur, clip, cssOnlyMotion, noOvershoot, allPaged,
    },
  };
}
