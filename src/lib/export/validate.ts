import { normalizeProject, type Project } from '../model';
import type { Notice } from './types';

const SAFE_HREF = /^(?:https?:|mailto:|tel:|#|\/|\.\.?\/|[A-Za-z0-9_-][^:]*$)/i;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const get = (o: unknown, path: string): unknown => path.split('.').reduce<unknown>((acc, k) => (isObj(acc) ? acc[k] : undefined), o);

/** Numeric settings the editor clamps. If the incoming value differs from the normalised one, the export says so. */
const CHECKED = [
  'duration', 'interval', 'gap', 'visible', 'angle', 'fx.intensity', 'fx.depth', 'fx.blur', 'fx.delay', 'fx.stagger', 'fx.stiffness', 'fx.damping', 'fx.inertia',
  'nav.sensitivity', 'look.cardW', 'look.cardH', 'look.radius', 'look.shadow', 'responsive.breakpoint',
];

/**
 * Validates and normalises a project before any code is generated.
 * It never silently "fixes" something: each change becomes a notice the diagnostics panel shows.
 */
export function validateProject(input: unknown): { project: Project; notices: Notice[] } {
  const notices: Notice[] = [];
  const add = (level: Notice['level'], code: string, message: string) => notices.push({ level, code, message });
  const raw = isObj(input) ? input : {};

  if (!Array.isArray(raw.slides) || raw.slides.length === 0) add('error', 'no-slides', 'The project has no slides, so sample slides were generated. Add at least one slide before exporting.');
  const project = normalizeProject(input);

  for (const path of CHECKED) {
    const before = get(raw, path), after = get(project, path);
    if (typeof before === 'number' && Number.isFinite(before) && before !== after) add('warn', 'clamped', `${path} = ${before} is outside its allowed range and was set to ${String(after)}.`);
    else if (before !== undefined && typeof before !== 'number' && typeof after === 'number' && before !== after) add('warn', 'invalid-number', `${path} was not a valid number and was reset to ${String(after)}.`);
  }
  if (raw.easing !== undefined && raw.easing !== project.easing) add('warn', 'easing', `Unknown easing "${String(raw.easing)}" was replaced with "${project.easing}".`);
  if (raw.layout !== undefined && raw.layout !== project.layout) add('warn', 'layout', `Unknown layout "${String(raw.layout)}" was replaced with "${project.layout}".`);
  if (raw.motion !== undefined && raw.motion !== project.motion) add('warn', 'motion', `Unknown motion "${String(raw.motion)}" was replaced with "${project.motion}".`);
  if (raw.mo !== undefined && raw.mo !== null && !project.mo) add('warn', 'motion-profile', 'The Motion Engine profile could not be read, so the project exports with its classic motion settings.');

  // Links: a slide link is written into an <a href>. Script URLs would run in the visitor's browser, so they never ship.
  const slides = project.slides.map((slide, i) => {
    const href = (slide.href ?? '#').trim();
    if (SAFE_HREF.test(href) && !/^\s*(?:javascript|data|vbscript):/i.test(href)) return slide.href === href ? slide : { ...slide, href };
    add('warn', 'unsafe-link', `Slide ${i + 1} ("${slide.title || slide.name}") has a link that is not a web, mail, phone or relative address. It was replaced with "#".`);
    return { ...slide, href: '#' };
  });
  const safe: Project = { ...project, slides };

  // Content checks that depend on which layers are visible.
  const L = safe.layers;
  slides.forEach((s, i) => {
    if (L.title && !s.title.trim()) add('info', 'empty-title', `Slide ${i + 1} has no title; its card will show no heading.`);
    if (L.cta && s.cta.trim() && (s.href === '#' || !s.href)) add('info', 'cta-no-link', `Slide ${i + 1} shows a button ("${s.cta}") that links to "#".`);
  });
  const dataBytes = slides.reduce((sum, s) => sum + (s.image.startsWith('data:') ? s.image.length : 0), 0);
  if (dataBytes > 1_500_000) add('warn', 'heavy-images', `Embedded images add about ${(dataBytes / 1048576).toFixed(1)} MB to the exported code. The ZIP stores them as separate files, which is faster to load.`);
  slides.forEach((s, i) => { if (s.image.startsWith('data:') && s.image.length > 700_000) add('warn', 'large-image', `Slide ${i + 1} embeds a very large image (${Math.round(s.image.length / 1024)} KB). Resize it or use an image URL.`); });

  // Settings that exist but have no effect — say so instead of silently dropping them.
  const pagedLayouts = ['standard', 'hero', 'vertical'];
  if (!pagedLayouts.includes(safe.layout) && safe.layout !== 'spatial' && !safe.mo && safe.motion !== 'slide') add('info', 'motion-ignored', `The "${safe.motion}" transition only applies to Standard, Hero and Vertical layouts. The "${safe.layout}" layout moves its cards its own way.`);
  if (safe.layout === 'multi' && safe.visible < 2) add('info', 'visible', 'The Multi layout always shows at least 2 cards.');
  if (safe.autoplay && !safe.loop && safe.layout !== 'spatial') add('info', 'autoplay-stop', 'Autoplay stops on the last slide because Loop is off.');
  if (safe.nav.wheel && safe.nav.wheelMode === 'scroll') add('warn', 'wheel-hijack', 'Wheel input is set to "one slide per notch": while the pointer is over the slider, the page cannot be scrolled with the mouse wheel. Consider Touchpad swipe mode.');
  if (!safe.nav.keyboard && !safe.nav.arrows && safe.nav.pagination !== 'dots' && !safe.nav.thumbs && !safe.autoplay) add('warn', 'no-keyboard-path', 'Keyboard navigation, arrows, dots and thumbnails are all off, so keyboard users cannot move between slides.');
  if (safe.look.reflect > 0) add('info', 'reflect-support', 'The floor reflection uses -webkit-box-reflect, which Firefox ignores.');

  return { project: safe, notices };
}
