import rawKit from './kit.js?raw';
import rawAnim from '../studio/anim.js?raw';
import type { Project } from '../model';
import { HELPERS, MODULES, TX_CSS, normalizeTx, txKit } from './index';

export type TxExport = { js: string; css: string; bytes: number; modules: string[] };

/** Everything a module needs at run time; labels, descriptions and UI hints stay in the editor. */
const slim = (m: (typeof MODULES)[string]) => ({
  id: m.id, kind: m.kind, deps: m.deps, glsl: m.glsl,
  p: m.p.map((P) => ({ k: P.k, t: P.t, def: P.def, min: P.min, max: P.max, opts: P.opts ? P.opts.map((o) => [o[0]]) : undefined })),
});
const squeezeGlsl = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
/** Drops comments and indentation: the embedded source is a few KB smaller and behaves identically. */
const squeezeJs = (src: string, exportName: string) => src
  .replace(new RegExp(`^export default ${exportName};\\s*$`, 'm'), '').replace(/\/\*[\s\S]*?\*\//g, '')
  .split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//')).join('\n');

/**
 * The kit source an export embeds, pruned to the effect modules the project actually uses. Returns null when the project has no
 * GPU transition, so projects that do not use the feature export byte-identically to before. The keyframe driver is embedded only
 * when the transition actually has keyframes, so transitions without them export exactly as before the Studio existed.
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
  const factory = squeezeJs(rawKit, 'mfTxFactory');
  const animated = (normalizeTx(tx)?.studio?.tracks.length ?? 0) > 0;
  const args = `${JSON.stringify(mods)}, ${JSON.stringify(helpers)}`;
  const js = animated
    ? `const mfTx = (function () {\n${factory}\n${squeezeJs(rawAnim, 'mfTxAnim')}\nreturn mfTxAnim(mfTxFactory(${args}));\n})();`
    : `const mfTx = (function () {\n${factory}\nreturn mfTxFactory;\n})()(${args});`;
  return { js, css: TX_CSS.trim(), bytes: new TextEncoder().encode(js).length, modules: used };
}
