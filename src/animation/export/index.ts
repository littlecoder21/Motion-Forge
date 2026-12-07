import type { Project } from '../project/types';
import { findConflicts } from '../project/ops';
import { validateProject, serializeProject } from '../project/schema';
import { exportConfig, featuresOf } from './config';
import { cssExport } from './css';
import { htmlDocument } from './html';
import { integrationFiles } from './integration';
import { reactFiles } from './react';
import { runtimeFor, singleScript, vanillaFiles } from './vanilla';
import { DEFAULT_EXPORT_OPTIONS, type ExportFile, type ExportFormat, type ExportNote, type ExportOptions } from './types';

export * from './types';
export { exportConfig, featuresOf } from './config';
export { runtimeSource } from './runtime-bundle';

export type ExportBundle = { files: Record<ExportFormat, ExportFile[]>; notes: ExportNote[]; stats: { animations: number; runtimeBytes: number; features: string[] } };

/** Problems worth knowing about before shipping. */
export function exportNotes(project: Project, opts: ExportOptions = DEFAULT_EXPORT_OPTIONS): ExportNote[] {
  const notes: ExportNote[] = [];
  const cfg = exportConfig(project, { only: opts.only });
  if (!cfg.animations.length) notes.push({ level: 'warning', message: 'There are no enabled animations to export.' });
  const tIds = new Set(project.targets.map((t) => t.id));
  for (const a of project.animations) {
    if (!a.enabled) continue;
    if (!tIds.has(a.targetId)) notes.push({ level: 'error', message: `"${a.name}" points at a target that does not exist.` });
    if (!a.tracks.length && a.scroll?.mode !== 'horizontal' && a.scroll?.mode !== 'pin') notes.push({ level: 'warning', message: `"${a.name}" has no keyframes.` });
    if (a.scroll?.mode === 'trigger' && !a.tracks.length) notes.push({ level: 'warning', message: `"${a.name}" is a scroll trigger without keyframes.` });
  }
  const names = (id: string) => project.targets.find((t) => t.id === id)?.name ?? id;
  for (const c of findConflicts(project)) notes.push({ level: 'warning', message: `${c.animationIds.length} animations replace "${c.property}" on "${names(c.targetId)}"; the later or higher-priority one wins. Set one to add/blend, or change its priority.` });
  for (const t of project.targets) if (t.selector && /(^|[^\\])\s*$/.test(t.selector) === false) notes.push({ level: 'warning', message: `Selector for "${t.name}" looks incomplete.` });
  if (validateProject(JSON.parse(serializeProject(project))).issues.some((i) => i.level === 'error')) notes.push({ level: 'error', message: 'The project has validation errors (see Diagnostics).' });
  return notes;
}

export function compileExport(project: Project, options: Partial<ExportOptions> = {}): ExportBundle {
  const opts: ExportOptions = { ...DEFAULT_EXPORT_OPTIONS, ...options };
  const notes = exportNotes(project, opts);
  const css = cssExport(project, opts.only);
  const cfg = exportConfig(project, { only: opts.only });
  const features = [...featuresOf(cfg)];
  const vanilla = vanillaFiles(project, opts);
  const files: Record<ExportFormat, ExportFile[]> = {
    vanilla: [...vanilla, ...(opts.readme ? [{ path: 'snippet.html', content: `<script src="motionforge-runtime.js"></script>\n<script src="motionforge-animations.js"></script>\n`, mime: 'text/html' }] : [])],
    html: [{ path: 'index.html', content: htmlDocument(project, opts), mime: 'text/html' }],
    react: reactFiles(project, opts),
    css: [{ path: 'motionforge-animations.css', content: css.css, mime: 'text/css' }],
    integration: [...vanilla, ...integrationFiles(project, opts, notes)],
    json: [{ path: 'motionforge-project.json', content: serializeProject(project), mime: 'application/json' }, { path: 'motionforge-config.json', content: JSON.stringify(cfg, null, 2), mime: 'application/json' }],
  };
  css.notes.forEach((n) => notes.push({ ...n, message: `CSS: ${n.message}` }));
  css.skipped.forEach((s) => notes.push({ level: 'info', message: `CSS: skipped "${s.name}" because ${s.reason}.` }));
  return { files, notes, stats: { animations: cfg.animations.length, runtimeBytes: runtimeFor(project, opts).length, features } };
}
export { singleScript };
