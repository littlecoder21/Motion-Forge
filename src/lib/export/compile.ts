import { isPaged, type Project } from '../model';
import { extractAssets } from './assets';
import { fullCss, liteCss } from './css';
import { buildDiagnostics, reportMarkdown } from './diagnostics';
import { fullEngine, liteEngine } from './engine';
import { htmlFile, integrationJsFile, jsFile, reactFile, readmeFile, runtimeFile, type Parts } from './formats';
import { liteConfig, safeJson } from './runtime-config';
import { selectPlan } from './tiers';
import { transitionExport } from '../transitions/export';
import type { ExportBundle, ExportFile, ExportKind, ExportOptions, SizeReport } from './types';
import { validateProject } from './validate';

export const EXPORT_FILES: Record<ExportKind, { file: string; mime: string; label: string }> = {
  React: { file: 'Carousel.tsx', mime: 'text/plain', label: 'React component' },
  Runtime: { file: 'carousel-runtime.ts', mime: 'text/plain', label: 'Motion engine' },
  JS: { file: 'carousel.js', mime: 'text/javascript', label: 'Vanilla JS embed' },
  HTML: { file: 'carousel.html', mime: 'text/html', label: 'Standalone page' },
  CSS: { file: 'carousel.css', mime: 'text/css', label: 'Stylesheet' },
  JSON: { file: 'carousel-project.json', mime: 'application/json', label: 'Editable project' },
};

const bytes = (s: string) => new TextEncoder().encode(s).length;
export const ratioOf = (o?: ExportOptions) => (o?.ratio && o.ratio !== 'auto' ? o.ratio : '16 / 9');
const file = (kind: ExportKind, code: string): ExportFile => ({ name: EXPORT_FILES[kind].file, mime: EXPORT_FILES[kind].mime, label: EXPORT_FILES[kind].label, code });

/** Gzipped size of a string when the browser / Node provides CompressionStream; 0 otherwise. */
export async function gzipBytes(text: string): Promise<number> {
  if (typeof CompressionStream === 'undefined') return 0;
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return (await new Response(stream).arrayBuffer()).byteLength;
}

let fullEngineBytes = 0;

/**
 * The export compiler: validate → analyse → choose a runtime → generate only what the project needs → report.
 * Deterministic and synchronous. The same project and options always produce the same files.
 */
export function compileExport(input: Project, options: ExportOptions = {}): ExportBundle {
  const { project, notices } = validateProject(input);
  const plan = selectPlan(project, options.tier ?? 'auto');
  const minify = !!options.minify, ratio = ratioOf(options);
  const lite = plan.runtime === 'lite';

  const baseEngine = lite ? liteEngine(plan, minify) : fullEngine(minify);
  const mobileLayout = project.responsive.on ? project.responsive.mobile.layout : '';
  const tx = transitionExport(project, lite ? !!plan.flags.gltx : isPaged(project.layout) || (!!mobileLayout && isPaged(mobileLayout)));
  const engine = tx ? { ...baseEngine, code: tx.js + '\n' + baseEngine.code, bytes: baseEngine.bytes + tx.bytes } : baseEngine;
  const baseCss = lite ? liteCss(project, plan, ratio) : fullCss(ratio);
  const css = tx ? baseCss + '\n' + tx.css : baseCss;
  const config = lite ? liteConfig(project, plan) : project;
  const parts: Parts = { project, plan, css, engine: engine.code, config, ratio, minify };

  if (!fullEngineBytes) fullEngineBytes = fullEngine(false).bytes;
  const html = htmlFile(parts);
  const sizes: SizeReport = {
    html: bytes(html), css: bytes(css), js: engine.bytes, data: bytes(safeJson(config)), total: bytes(html), gzip: 0, fullEngine: fullEngineBytes, jsonProject: bytes(JSON.stringify(project, null, 2)),
  };
  const diagnostics = buildDiagnostics(project, plan, sizes, notices, engine.fromSource);
  const files: Record<ExportKind, ExportFile> = {
    React: file('React', reactFile(parts)), Runtime: file('Runtime', runtimeFile(parts)), JS: file('JS', jsFile(parts)), HTML: file('HTML', html),
    CSS: file('CSS', css), JSON: file('JSON', JSON.stringify(project, null, 2)),
  };
  const embedJs: ExportFile = { name: 'carousel-embed.js', mime: 'text/javascript', label: 'Website integration script', code: integrationJsFile(parts) };
  const readme: ExportFile = { name: 'README.md', mime: 'text/markdown', label: 'Read me', code: readmeFile(parts, project.slides.some((s) => s.image.startsWith('data:'))) };
  return { plan, diagnostics, files, embedJs, readme, project };
}

/** All files of the ZIP: images are written as files and referenced by path, so the code stays small. */
export function compileZip(input: Project, options: ExportOptions = {}) {
  const { project } = validateProject(input);
  const { project: bundled, assets } = extractAssets(project);
  const bundle = compileExport(bundled, options);
  const entries: { name: string; code: string }[] = [
    ...(['React', 'Runtime', 'CSS', 'HTML', 'JS', 'JSON'] as ExportKind[]).map((k) => ({ name: bundle.files[k].name, code: bundle.files[k].code })),
    { name: 'README.md', code: bundle.readme.code },
    { name: 'EXPORT-REPORT.md', code: reportMarkdown(bundle.diagnostics, project.name) },
  ];
  return { bundle, entries, assets };
}
