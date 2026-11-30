import { RUNTIME_CSS } from '../runtime-css';
import type { Project } from '../model';
import type { ExportPlan } from './types';

const r2 = (v: number) => Math.round(v * 100) / 100;
const isLight = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return false;
  const v = parseInt(m[1], 16);
  return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255 > 0.62;
};

/** Everything the stylesheet needs to know to drop rules the slider can never match. */
type Need = {
  font: string; cardStyle: string; sheen: boolean; border: boolean; grain: boolean; reflect: boolean; light: boolean; vignette: boolean;
  eyebrow: boolean; title: boolean; body: boolean; cta: boolean; index: boolean; overlay: boolean; copy: boolean;
  arrows: boolean; dots: boolean; thumbs: boolean; fraction: boolean; progress: boolean; play: boolean; nav: boolean;
  arrowStyle: string; paginationStyle: string; position: string; pointer: boolean; mouse: boolean;
};

export function needsOf(p: Project, plan: ExportPlan): Need {
  const f = plan.features.facts, L = p.layers, look = p.look;
  const arrows = p.nav.arrows, nav = arrows || f.dots || f.thumbs || f.fraction || p.autoplay || p.nav.progress;
  return {
    font: look.font, cardStyle: look.cardStyle, sheen: look.sheen, border: look.border, grain: look.grain > 0, reflect: look.reflect > 0,
    light: isLight(look.stage) || !isLight(look.text), vignette: look.vignette > 0,
    eyebrow: L.eyebrow, title: L.title, body: L.body, cta: L.cta, index: L.index, overlay: L.overlay, copy: L.eyebrow || L.title || L.body || L.cta,
    arrows, dots: f.dots, thumbs: f.thumbs, fraction: f.fraction, progress: p.nav.progress, play: p.autoplay, nav,
    arrowStyle: p.nav.arrowStyle, paginationStyle: p.nav.paginationStyle, position: p.nav.position, pointer: f.pointer, mouse: f.mouse,
  };
}

/** Decides whether this slider can ever match one selector. Unknown selectors are always kept. */
function keepSelector(sel: string, n: Need): boolean {
  const has = (re: RegExp) => re.test(sel);
  const styles = [...sel.matchAll(/\.mf-cs-(\w+)/g)].map((m) => m[1]);
  if (styles.length) return styles.includes(n.cardStyle);
  if (has(/\.mf-f-(serif|mono)/)) return has(new RegExp('\\.mf-f-' + n.font));
  if (has(/\.mf-drag/)) return n.mouse;
  if (has(/\.is-dragging/)) return n.pointer;
  if (has(/\.has-grain/)) return n.grain;
  if (has(/\.bf-on/) || has(/\.no-(image|overlay|eyebrow|title|body|cta|index)/)) return false; // spatial-only / layers that are simply not rendered
  if (has(/\.has-border/)) return n.border;
  if (has(/\.has-sheen/)) return n.sheen;
  if (has(/\.has-reflect/)) return n.reflect;
  if (has(/\.mf-light/)) return n.light && keepLightPart(sel, n);
  if (has(/\.mf-shade/)) return n.overlay;
  if (has(/\.mf-eyebrow/)) return n.eyebrow;
  if (has(/\.mf-copy h2/)) return n.title;
  if (has(/\.mf-copy p/)) return n.body;
  if (has(/\.mf-cta/)) return n.cta;
  if (has(/\.mf-index/)) return n.index;
  if (has(/\.mf-card\[data-(a|v)=/) || has(/^\.mf-copy$/)) return n.copy;
  if (has(/\.mf-progress/)) return n.progress;
  if (has(/\.mf-thumb/)) return n.thumbs;
  if (has(/\.mf-dot/) || has(/data-pagination-style/)) {
    if (!(n.dots || n.thumbs)) return false;
    const m = /data-pagination-style=(\w+)/.exec(sel);
    return m ? m[1] === n.paginationStyle : true;
  }
  if (has(/\.mf-frac/)) return n.fraction;
  if (has(/data-arrow-style/)) return n.arrows && has(new RegExp('data-arrow-style=' + n.arrowStyle));
  if (has(/\.mf-play/)) return n.play;
  if (has(/\.mf-sides/)) return n.arrows && n.position === 'sides';
  if (has(/data-pos=center/)) return n.position === 'center' && n.nav;
  if (has(/\.mf-btn/)) return n.arrows || n.play;
  if (has(/\.mf-(nav|bar|left|arrows)\b/)) return n.nav;
  if (has(/\.mf-root::after/)) return n.vignette;
  return true;
}

/** Splits a selector list at top-level commas (selectors here never contain commas inside parentheses). */
const splitSelectors = (list: string) => {
  const out: string[] = []; let depth = 0, cur = '';
  for (const ch of list) {
    if (ch === '(' || ch === '[') depth++; else if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur); return out;
};

/** Returns the line with unmatchable selectors removed, or null when nothing in it can apply. */
function filterLine(line: string, n: Need): string | null {
  if (line.startsWith('@media')) return line.includes('.mf-bar') ? (n.nav ? line : null) : line;
  if (line.startsWith('.mf-compact')) { // several rules share this line: keep only those whose target exists in this slider
    const rules = (line.match(/[^{}]+\{[^{}]*\}/g) || []).filter((r) => keepSelector(r.slice(0, r.indexOf('{')).replace('.mf-compact', '').trim() || '.mf-root', n));
    return rules.length ? rules.join('') : null;
  }
  const brace = line.indexOf('{');
  if (brace < 0) return line;
  const kept = splitSelectors(line.slice(0, brace)).filter((s) => keepSelector(s.trim(), n));
  return kept.length ? kept.join(',') + line.slice(brace) : null;
}

const keepLightPart = (sel: string, n: Need) => {
  if (/\.mf-dot/.test(sel)) return n.dots;
  if (/\.mf-thumb/.test(sel)) return n.thumbs;
  if (/\.mf-frac/.test(sel)) return n.fraction;
  if (/\.mf-btn/.test(sel)) return n.arrows || n.play;
  if (/\.mf-progress/.test(sel)) return n.progress;
  if (/\.mf-copy h2/.test(sel)) return n.title;
  if (/\.mf-cta/.test(sel)) return n.cta;
  return true;
};

/** The look settings the full engine writes as inline custom properties. The lightweight export puts them in the stylesheet instead, where they are easy to override. */
export function lookVariables(p: Project, n: Need): string {
  const L = p.look, s = L.shadow / 100;
  const tint = /^#([0-9a-f]{6})$/i.exec(L.overlayTint) ? parseInt(L.overlayTint.slice(1), 16) : 0x080d0f;
  const rgb = `${(tint >> 16) & 255},${(tint >> 8) & 255},${tint & 255}`;
  const v: string[] = [
    `--mf-r:${L.radius}px`,
    `--mf-shadow:${s > 0 ? `0 ${r2(18 * s)}px ${r2(50 * s)}px rgba(0,0,0,${r2(0.55 * s)})` : '0 0 0 0 transparent'}`,
    `--mf-shadow-a:${s > 0 ? `0 ${r2(26 * s)}px ${r2(70 * s)}px rgba(0,0,0,${r2(0.7 * s)})` : '0 0 0 0 transparent'}`,
    `--mf-ts:${L.titleScale / 100}`, `--mf-stage:${L.stage}`, `--mf-text:${L.text}`, `--mf-br:${L.brightness / 100}`,
  ];
  if (n.overlay) v.push(`--mf-overlay:rgba(${rgb},${L.overlay / 100})`, `--mf-overlay-faint:rgba(${rgb},.04)`);
  if (n.grain) v.push(`--mf-grain:${L.grain / 100}`);
  if (n.vignette) v.push(`--mf-vig:${r2((L.vignette / 100) * 0.75)}`);
  if (L.cardStyle === 'frame' || L.cardStyle === 'polaroid') v.push(`--mf-frame:${L.frame}`);
  if (L.cardStyle === 'glow') v.push(`--mf-glow:${r2(L.glow / 100)}`);
  if (n.reflect) v.push(`--mf-refl:${r2((L.reflect / 100) * 0.62)}`);
  return `.mf-root{${v.join(';')}}`;
}

/** Stylesheet for the lightweight runtime: only rules this slider can match, plus its look as custom properties. */
export function liteCss(p: Project, plan: ExportPlan, ratio: string): string {
  const n = needsOf(p, plan);
  const lines = RUNTIME_CSS.split('\n').map((l) => (l.trim() ? filterLine(l, n) : null)).filter((l): l is string => !!l);
  const base = lines.findIndex((l) => l.startsWith('.mf-root{'));
  const vars = lookVariables(p, n);
  if (base >= 0) lines.splice(base + 1, 0, vars); else lines.unshift(vars);
  return `/* MotionForge carousel — styles for this slider only. Override any --mf-* variable on your own selector. */\n${lines.join('\n')}\n#carousel,[data-motionforge]{--mf-ratio:${ratio}}\n`;
}

/** Stylesheet for the full engine: the editor's own stylesheet, unchanged (the engine writes the look inline). */
export function fullCss(ratio: string): string {
  return `/* MotionForge carousel — drop this next to your markup */\n${RUNTIME_CSS}\n#carousel,[data-motionforge]{--mf-ratio:${ratio}}\n`;
}
