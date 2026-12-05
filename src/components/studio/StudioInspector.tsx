import { MODULES, txKit, type TxConfig, type TxLayer, type TxParam, type TxParamValue } from '@/lib/transitions';
import * as D from '@/lib/studio/doc';
import './studio-pro.css';

type Desc = { k: string; label: string; t: TxParam['t']; min?: number; max?: number; step?: number; u?: string; opts?: TxParam['opts']; adv?: boolean };
const FIELD: Record<string, Desc> = {
  '@str': { k: '@str', label: 'Strength', t: 'f', min: 0, max: 3, step: 0.01 },
  '@w0': { k: '@w0', label: 'Starts at', t: 'f', min: 0, max: 0.98, step: 0.01 },
  '@w1': { k: '@w1', label: 'Ends at', t: 'f', min: 0.02, max: 1, step: 0.01 },
  '@o': { k: '@o', label: 'Outgoing picture', t: 'f', min: -3, max: 3, step: 0.01 },
  '@n': { k: '@n', label: 'Incoming picture', t: 'f', min: -3, max: 3, step: 0.01 },
  '@moff': { k: '@moff', label: 'Mask offset', t: 'f', min: -1, max: 1, step: 0.01 },
  '@mcont': { k: '@mcont', label: 'Mask contrast', t: 'f', min: 0.2, max: 6, step: 0.05 },
};
const KIND: Record<string, string> = { reveal: 'Mask', distort: 'Warp', chroma: 'Colour split', chan: 'Channel offset', blur: 'Blur', color: 'Colour' };
const PERF: Record<string, string> = {
  light: 'Light: a few texture reads and little maths per pixel.',
  medium: 'Medium: noticeable per-pixel work, fine on most devices.',
  heavy: 'Heavy: many noise octaves or texture reads per pixel. Detail is reduced automatically on weaker devices; use the Performance quality setting if the preview stutters.',
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const fmt = (v: number, step = 0.01) => (step >= 1 ? String(Math.round(v)) : v.toFixed(step >= 0.1 ? 1 : 2));
const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : '#000000');

type Props = { cfg: TxConfig; layer: TxLayer | undefined; p: number; commit(next: TxConfig, key?: string): void };

/** Parameters of the selected layer. Every numeric, toggle, point and colour value has a keyframe diamond; select values are compile-time and have none. */
export function StudioInspector({ cfg, layer, p, commit }: Props) {
  if (!layer) return <p className="st-empty">This transition has no layers yet. Add one from the Layers list.</p>;
  const mod = MODULES[layer.m];
  if (!mod) return <p className="st-empty">This layer uses an unknown effect. Replace it in the Layers list.</p>;
  const locked = D.isLocked(cfg, layer.id), id = layer.id;
  const track = (k: string) => D.trackOf(cfg, id, k);
  const keyedHere = (k: string) => !!track(k)?.keys.some((x) => Math.abs(x.t - p) < D.KEY_EPS);
  const val = (k: string): TxParamValue => D.currentValue(cfg, id, k, p) ?? (
    k === '@str' ? 1 :
    k === '@w0' ? 0 :
    k === '@w1' ? 1 :
    k === '@o' || k === '@n' ? 0 :
    k === '@moff' ? 0 :
    k === '@mcont' ? 1 :
    mod.p.find((P) => P.k === k)?.def ??
    0
  );
  const edit = (k: string, v: TxParamValue) => commit(track(k) ? D.setKey(cfg, id, k, p, v).cfg : D.setValue(cfg, id, k, v), `v-${id}-${k}`);
  const toggle = (k: string) => {
    const t = track(k), i = t ? t.keys.findIndex((x) => Math.abs(x.t - p) < D.KEY_EPS) : -1;
    commit(i >= 0 ? D.removeKey(cfg, id, k, i) : D.setKey(cfg, id, k, p, val(k)).cfg);
  };

  const row = (d: Desc) => {
    const v = val(d.k), animated = !!track(d.k), keyed = keyedHere(d.k), canKey = d.t !== 's' && !locked;
    const label = d.label ?? d.k;
    return <div className={`st-row ${animated ? 'animated' : ''}`} key={d.k}>
      <span className="st-lab">{label}</span>
      <div className="st-ctl">
        {d.t === 'f' && <><input type="range" aria-label={label} min={d.min} max={d.max} step={d.step ?? 0.01} value={v as number} disabled={locked} onChange={(e) => edit(d.k, parseFloat(e.target.value))} /><output>{fmt(v as number, d.step)}{d.u ?? ''}</output></>}
        {d.t === 'b' && <input type="checkbox" aria-label={label} checked={v === 1} disabled={locked} onChange={(e) => edit(d.k, e.target.checked ? 1 : 0)} />}
        {d.t === 's' && <select aria-label={label} value={String(v)} disabled={locked} onChange={(e) => commit(D.setValue(cfg, id, d.k, Number(e.target.value)))}>{(d.opts ?? []).map((o) => <option key={o[0]} value={o[0]}>{o[1] ?? o[0]}</option>)}</select>}
        {d.t === 'pt' && <div className="st-pt">{[0, 1].map((i) => <input key={i} type="range" aria-label={`${label} ${i ? 'vertical' : 'horizontal'}`} min={d.min ?? -0.5} max={d.max ?? 1.5} step={0.01} value={(v as [number, number])[i]} disabled={locked}
          onChange={(e) => { const n = [...(v as [number, number])] as [number, number]; n[i] = parseFloat(e.target.value); edit(d.k, n); }} />)}</div>}
        {d.t === 'c' && <input type="color" aria-label={label} value={hex(v)} disabled={locked} onChange={(e) => edit(d.k, e.target.value)} />}
      </div>
      {d.t !== 's' ? <button type="button" className={`st-diamond ${keyed ? 'keyed' : animated ? 'animated' : ''}`} disabled={!canKey} aria-pressed={keyed} onClick={() => toggle(d.k)}
        aria-label={keyed ? `Remove the ${label} keyframe at this point` : `Add a ${label} keyframe at this point`} title={keyed ? 'Remove keyframe here' : 'Add keyframe here'}>{keyed ? '◆' : '◇'}</button> : <span />}
    </div>;
  };
  const sel = (label: string, value: string, opts: string[], onChange: (v: string) => void) => <div className="st-row" key={label}>
    <span className="st-lab">{label}</span><div className="st-ctl"><select aria-label={label} value={value} disabled={locked} onChange={(e) => onChange(e.target.value)}>{opts.map((o) => <option key={o} value={o}>{cap(o)}</option>)}</select></div><span />
  </div>;

  /** Controls that only matter while another control has a certain value (module parameter `when`) stay hidden until then. */
  const visible = (P: TxParam): boolean => {
    const w = P.when; if (!w) return true;
    const v = Number(val(w[0]));
    if (w[1] === 'in') return (w[2] as number[]).includes(v);
    const n = w[2] as number;
    return w[1] === '<' ? v < n : w[1] === '>' ? v > n : v === n;
  };
  const params = mod.p.filter((P) => !P.adv && visible(P)), adv = mod.p.filter((P) => P.adv && visible(P));
  const asDesc = (P: TxParam): Desc => ({ k: P.k, label: P.label ?? P.k, t: P.t, min: P.min, max: P.max, step: P.step, u: P.u, opts: P.opts, adv: P.adv });
  return <div className="st-inspector">
    <header className="st-ihead"><div><b>{layer.name}</b><small>{KIND[mod.kind] ?? mod.kind}{locked ? ' · locked' : ''}</small></div>
      {mod.perf && <span className={`st-perf ${mod.perf}`} title={PERF[mod.perf]}>{cap(mod.perf)}</span>}</header>
    <p className="st-desc">{mod.desc}</p>
    <fieldset className="st-group" disabled={false}>
      <legend>Parameters</legend>
      {params.map((P) => row(asDesc(P)))}
      {adv.length > 0 && <details><summary>Advanced</summary>{adv.map((P) => row(asDesc(P)))}</details>}
    </fieldset>
    <fieldset className="st-group">
      <legend>Layer</legend>
      {row(FIELD['@str'])}{row(FIELD['@w0'])}{row(FIELD['@w1'])}
      {sel('Applies to', layer.tgt, ['both', 'out', 'in', 'result'], (v) => commit(D.patchLayer(cfg, id, { tgt: v as TxLayer['tgt'] })))}
      {mod.kind === 'reveal' && sel('Combine with layers above', layer.bl, txKit.BLENDS, (v) => commit(D.patchLayer(cfg, id, { bl: v })))}
      {sel('Timing curve', layer.shape?.t ?? 'linear', txKit.CURVE_IDS, (v) => commit(D.patchLayer(cfg, id, { shape: txKit.normEase({ ...(layer.shape ?? {}), t: v }, false, 'linear') })))}
      {mod.kind !== 'reveal' && sel('Intensity over time', layer.env?.t ?? 'none', ['none', 'bell', 'rise', 'fall'], (v) => commit(D.patchLayer(cfg, id, { env: { ...(layer.env ?? { pk: 0.5, pw: 0.35 }), t: v as TxLayer['env']['t'] } })))}
      {mod.kind !== 'reveal' && mod.kind !== 'color' && <>{row(FIELD['@o'])}{row(FIELD['@n'])}</>}
      <div className="st-row"><span className="st-lab">Play backwards</span><div className="st-ctl"><input type="checkbox" aria-label="Play backwards" checked={!!layer.rev} disabled={locked} onChange={(e) => commit(D.patchLayer(cfg, id, { rev: e.target.checked }))} /></div><span /></div>
    </fieldset>
    {layer.mk && <fieldset className="st-group">
      <legend>Mask</legend>
      <div className="st-row"><span className="st-lab">Invert</span><div className="st-ctl"><input type="checkbox" aria-label="Invert mask" checked={layer.mk.inv === 1} disabled={locked} onChange={(e) => commit(D.patchLayer(cfg, id, { mk: { ...layer.mk!, inv: e.target.checked ? 1 : 0 } }))} /></div><span /></div>
      {row(FIELD['@moff'])}{row(FIELD['@mcont'])}
    </fieldset>}
  </div>;
}
