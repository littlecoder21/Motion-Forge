import type { Project } from '../model';
import type { ExportPlan } from './types';

/** The cubic-bezier the preview engine uses for each easing name (kept in sync with makeEase in runtime.ts; a parity test guards it). */
export function easingCurve(p: Project): number[] | null {
  const ov = (p.fx.overshoot == null ? 60 : p.fx.overshoot) / 60;
  switch (p.easing) {
    case 'Linear': return null;
    case 'Ease in out': return [0.4, 0, 0.2, 1];
    case 'Spring': case 'Back': return [0.34, 1 + 0.56 * ov, 0.64, 1];
    case 'Expo out': return [0.16, 1, 0.3, 1];
    case 'Quart in out': return [0.76, 0, 0.24, 1];
    case 'Circ out': return [0, 0.55, 0.45, 1];
    case 'Custom': return [...(p.bezier || [0.22, 0.75, 0.25, 1])];
    default: return [0.22, 0.75, 0.25, 1];
  }
}

/**
 * The configuration the lightweight runtime reads: only values the compiled features can use.
 * Appearance (radius, shadow, overlay…) is compiled into the stylesheet instead, and slide fields for hidden layers are dropped.
 */
export function liteConfig(p: Project, plan: ExportPlan): Record<string, unknown> {
  const fl = plan.flags, L = p.layers;
  const slides = p.slides.map((s) => {
    const o: Record<string, unknown> = { color: s.color, accent: s.accent };
    if (L.title) o.title = s.title; if (L.eyebrow) o.eyebrow = s.eyebrow; if (L.body) o.body = s.body;
    if (L.cta) { o.cta = s.cta; if (s.href && s.href !== '#') o.href = s.href; }
    if ((L.image || p.nav.thumbs) && s.image) o.image = s.image;
    if (s.focal && s.focal !== '50% 50%') o.focal = s.focal;
    if (s.align) o.align = s.align; if (s.valign) o.valign = s.valign;
    return o;
  });
  const fx: Record<string, unknown> = { intensity: p.fx.intensity, depth: p.fx.depth, blur: p.fx.blur, delay: p.fx.delay, origin: p.fx.origin };
  if (fl.spring) Object.assign(fx, { spring: p.fx.spring, stiffness: p.fx.stiffness, damping: p.fx.damping });
  if (fl.pointer || fl.wheel) Object.assign(fx, { momentum: p.fx.momentum, inertia: p.fx.inertia });
  const nav: Record<string, unknown> = {
    arrows: p.nav.arrows, pagination: p.nav.pagination, progress: p.nav.progress, thumbs: p.nav.thumbs, position: p.nav.position,
    arrowStyle: p.nav.arrowStyle, paginationStyle: p.nav.paginationStyle, keyboard: p.nav.keyboard, drag: p.nav.drag, touch: p.nav.touch, wheel: p.nav.wheel,
    pauseOnHover: p.nav.pauseOnHover,
  };
  if (fl.wheel) nav.wheelMode = p.nav.wheelMode;
  if (fl.pointer || fl.wheel) Object.assign(nav, { invert: p.nav.invert, sensitivity: p.nav.sensitivity });
  const look: Record<string, unknown> = {
    cardW: p.look.cardW, cardH: p.look.cardH, align: p.look.align, valign: p.look.valign, font: p.look.font, cardStyle: p.look.cardStyle,
    sheen: p.look.sheen, border: p.look.border, grain: p.look.grain, reflect: p.look.reflect, stage: p.look.stage, text: p.look.text,
  };
  if (p.look.cardBackground) look.cardBackground = p.look.cardBackground;

  const c: Record<string, unknown> = {
    name: p.name, layout: p.layout, motion: p.motion, ease: easingCurve(p), duration: p.duration, gap: p.gap, loop: p.loop, seamlessLoop: p.seamlessLoop, active: p.active,
  };
  if (p.motionOut) c.motionOut = p.motionOut;
  if (p.layout === 'multi' || (p.responsive.on && p.responsive.mobile.layout === 'multi')) c.visible = p.visible;
  if (p.angle !== (p.layout === 'vertical' ? 90 : 0)) c.angle = p.angle;
  if (fl.autoplay) { c.autoplay = p.autoplay; c.interval = p.interval; }
  c.fx = fx; c.nav = nav; c.look = look;
  if (Object.values(L).some((v) => !v)) c.layers = L;
  if (p.responsive.on) c.responsive = p.responsive;
  if (fl.gltx && p.tx && p.tx.on) c.tx = p.tx;
  c.slides = slides;
  return c;
}

/** JSON that is safe inside <script> blocks and template literals. */
export const safeJson = (value: unknown, pretty = false) =>
  JSON.stringify(value, null, pretty ? 2 : 0).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
