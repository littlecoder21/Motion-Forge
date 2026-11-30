/**
 * Public export API. The work is done by the export compiler in ./export (analysis → runtime selection → generation → report);
 * these wrappers keep the original function names for existing callers.
 */
import type { Project } from './model';
import { compileExport, EXPORT_FILES } from './export';
import type { ExportKind, ExportOptions } from './export';

export { EXPORT_FILES };
export type { ExportKind, ExportOptions };

export const exportCode = (kind: ExportKind, p: Project, o?: ExportOptions): string => compileExport(p, o).files[kind].code;
export const projectJson = (p: Project) => exportCode('JSON', p);
export const cssExport = (p: Project, o?: ExportOptions) => exportCode('CSS', p, o);
export const runtimeFile = (p: Project, o?: ExportOptions) => exportCode('Runtime', p, o);
export const reactExport = (p: Project, o?: ExportOptions) => exportCode('React', p, o);
export const jsExport = (p: Project, o?: ExportOptions) => exportCode('JS', p, o);
export const htmlExport = (p: Project, o?: ExportOptions) => exportCode('HTML', p, o);
export const readmeExport = (p: Project, o?: ExportOptions) => compileExport(p, o).readme.code;
