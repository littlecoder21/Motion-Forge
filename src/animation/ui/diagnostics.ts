import type { Project } from '../project/types';
import type { MotionForgeState } from '../runtime/index';
import { findConflicts } from '../project/ops';
import { validateProject, serializeProject } from '../project/schema';
import { exportNotes } from '../export';

export type Diagnostic = { level: 'error' | 'warning' | 'info'; message: string; targetId?: string; animationId?: string };

/** Everything worth telling the author, from the data (static) and from the live preview (runtime). */
export function collectDiagnostics(project: Project, frame: MotionForgeState | null): Diagnostic[] {
  const out: Diagnostic[] = [];
  const name = (id: string) => project.targets.find((t) => t.id === id)?.name ?? id;
  const issues = validateProject(JSON.parse(serializeProject(project))).issues;
  issues.forEach((i) => out.push({ level: i.level, message: i.message }));
  for (const c of findConflicts(project)) out.push({ level: 'warning', targetId: c.targetId, animationId: c.animationIds[c.animationIds.length - 1], message: `${c.animationIds.length} animations replace "${c.property}" on "${name(c.targetId)}". The later or higher-priority one wins.` });
  if (frame) {
    for (const [id, t] of Object.entries(frame.targets)) if (t.error) out.push({ level: 'error', targetId: id, message: `${name(id)}: ${t.error}` });
    for (const [id, a] of Object.entries(frame.animations)) if (a.error) out.push({ level: 'error', animationId: id, message: a.error });
    frame.errors.filter((m) => !/Nothing matches|Invalid selector|Unknown target|No selector/.test(m)).forEach((m) => out.push({ level: 'error', message: m }));
    frame.warnings.forEach((m) => out.push({ level: 'warning', message: m }));
  }
  exportNotes(project).filter((n) => !/replace "/.test(n.message) && !/does not exist/.test(n.message)).forEach((n) => out.push({ level: n.level, message: n.message }));
  const seen = new Set<string>();
  return out.filter((d) => { const k = d.level + d.message; if (seen.has(k)) return false; seen.add(k); return true; });
}
