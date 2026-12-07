import type { Project } from '../project/types';
import { exportConfig, featuresOf, safeJson } from './config';
import { runtimeSource, type RuntimeFormat } from './runtime-bundle';
import type { ExportFile, ExportOptions } from './types';

export const RUNTIME_FILE = 'motionforge-runtime.js';

export function runtimeFor(project: Project, opts: ExportOptions, format: RuntimeFormat = 'global'): string {
  const cfg = exportConfig(project, { only: opts.only });
  return runtimeSource({ features: featuresOf(cfg), minify: opts.runtime === 'min', format });
}

/** The animation code: the project's config plus a tiny init/destroy wrapper around the runtime. */
export function animationsScript(project: Project, opts: ExportOptions): string {
  const cfg = exportConfig(project, { only: opts.only });
  return `/* Motion Forge animations: "${project.name.replace(/\*\//g, '')}". Requires ${RUNTIME_FILE} to be loaded first. */
(function () {
  var config = ${safeJson(cfg)};
  var engine = null;

  /** Start the animations. Safe to call again: the previous run is cleaned up first. */
  function init(options) {
    if (engine) engine.destroy();
    engine = MotionForgeAnim.create(config, options || {});
    return engine;
  }
  function destroy() { if (engine) { engine.destroy(); engine = null; } }

  window.MotionForge = { init: init, destroy: destroy, config: config, get engine() { return engine; } };
${opts.autoInit ? `  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init(); });
  else init();
` : ''}})();
`;
}

export function vanillaFiles(project: Project, opts: ExportOptions): ExportFile[] {
  return [
    { path: RUNTIME_FILE, content: runtimeFor(project, opts), mime: 'text/javascript' },
    { path: 'motionforge-animations.js', content: animationsScript(project, opts), mime: 'text/javascript' },
  ];
}
/** Everything in one script, for pasting into a page builder's custom-code box. */
export const singleScript = (project: Project, opts: ExportOptions) => `${runtimeFor(project, opts)}\n${animationsScript(project, opts)}`;
