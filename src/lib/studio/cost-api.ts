import { MODULES, type TxConfig } from '../transitions/index';
import { estimateCost as estimate, type Cost } from './cost.js';

export type { Cost };
/** The Studio's render-cost estimate: per-effect noise and texture-read counts from the real pipeline (see cost.js), for a quality level. */
export const estimateCost = (cfg: TxConfig, quality: 'performance' | 'balanced' | 'high' = 'balanced'): Cost => estimate(cfg, MODULES, quality);
