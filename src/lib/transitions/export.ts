import rawKit from './kit.js?raw';
import { HELPERS, MODULES } from './modules.js';
import type { Project } from '../model';
import { TX_CSS, txKit } from './index';

export type TxExport = { js: string; css: string; bytes: number; modules: string[] };

/** Everything a module needs at run time; labels, descriptions and UI hints stay in the editor. */
const slim = (m: (typeof MODULES)[string]) => ({
  id: m.id, kind: m.kind, deps: m.deps, glsl: m.glsl,
  p: m.p.map((P) => ({ k: P.k, t: P.t, def: P.def, min: P.min, max: P.max, opts: P.opts ? P.opts.map((o) => [o[0]]) : undefined })),
});
const squeezeGlsl = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');

/**
 * The kit source an export embeds, pruned to the effect modules the project actually uses. Returns null when the project has no
 * GPU transition, so projects that do not use the feature export byte-identically to before.
 */
export function transitionExport(project: Project, enabled: boolean): TxExport | null {
  const tx = project.tx;
  if (!enabled || !tx || !tx.on) return null;
  const cfg = txKit.normalize(tx);
  if (!cfg || !cfg.on) return null;
  const used = [...new Set(cfg.layers.filter((l) => l.on).map((l) => l.m))].filter((id) => MODULES[id]);
  const mods: Record<string, unknown> = {};
  const deps = new Set<string>(['common']);
  used.forEach((id) => { mods[id] = { ...slim(MODULES[id]), glsl: squeezeGlsl(MODULES[id].glsl) }; MODULES[id].deps.forEach((d) => deps.add(d)); });
  const helpers: Record<string, string> = {};
  deps.forEach((d) => { if (HELPERS[d]) helpers[d] = squeezeGlsl(HELPERS[d]); });
  // Drop comments and indentation: the embedded kit is a few KB smaller and behaves identically.
  const factory = rawKit.replace(/^export default mfTxFactory;\s*$/m, '').replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//')).join('\n');
  const js = `const mfTx = (function () {\n${factory}\nreturn mfTxFactory;\n})()(${JSON.stringify(mods)}, ${JSON.stringify(helpers)});`;
  return { js, css: TX_CSS.trim(), bytes: new TextEncoder().encode(js).length, modules: used };
}
