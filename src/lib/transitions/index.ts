import mfTxFactory from './kit.js';
import mfTxAnim from '../studio/anim.js';
import { HELPERS, MODULES as BASE_MODULES, MODULE_LIST as BASE_MODULE_LIST } from './modules.js';
import { STUDIO_MODULES, STUDIO_MODULE_LIST } from '../studio/modules-studio.js';
import { cleanStudio } from '../studio/extras';
import type { TxConfig } from './kit.js';
import type { TxAnimKit } from '../studio/anim.js';

export type {
  TxConfig, TxLayer, TxEase, TxKit, TxModule, TxParam, TxParamValue, TxController, TxRenderer,
  TxTrack, TxKey, TxStudio, TxLayerMeta, TxGroup, TxMarker,
} from './kit.js';
export type { TxAnimKit } from '../studio/anim.js';
export { CATEGORIES, PRESETS, PRESET_MAP, presetConfig } from './presets.js';
export type { TxPreset, TxControl } from './presets.js';

/** The effect registry: the original modules plus the Studio set. Presets, the carousel runtime and exports all read this one list. */
export const MODULE_LIST = [...BASE_MODULE_LIST, ...STUDIO_MODULE_LIST];
export const MODULES = { ...BASE_MODULES, ...STUDIO_MODULES };
export { HELPERS };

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

/** Stylesheet for the GPU layer. It is tiny, and it is appended to the editor preview and to every export that uses transitions. */
export const TX_CSS = `
.mf-gl{position:absolute;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none}
.mf-gl-in>.mf-bg:not(.mf-gl){opacity:0}
.mf-gl-out{background:transparent!important;box-shadow:none!important}
.mf-gl-out>.mf-bg,.mf-gl-out>.mf-shade{opacity:0}
`;
