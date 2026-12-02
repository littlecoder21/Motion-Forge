import type { Project } from '../model';
import { analyzeFeatures, CSS_MOTIONS, LITE_LAYOUTS } from './features';
import type { ExportPlan, FeatureReport, RuntimeTier, TierOverride } from './types';

export const TIER_NAMES: Record<RuntimeTier, string> = {
  1: 'Native CSS', 2: 'Lightweight', 3: 'Interactive', 4: 'Advanced Motion', 5: 'Full Spatial',
};

/** Every flag the lightweight runtime source may mention. The compiler defines all of them, so an undefined flag is a bug, not a `false`. */
export const LITE_FLAG_NAMES = [
  'paged', 'nonpaged', 'layout_multi', 'layout_centered', 'layout_coverflow', 'layout_stack', 'layout_spotlight', 'layout_fan', 'layout_wheel', 'layout_deck',
  'm_fade', 'm_zoom', 'm_lift', 'm_zoomthrough', 'm_flip', 'm_tilt', 'm_depthpush', 'm_wipe', 'm_circle', 'm_blinds', 'm_blur', 'm_parallax',
  'pointer', 'wheel', 'wheel_scroll', 'wheel_swipe', 'keyboard', 'autoplay', 'progress', 'thumbs', 'dots', 'fraction', 'arrows', 'spring', 'waapi', 'responsive',
  'images', 'accent', 'gltx', 'l_image', 'l_overlay', 'l_eyebrow', 'l_title', 'l_body', 'l_cta', 'l_index', 'l_copy',
] as const;

export function liteFlags(p: Project, f: FeatureReport, max: boolean): Record<string, boolean> {
  const has = (l: string) => f.layouts.includes(l as never);
  const mo = (...m: string[]) => f.motions.some((x) => m.includes(x));
  const L = p.layers;
  const flags: Record<string, boolean> = {
    paged: f.paged, nonpaged: f.nonPaged,
    layout_multi: has('multi'), layout_centered: has('centered'), layout_coverflow: has('coverflow'), layout_stack: has('stack'), layout_spotlight: has('spotlight'),
    layout_fan: has('fan'), layout_wheel: has('wheel'), layout_deck: has('deck'),
    m_fade: mo('fade'), m_zoom: mo('zoom'), m_lift: mo('lift'), m_zoomthrough: mo('zoomthrough'), m_flip: mo('flip'), m_tilt: mo('tilt'), m_depthpush: mo('depthpush'),
    m_wipe: mo('wipe', 'diagonal', 'wave'), m_circle: mo('circle'), m_blinds: mo('blinds'), m_blur: mo('blur'), m_parallax: mo('parallax'),
    pointer: f.facts.pointer || max, wheel: f.facts.wheel || max, wheel_scroll: f.facts.wheelScroll || max, wheel_swipe: f.facts.wheelSwipe || max,
    keyboard: f.facts.keyboard || max, autoplay: f.facts.autoplay || max, progress: f.facts.progress, thumbs: f.facts.thumbs, dots: f.facts.dots, fraction: f.facts.fraction,
    arrows: p.nav.arrows, spring: f.facts.spring || max, responsive: f.facts.responsive,
    images: f.facts.images, l_image: L.image, l_overlay: L.overlay, l_eyebrow: L.eyebrow, l_title: L.title, l_body: L.body, l_cta: L.cta, l_index: L.index,
    l_copy: L.eyebrow || L.title || L.body || L.cta, accent: false, waapi: false,
  };
  flags.accent = flags.dots || flags.thumbs || flags.progress || flags.autoplay;
  flags.gltx = !!(p.tx && p.tx.on && f.paged);
  // The Web Animations path only handles the motions whose card states are linear in position (see CSS_MOTIONS).
  flags.waapi = f.facts.cssOnlyMotion || (f.paged && f.motions.every((m) => CSS_MOTIONS.includes(m)) && !flags.spring && f.facts.noOvershoot);
  if (max) { flags.m_fade = flags.m_zoom = flags.m_lift = flags.m_zoomthrough = flags.m_flip = flags.m_tilt = flags.m_depthpush = flags.m_wipe = flags.m_circle = flags.m_blinds = flags.m_blur = flags.m_parallax = f.paged; }
  return flags;
}

export function selectPlan(p: Project, override: TierOverride = 'auto'): ExportPlan {
  const features = analyzeFeatures(p);
  const unsupportedLayout = features.layouts.find((l) => !LITE_LAYOUTS.includes(l));
  const needsFull = features.blockers.length > 0 || !!unsupportedLayout;
  const reasons: string[] = [];
  let overridden = false;

  if (needsFull || override === 'full') {
    const spatial = features.layouts.includes('spatial');
    const tier: RuntimeTier = spatial || features.blockers.some((b) => b.tier === 5) ? 5 : 4;
    if (needsFull) features.blockers.forEach((b) => reasons.push(b.reason));
    else { reasons.push('Full engine selected manually. Everything the editor preview can do is available in this export.'); overridden = true; }
    return { tier, tierName: TIER_NAMES[tier], runtime: 'full', reasons, flags: {}, features, overridden };
  }

  const f = features.facts;
  const max = override === 'lite-max';
  let tier: RuntimeTier;
  if (!f.pointer && !f.wheel && !f.spring && f.allPaged && f.cssOnlyMotion) {
    tier = 1; reasons.push('Paged slider with CSS-capable motion and no drag, swipe or wheel input: one-slide moves run on the browser\'s animation engine.');
  } else if (!f.pointer && !f.wheel && !f.spring) {
    tier = 2; reasons.push('No drag, swipe or wheel input and no spring physics: a small position engine with navigation, autoplay and accessibility is enough.');
  } else {
    tier = 3;
    const why = [f.mouse && 'mouse drag', f.touch && 'touch swipe', f.wheel && 'wheel / touchpad', f.spring && 'spring physics'].filter(Boolean).join(', ');
    reasons.push(`Interactive input (${why}) needs pointer tracking and release physics.`);
  }
  if (max) { tier = 3; overridden = true; reasons.push('Lightweight runtime with every input feature compiled in (manual choice).'); }
  const flags = liteFlags(p, features, max);
  return { tier, tierName: TIER_NAMES[tier], runtime: 'lite', reasons, flags, features, overridden };
}

