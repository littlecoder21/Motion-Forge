import mfTxFactory from './kit.js';
import { HELPERS, MODULES, MODULE_LIST } from './modules.js';
import type { TxConfig, TxKit } from './kit.js';

export type { TxConfig, TxLayer, TxEase, TxKit, TxModule, TxParam, TxParamValue, TxController, TxRenderer } from './kit.js';
export { CATEGORIES, PRESETS, PRESET_MAP, presetConfig } from './presets.js';
export type { TxPreset, TxControl } from './presets.js';
export { MODULES, MODULE_LIST, HELPERS };

/** The one transition kit instance the editor uses. Exports embed the same source (see export.ts). */
export const txKit: TxKit = mfTxFactory(MODULES, HELPERS);

/** Sanitises any value into a complete, in-range config, or undefined when there is none. Used by the project model. */
export const normalizeTx = (raw: unknown): TxConfig | undefined => txKit.normalize(raw) ?? undefined;

/** Stylesheet for the GPU layer. It is tiny, and it is appended to the editor preview and to every export that uses transitions. */
export const TX_CSS = `
.mf-gl{position:absolute;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none}
.mf-gl-in>.mf-bg:not(.mf-gl){opacity:0}
.mf-gl-out{background:transparent!important;box-shadow:none!important}
.mf-gl-out>.mf-bg,.mf-gl-out>.mf-shade{opacity:0}
`;
