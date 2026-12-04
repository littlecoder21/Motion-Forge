import type { Project } from '../model';
import { safeJson } from './runtime-config';
import type { ExportPlan } from './types';

export type Parts = {
  project: Project; plan: ExportPlan; css: string; engine: string; config: unknown; ratio: string; minify: boolean;
};

const comment = (s: string) => s.replace(/\*\//g, '* /');
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
/** Text for a JS template literal: backslashes, backticks and `${` escaped. */
const templateText = (s: string) => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
const indent = (s: string, pad: string) => s.split('\n').map((l) => (l ? pad + l : l)).join('\n');
const banner = (p: Parts) => `MotionForge — "${comment(p.project.name)}" · ${p.plan.tierName} runtime (tier ${p.plan.tier} of 5)`;
const configText = (p: Parts) => safeJson(p.config, !p.minify);

/** Shared by the JS embed and the HTML page: mounting, lifecycle and (optionally) style injection around an engine that defines `createCarousel`. */
function iife(p: Parts, injectStyle: boolean, selector = '#carousel, [data-motionforge]'): string {
  const lines: string[] = [];
  lines.push(`(() => {`, `  'use strict';`);
  if (injectStyle) lines.push(`  const STYLE = \`${templateText(p.css)}\`;`);
  lines.push(`  const CONFIG = ${indent(configText(p), '  ').trimStart()};`, '');
  lines.push(indent(p.engine, '  '), '');
  lines.push(`  const SELECTOR = ${JSON.stringify(selector)};`, `  const mounted = new WeakMap();`);
  if (injectStyle) lines.push(`  const ensureStyle = () => {`, `    if (document.querySelector('style[data-motionforge]')) return;`, `    const style = document.createElement('style'); style.setAttribute('data-motionforge', ''); style.textContent = STYLE; document.head.appendChild(style);`, `  };`);
  lines.push(
    `  const resolveEl = (el) => (typeof el === 'string' ? document.querySelector(el) : el);`,
    `  /** Starts a slider on an element (or selector). Mounting the same element twice returns the running instance. */`,
    `  const mount = (el, overrides) => {`,
    `    el = resolveEl(el);`,
    `    if (!el) return null;`,
    `    if (mounted.has(el)) return mounted.get(el);`,
  );
  if (injectStyle) lines.push(`    ensureStyle();`);
  lines.push(
    `    if (!el.style.getPropertyValue('--mf-ratio')) el.style.setProperty('--mf-ratio', ${JSON.stringify(p.ratio)});`,
    `    const api = createCarousel(el, overrides ? Object.assign({}, CONFIG, overrides) : CONFIG);`,
    `    mounted.set(el, api);`,
    `    return api;`,
    `  };`,
    `  const destroy = (el) => { el = resolveEl(el); const api = el && mounted.get(el); if (api) { api.destroy(); mounted.delete(el); } };`,
    `  const mountAll = (scope = document) => Array.from(scope.querySelectorAll(SELECTOR)).map((el) => mount(el)).filter(Boolean);`,
    `  /** Optional: keeps sliders in sync with elements added to / removed from the page later. Returns a function that stops observing. */`,
    `  const observe = (scope = document) => {`,
    `    const observer = new MutationObserver((records) => records.forEach((r) => {`,
    `      r.addedNodes.forEach((node) => { if (node.nodeType === 1) { if (node.matches(SELECTOR)) mount(node); node.querySelectorAll(SELECTOR).forEach((el) => mount(el)); } });`,
    `      r.removedNodes.forEach((node) => { if (node.nodeType === 1) { if (node.matches(SELECTOR)) destroy(node); node.querySelectorAll(SELECTOR).forEach((el) => destroy(el)); } });`,
    `    }));`,
    `    observer.observe(scope, { childList: true, subtree: true });`,
    `    return () => observer.disconnect();`,
    `  };`,
    ``,
    `  window.MotionForge = { tier: ${p.plan.tier}, config: CONFIG, mount, mountAll, destroy, observe, createCarousel };`,
    `  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => mountAll(), { once: true }); else mountAll();`,
    `})();`,
  );
  return lines.join('\n');
}

export function jsFile(p: Parts): string {
  return `/* ${banner(p)}
 * One file, no dependencies. Add <div data-motionforge></div> (or <div id="carousel"></div>) anywhere, then:
 *   <script src="carousel.js" defer></script>
 * API:  MotionForge.mount(el | selector) · mountAll() · destroy(el) · observe()
 * Every method is safe to call more than once; destroy() removes all listeners, timers and frames.
 */
${iife(p, true)}
`;
}

export function integrationJsFile(p: Parts): string {
  return `/* ${banner(p)}
 * Website integration script. Include carousel.css separately and add an element with data-carousel.
 * API: MotionForge.mount(el | selector) · mountAll() · destroy(el) · observe()
 */
${iife(p, false, '[data-carousel]')}
`;
}

export function htmlFile(p: Parts): string {
  const first = p.project.slides[0];
  const preload = first?.image && /^(https?:\/\/|\.{0,2}\/)/.test(first.image) ? `\n<link rel="preload" as="image" href="${escapeHtml(first.image)}">` : '';
  const script = iife(p, false).replace(/<\/script/gi, '<\\/script');
  const titles = p.project.slides.map((s) => s.title).filter(Boolean);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(p.project.name)}</title>${preload}
<style>
${p.css.trimEnd()}
html,body{margin:0;background:#101317}
.page{max-width:1280px;margin:0 auto;padding:clamp(12px,3vw,40px)}
</style>
</head>
<body>
<main class="page">
  <div id="carousel"></div>
  <noscript>${titles.length ? `<ul>${titles.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>` : '<p>This slider needs JavaScript.</p>'}</noscript>
</main>
<script>
${script}
</script>
</body>
</html>
`;
}

export function runtimeFile(p: Parts): string {
  return `// @ts-nocheck
/* eslint-disable */
// ${banner(p)}
// Framework-free, no dependencies. Generated — change the project in MotionForge, then export again.
export type CarouselApi = {
  update(config: unknown): void; refresh(): void; resize(): void; goTo(index: number, silent?: boolean): void; go(direction: number): void;
  setPlaying(value: boolean): void; getIndex(): number; destroy(): void;
};
export type CarouselHooks = { onChange?: (index: number, source: string) => void; onPlay?: (playing: boolean) => void };

${p.engine}

export { createCarousel };
export default createCarousel;
`;
}

export function reactFile(p: Parts): string {
  return `'use client';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { CSSProperties } from 'react';
import { createCarousel } from './carousel-runtime';
import type { CarouselApi } from './carousel-runtime';
import './carousel.css';

// ${banner(p)}
const config = ${indent(configText(p), '').trimStart()};

export type CarouselProps = {
  className?: string;
  style?: CSSProperties;
  /** Controlled slide: changing it moves the slider (without calling onChange). */
  index?: number;
  onChange?: (index: number, source: string) => void;
};

/** The slider. The ref exposes goTo / go / setPlaying / getIndex / refresh. It is safe in React StrictMode: the effect cleans up fully. */
export const Carousel = forwardRef<Partial<CarouselApi>, CarouselProps>(function Carousel({ className, style, index, onChange }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<CarouselApi | null>(null);
  const latestOnChange = useRef(onChange);

  useEffect(() => { latestOnChange.current = onChange; }, [onChange]);

  useEffect(() => {
    if (!host.current) return;
    const instance = createCarousel(host.current, config, { onChange: (i: number, source: string) => latestOnChange.current?.(i, source) });
    api.current = instance;
    return () => { instance.destroy(); api.current = null; };
  }, []);

  useEffect(() => { if (index !== undefined) api.current?.goTo(index, true); }, [index]);

  useImperativeHandle(ref, () => ({
    goTo: (i: number, silent?: boolean) => api.current?.goTo(i, silent),
    go: (d: number) => api.current?.go(d),
    setPlaying: (v: boolean) => api.current?.setPlaying(v),
    getIndex: () => api.current?.getIndex() ?? 0,
    refresh: () => api.current?.refresh(),
  }), []);

  return <div ref={host} className={className} style={{ '--mf-ratio': ${JSON.stringify(p.ratio)}, ...style } as CSSProperties} />;
});

export default Carousel;
`;
}

export function readmeFile(p: Parts, hasAssets: boolean): string {
  const { plan } = p;
  return `# ${p.project.name}

Generated by MotionForge · **${plan.tierName} runtime (tier ${plan.tier} of 5)**

${plan.reasons.map((r) => `- ${r}`).join('\n')}

## Files

| File | Use |
| --- | --- |
| \`carousel.html\` | A complete standalone page. Open it in a browser. |
| \`carousel.js\` | Drop-in embed: add \`<div data-motionforge></div>\`, then \`<script src="carousel.js" defer></script>\`. Styles are injected by the script. |
| \`Carousel.tsx\` · \`carousel-runtime.ts\` · \`carousel.css\` | React / Next.js component (\`'use client'\`). Render \`<Carousel />\`. |
| \`carousel-project.json\` | The editable project. Import it back into MotionForge. |
| \`EXPORT-REPORT.md\` | What this export contains, its size, and anything worth checking. |
${hasAssets ? '| `assets/` | Uploaded images, referenced by relative path. |\n' : ''}
## Customising

- Colours, radius, shadows and typography are CSS custom properties (\`--mf-*\`) at the top of the stylesheet. Override them on your own selector.
- Set the shape with \`--mf-ratio\` (default \`${p.ratio}\`).
- Several sliders from this export can share a page. Different MotionForge exports on one page share the \`mf-\` class names and can mix styles.

## Notes

- No framework or library is required. Respects \`prefers-reduced-motion\`, supports keyboard navigation, and does no work while off-screen or idle.
- \`MotionForge.mount(el)\`, \`mountAll()\`, \`destroy(el)\` and \`observe()\` are available on the embed; every method is safe to call more than once.
`;
}
