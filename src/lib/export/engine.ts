import liteSource from './runtime/lite.js?raw';
import fullSource from '../runtime.ts?raw';
import { createCarousel } from '../runtime';
import { lightMinify, prune, type FlagSet } from './preprocess';
import { LITE_FLAG_NAMES } from './tiers';
import type { ExportPlan } from './types';

/** Raw (unprocessed) lightweight runtime source — exposed for tests and the docs. */
export const LITE_SOURCE: string = liteSource;

/** `fromSource`: the code is the original commented source (not a toString() copy). `minified`: comments and indentation were stripped. */
export type EngineCode = { code: string; fromSource: boolean; minified: boolean; bytes: number };
const bytes = (s: string) => new TextEncoder().encode(s).length;

/** Lightweight runtime: feature blocks the project does not use are removed; the rest is plain, commented JavaScript. */
export function liteEngine(plan: ExportPlan, minify: boolean): EngineCode {
  const flags: FlagSet = {};
  for (const name of LITE_FLAG_NAMES) flags[name] = !!plan.flags[name];
  const f = plan.features;
  const motions = [...new Set(['slide', ...f.motions])];
  const caps = {
    layouts: f.layouts, motions, pointer: !!plan.flags.pointer, wheel: !!plan.flags.wheel, keyboard: !!plan.flags.keyboard, autoplay: !!plan.flags.autoplay, spring: !!plan.flags.spring,
  };
  let code = prune(LITE_SOURCE, flags);
  const marker = '/*@features*/ {}';
  if (!code.includes(marker)) throw new Error('export: the runtime source lost its feature marker');
  code = code.replace(marker, JSON.stringify(caps));
  if (minify) code = lightMinify(code);
  return { code, fromSource: true, minified: minify, bytes: bytes(code) };
}

const SIGNATURE = /export\s+function\s+createCarousel\s*\(\s*root\s*:\s*HTMLElement\s*,\s*initial\s*:\s*any\s*,\s*hooks\s*\?\s*:\s*any\s*\)\s*:\s*any\s*\{/;
const TS_LEFTOVER = /:\s*any\b|\bas\s+(?:any|unknown)\b|<any>/;

/**
 * Full engine for Motion Engine projects, spatial formations, marquee and accordion.
 * It is the very source file the preview runs, so the export cannot drift from it. The raw text keeps its comments and names
 * (Function#toString on a production build would hand back minified code), and falls back to that only if the source cannot be used as-is.
 */
export function fullEngine(minify: boolean): EngineCode {
  let code = '';
  let readable = false;
  if (SIGNATURE.test(fullSource)) {
    const stripped = fullSource
      .replace(/^\s*\/\/\s*@ts-nocheck\s*$/m, '')
      .replace(/^\s*\/\*\s*eslint-disable[^*]*\*\/\s*$/m, '')
      .replace(SIGNATURE, 'function createCarousel(root, initial, hooks) {');
    if (!TS_LEFTOVER.test(stripped.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''))) { code = stripped.trim(); readable = true; }
  }
  if (!code) code = `const createCarousel = ${createCarousel.toString()};`;
  if (minify && readable) code = lightMinify(code);
  return { code, fromSource: readable, minified: minify && readable, bytes: bytes(code) };
}
