import type { TxConfig, TxKey, TxKit, TxLayer, TxParamValue, TxStudio, TxTrack } from '../transitions/kit.js';

/** A track resolved against a configuration (layer index, easing curves). Opaque to callers; pass it back to sample / apply. */
export type TxCompiled = { i: number; loop: string; rev: number; dl: number; sp: number; keys: { t: number; v: unknown; h: boolean; c: ((x: number) => number) | null }[] };
export type TxTarget = { t: 'f' | 'b' | 'pt' | 'c'; min: number; max: number; def: TxParamValue; get(l: TxLayer): TxParamValue; set(l: TxLayer, v: TxParamValue): void };
export type TxAnimApi = {
  version: number; FIELDS: Record<string, [number, number]>; MAX_TRACKS: number; MAX_KEYS: number;
  target(layer: TxLayer | undefined, key: string): TxTarget | null;
  clean(raw: unknown, cfg: TxConfig | null): TxTrack[];
  /** `studio` (optional) adds the groups' strength / timing / envelope to what `apply` does. */
  compile(tracks: TxTrack[], cfg: TxConfig | null, studio?: Pick<TxStudio, 'groups' | 'meta'> | null): TxCompiled[];
  sample(tr: TxCompiled, p: number): number | string | [number, number];
  apply(cfg: TxConfig, list: TxCompiled[], p: number): void;
  valueAt(cfg: TxConfig, studio: Pick<TxStudio, 'tracks'> | undefined | null, layerId: string, key: string, p: number): TxParamValue | undefined;
  targets(layer: TxLayer): [string, string, 'f' | 'b' | 'pt' | 'c', number | undefined, number | undefined][];
  localTime(tr: Pick<TxTrack, 'loop' | 'rev' | 'dl' | 'sp'>, p: number): number;
};
/** The transition kit plus keyframe animation. `controller` applies keyframes before every frame. */
export type TxAnimKit = TxKit & { anim: TxAnimApi };
declare const mfTxAnim: (kit: TxKit) => TxAnimKit;
export default mfTxAnim;
export type { TxKey };
