import mfTxFactory from './kit.js';
import mfTxAnim from '../studio/anim.js';
import { HELPERS as BASE_HELPERS, MODULES as BASE_MODULES, MODULE_LIST as BASE_MODULE_LIST } from './modules.js';
import { HELPERS_PRO } from '../studio/helpers-pro.js';
import { STUDIO_MODULES, STUDIO_MODULE_LIST } from '../studio/modules-studio.js';
import { STUDIO2_MODULES, STUDIO2_MODULE_LIST } from '../studio/modules-studio-2.js';
import { STUDIO3_MODULES, STUDIO3_MODULE_LIST } from '../studio/modules-studio-3.js';
import { STUDIO4_MODULES, STUDIO4_MODULE_LIST } from '../studio/modules-studio-4.js';
import { STUDIO_CATEGORY, STUDIO_PRESETS } from '../studio/presets-studio.js';
import { PRO_CATEGORY, PRO_PRESETS } from '../studio/presets-studio-3.js';
import { PRO_PRESETS_2 } from '../studio/presets-studio-4.js';
import { CATEGORIES as BASE_CATEGORIES, PRESETS as BASE_PRESETS, presetConfig as basePresetConfig } from './presets.js';
import type { TxPreset } from './presets.js';
import type { TxStudioPreset } from '../studio/presets-studio.js';
import { cleanStudio } from '../studio/extras';
import type { TxConfig } from './kit.js';
import type { TxAnimKit } from '../studio/anim.js';

export type {
  TxConfig, TxLayer, TxEase, TxKit, TxModule, TxParam, TxParamValue, TxController, TxRenderer,
  TxTrack, TxKey, TxStudio, TxLayerMeta, TxGroup, TxMarker,
} from './kit.js';
export type { TxAnimKit } from '../studio/anim.js';
export type { TxPreset, TxControl } from './presets.js';
export type { TxStudioPreset } from '../studio/presets-studio.js';

/** The preset library: the original presets plus the Studio pack and the Pro pack (each with its own category). */
export const CATEGORIES = [...BASE_CATEGORIES, STUDIO_CATEGORY, PRO_CATEGORY];
export const PRESETS: TxStudioPreset[] = [...BASE_PRESETS, ...STUDIO_PRESETS, ...PRO_PRESETS, ...PRO_PRESETS_2];
export const PRESET_MAP: Record<string, TxStudioPreset> = Object.fromEntries(PRESETS.map((p) => [p.id, p]));

/** The effect registry: the original modules plus the Studio and Pro sets. Presets, the carousel runtime and exports all read this one list. */
export const MODULE_LIST = [...BASE_MODULE_LIST, ...STUDIO_MODULE_LIST, ...STUDIO2_MODULE_LIST, ...STUDIO3_MODULE_LIST, ...STUDIO4_MODULE_LIST];
export const MODULES = { ...BASE_MODULES, ...STUDIO_MODULES, ...STUDIO2_MODULES, ...STUDIO3_MODULES, ...STUDIO4_MODULES };
/** Shared GLSL blocks. The Pro blocks (noise2, fields2, ramp) are only embedded in a shader or an export when an effect that needs them is used. */
export const HELPERS: Record<string, string> = { ...BASE_HELPERS, ...HELPERS_PRO };
/** True for effects that come with the Studio (the editor marks them in the Add list). */
export const isStudioModule = (id: string): boolean => id in STUDIO_MODULES || id in STUDIO2_MODULES || id in STUDIO3_MODULES || id in STUDIO4_MODULES;

/**
 * The one transition kit instance the editor uses: the GPU kit plus the keyframe driver. Exports embed the same sources (see
 * export.ts). Its `controller` applies keyframes (`config.studio.tracks`) before each frame; configs without tracks behave exactly
 * as before.
 */
export const txKit: TxAnimKit = mfTxAnim(mfTxFactory(MODULES, HELPERS));

/** Sanitises any value into a complete, in-range config, or undefined when there is none. Used by the project model. */
export const normalizeTx = (raw: unknown): TxConfig | undefined => {
  const cfg = txKit.normalize(raw) ?? undefined;
  if (!cfg) return undefined;
  const studio = cleanStudio(txKit, (raw as { studio?: unknown }).studio, cfg);
  if (studio) cfg.studio = studio; else delete cfg.studio;
  return cfg;
};

/**
 * Config for a preset. Original presets are built exactly as before; Studio presets (which may carry keyframes) are built here so their
 * layers get stable ids l0, l1 ... that their `ctl` and `tracks` refer to.
 */
export function presetConfig(preset: TxPreset, over: Partial<TxConfig> = {}): TxConfig {
  const sp = preset as TxStudioPreset;
  if (!sp.studio) return basePresetConfig(preset, over);
  const raw = {
    on: true, preset: sp.id, name: sp.name, duration: sp.dur ?? 1000, dir: { m: sp.dir ?? 'auto' },
    layers: sp.layers.map((l, i) => ({ id: 'l' + i, ...l })), studio: { v: 1, tracks: sp.tracks ?? [], meta: {}, groups: [], markers: [] }, ...over,
  };
  return normalizeTx(raw) ?? (txKit.normalize(raw) as TxConfig);
}

/** Stylesheet for the GPU layer. It is tiny, and it is appended to the editor preview and to every export that uses transitions. */
export const TX_CSS = `
.mf-gl{position:absolute;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none}
.mf-gl-in>.mf-bg:not(.mf-gl){opacity:0}
.mf-gl-out{background:transparent!important;box-shadow:none!important}
.mf-gl-out>.mf-bg,.mf-gl-out>.mf-shade{opacity:0}
`;
