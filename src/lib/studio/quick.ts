import { MODULES, PRESET_MAP, txKit, type TxConfig, type TxLayer, type TxParam, type TxParamValue, type TxStudioPreset } from '../transitions/index';
import * as D from './doc';

/**
 * Quick mode: the handful of controls a preset was designed around. A control is one slider, switch, choice or colour that edits one
 * parameter (plus any `also` targets, so paired masks and warps stay in step). It never adds or removes layers, so everything made
 * in Quick mode stays editable in Layer mode and Graph mode: it is the same configuration.
 */
export type QuickControl = {
  id: string; label: string; adv: boolean; layerId: string; param: string; also: [string, string][];
  t: TxParam['t']; min: number; max: number; step: number; u?: string; opts?: TxParam['opts'];
  /** True when the parameter has keyframes: its value is driven by the timeline, so Quick leaves it alone. */
  animated: boolean;
};

export const presetOf = (cfg: TxConfig): TxStudioPreset | undefined => (cfg.preset ? PRESET_MAP[cfg.preset] : undefined);

type Spec = Pick<QuickControl, 't' | 'min' | 'max' | 'step' | 'u' | 'opts'>;
function describe(layer: TxLayer, key: string): Spec | undefined {
  if (key.charAt(0) === '@') { const T = txKit.anim.target(layer, key); return T ? { t: 'f', min: T.min, max: T.max, step: 0.01 } : undefined; }
  const P = MODULES[layer.m]?.p.find((x) => x.k === key); if (!P) return undefined;
  return { t: P.t, min: P.min ?? 0, max: P.max ?? 1, step: P.step ?? 0.01, u: P.u, opts: P.opts };
}
/** The layer a preset's `ctl.layer` index refers to: by id (l0, l1 ...), and only while it is still the same effect. */
const layerFor = (cfg: TxConfig, pr: TxStudioPreset, index: number): TxLayer | undefined => {
  const l = cfg.layers.find((x) => x.id === 'l' + index); return l && l.m === pr.layers[index]?.m ? l : undefined;
};

/** Controls for the config's preset that still apply: a control disappears when its layer was deleted or replaced. */
export function quickControls(cfg: TxConfig): QuickControl[] {
  const pr = presetOf(cfg); if (!pr) return [];
  const out: QuickControl[] = [];
  pr.ctl.forEach((c) => {
    const l = layerFor(cfg, pr, c.layer); if (!l) return;
    const spec = describe(l, c.param); if (!spec) return;
    const also: [string, string][] = [];
    (c.also ?? []).forEach(([i, k]) => { const o = layerFor(cfg, pr, i); if (o && describe(o, k)) also.push([o.id, k]); });
    out.push({ id: c.id, label: c.label, adv: !!c.adv, layerId: l.id, param: c.param, also, ...spec, animated: !!D.trackOf(cfg, l.id, c.param) });
  });
  return out;
}

export function readControl(cfg: TxConfig, c: QuickControl): TxParamValue | undefined {
  const layer = cfg.layers.find((l) => l.id === c.layerId); if (!layer) return undefined;
  const T = txKit.anim.target(layer, c.param);
  if (T) {
    const v = T.get(layer);
    return v !== undefined ? v as TxParamValue : T.def as TxParamValue;
  }
  if (Object.prototype.hasOwnProperty.call(layer.p, c.param)) return layer.p[c.param] as TxParamValue;
  const P = MODULES[layer.m]?.p.find((x) => x.k === c.param);
  if (P?.def !== undefined) return P.def as TxParamValue;
  if (c.t === 's') return c.opts?.[0]?.[0] ?? 0;
  return undefined;
}
/** Sets the control's value on its parameter and on every `also` target. Animated controls are left alone. */
export function writeControl(cfg: TxConfig, c: QuickControl, value: TxParamValue): TxConfig {
  if (c.animated) return cfg;
  let next = D.setValue(cfg, c.layerId, c.param, value);
  c.also.forEach(([id, k]) => { next = D.setValue(next, id, k, value); });
  return next;
}
