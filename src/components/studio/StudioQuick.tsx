import { useMemo } from 'react';
import type { TxConfig, TxParamValue } from '@/lib/transitions';
import { presetOf, quickControls, readControl, writeControl, type QuickControl } from '@/lib/studio/quick';

type Props = { cfg: TxConfig; commit(next: TxConfig, key?: string, label?: string): void; onLayers(): void };
const fmt = (v: number, step: number) => (step >= 1 ? String(Math.round(v)) : v.toFixed(step >= 0.1 ? 1 : 2));
const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : '#000000');

/**
 * Quick mode: the few controls a preset was built around. It edits the same configuration as Layer and Graph mode (it only writes parameters,
 * never adds or removes layers), so anything done here can be refined in the other modes without losing it.
 */
export function StudioQuick({ cfg, commit, onLayers }: Props) {
  const preset = presetOf(cfg), controls = useMemo(() => quickControls(cfg), [cfg]);
  const set = (c: QuickControl, v: TxParamValue) => commit(writeControl(cfg, c, v), `q-${c.id}`, `Quick: ${c.label}`);
  const row = (c: QuickControl) => {
    const v = readControl(cfg, c); if (v === undefined) return null;
    const off = c.animated, note = off ? `${c.label} is animated; change it in the timeline.` : undefined;
    return <div className="st-row" key={c.id} title={note}>
      <span className="st-lab">{c.label}</span>
      <div className="st-ctl">
        {c.t === 'f' && <><input type="range" aria-label={c.label} min={c.min} max={c.max} step={c.step} value={v as number} disabled={off} onChange={(e) => set(c, parseFloat(e.target.value))} /><output>{fmt(v as number, c.step)}{c.u ?? ''}</output></>}
        {c.t === 'b' && <input type="checkbox" aria-label={c.label} checked={v === 1} disabled={off} onChange={(e) => set(c, e.target.checked ? 1 : 0)} />}
        {c.t === 's' && <select aria-label={c.label} value={String(v)} disabled={off} onChange={(e) => set(c, Number(e.target.value))}>{(c.opts ?? []).map((o) => <option key={o[0]} value={o[0]}>{o[1] ?? o[0]}</option>)}</select>}
        {c.t === 'pt' && <div className="st-pt">{[0, 1].map((i) => <input key={i} type="range" aria-label={`${c.label} ${i ? 'vertical' : 'horizontal'}`} min={c.min} max={c.max} step={0.01} value={(v as [number, number])[i]} disabled={off}
          onChange={(e) => { const n = [...(v as [number, number])] as [number, number]; n[i] = parseFloat(e.target.value); set(c, n); }} />)}</div>}
        {c.t === 'c' && <input type="color" aria-label={c.label} value={hex(v)} disabled={off} onChange={(e) => set(c, e.target.value)} />}
      </div>
      <span />
    </div>;
  };
  if (!preset || !controls.length) return <section className="st-quick" aria-label="Quick controls">
    <div className="st-tl-head"><b>Quick</b></div>
    <p className="st-empty">Quick controls come with a preset. Pick one from “Start from…” at the top, or work on the layers directly.</p>
    <div><button type="button" className="st-btn" onClick={onLayers}>Edit layers</button></div>
  </section>;
  const main = controls.filter((c) => !c.adv), adv = controls.filter((c) => c.adv);
  return <section className="st-quick" aria-label="Quick controls">
    <div className="st-tl-head"><b>{preset.name}</b><span className="st-hint">{preset.desc}</span><button type="button" className="st-small" onClick={onLayers}>Edit layers</button></div>
    <div className="st-quick-grid">{main.map(row)}</div>
    {adv.length > 0 && <details className="st-quick-adv"><summary>Advanced</summary><div className="st-quick-grid">{adv.map(row)}</div></details>}
  </section>;
}
