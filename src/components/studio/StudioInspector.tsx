import { useRef } from 'react';
import { MODULES, txKit, type TxConfig, type TxKey, type TxLayer, type TxParam, type TxParamValue } from '@/lib/transitions';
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
const curveLabel = (id: string) => (id === 'step' ? 'Step (hold, then jump)' : /^step\d+$/.test(id) ? `Steps (${id.slice(4)} levels)` : cap(id));

type Stop = [number, string];
type Pt = [number, number];
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const toStops = (v: unknown): Stop[] => (Array.isArray(v) ? (v as Stop[]).filter((s) => Array.isArray(s) && typeof s[1] === 'string') : []);
const toPts = (v: unknown): Pt[] => (Array.isArray(v) ? (v as Pt[]).filter((s) => Array.isArray(s) && typeof s[1] === 'number') : []);
const isPoint = (v: TxParamValue): v is Pt => Array.isArray(v) && v.length === 2 && typeof v[0] === 'number' && typeof v[1] === 'number';
const keyframeValue = (v: TxParamValue): TxKey['v'] | undefined => (typeof v === 'number' || typeof v === 'string' || isPoint(v) ? v : undefined);

/** Up to four colour stops: a colour and a position each, with add and remove. */
function GradientEditor({ value, disabled, label, onChange }: { value: unknown; disabled: boolean; label: string; onChange(v: Stop[]): void }) {
  const stops = toStops(value), css = `linear-gradient(90deg, ${stops.map((s) => `${s[1]} ${Math.round(s[0] * 100)}%`).join(', ')})`;
  const set = (i: number, patch: Partial<{ at: number; c: string }>) => onChange(stops.map((s, j) => (j === i ? [patch.at ?? s[0], patch.c ?? s[1]] : s)) as Stop[]);
  return <div className="st-grad">
    <div className="st-grad-bar" style={{ background: css }} role="img" aria-label={`${label}: ${stops.length} colour stops`} />
    {stops.map((s, i) => <div className="st-grad-stop" key={i}>
      <input type="color" aria-label={`${label} stop ${i + 1} colour`} value={s[1]} disabled={disabled} onChange={(e) => set(i, { c: e.target.value })} />
      <input type="range" aria-label={`${label} stop ${i + 1} position`} min={0} max={1} step={0.01} value={s[0]} disabled={disabled} onChange={(e) => set(i, { at: parseFloat(e.target.value) })} />
      <button type="button" className="st-small" disabled={disabled || stops.length <= 2} aria-label={`Remove stop ${i + 1}`} onClick={() => onChange(stops.filter((_, j) => j !== i))}>×</button>
    </div>)}
    <button type="button" className="st-small" disabled={disabled || stops.length >= 4} onClick={() => {
      const next: Stop[] = [...stops, [clamp01(stops.length ? stops[stops.length - 1][0] + 0.1 : 0.5), stops.length ? stops[stops.length - 1][1] : '#ffffff']];
      onChange(next.sort((a, b) => a[0] - b[0]));
    }}>Add stop</button>
  </div>;
}

/** A tone curve of two to four points. Drag a point; double-click empty space to add one, double-click a point to remove it. */
function CurveEditor({ value, disabled, label, onChange }: { value: unknown; disabled: boolean; label: string; onChange(v: Pt[]): void }) {
  const pts = toPts(value), svg = useRef<SVGSVGElement>(null), drag = useRef(-1), W = 160, H = 110;
  const at = (e: { clientX: number; clientY: number }): Pt => { const r = svg.current!.getBoundingClientRect(); return [clamp01((e.clientX - r.left) / r.width), clamp01(1 - (e.clientY - r.top) / r.height)]; };
  const move = (i: number, p: Pt) => onChange(pts.map((q, j) => (j === i ? p : q)).sort((a, b) => a[0] - b[0]) as Pt[]);
  const path = pts.map((q, i) => `${i ? 'L' : 'M'}${(q[0] * W).toFixed(1)} ${((1 - q[1]) * H).toFixed(1)}`).join(' ');
  return <svg ref={svg} className="st-curve" viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`${label}: curve with ${pts.length} points`}
    onPointerMove={(e) => { if (drag.current >= 0 && !disabled) move(drag.current, at(e)); }} onPointerUp={() => { drag.current = -1; }}
    onDoubleClick={(e) => { if (!disabled && pts.length < 4) onChange([...pts, at(e)].sort((a, b) => a[0] - b[0]) as Pt[]); }}>
    <path d={`M0 ${H} L${W} 0`} className="st-curve-ref" /><path d={path} className="st-curve-line" />
    {pts.map((q, i) => <circle key={i} cx={q[0] * W} cy={(1 - q[1]) * H} r={6} tabIndex={0} role="slider" aria-label={`${label} point ${i + 1}`} aria-valuetext={`input ${Math.round(q[0] * 100)}%, output ${Math.round(q[1] * 100)}%`}
      onPointerDown={(e) => { if (disabled) return; e.stopPropagation(); (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = i; }}
      onDoubleClick={(e) => { e.stopPropagation(); if (!disabled && pts.length > 2) onChange(pts.filter((_, j) => j !== i)); }}
      onKeyDown={(e) => { const d = e.shiftKey ? 0.1 : 0.02, dx = e.key === 'ArrowRight' ? d : e.key === 'ArrowLeft' ? -d : 0, dy = e.key === 'ArrowUp' ? d : e.key === 'ArrowDown' ? -d : 0; if ((dx || dy) && !disabled) { e.preventDefault(); move(i, [clamp01(q[0] + dx), clamp01(q[1] + dy)]); } }} />)}
  </svg>;
}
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
  const val = (k: string): TxParamValue => (mod.p.find((P) => P.k === k && (P.t === 'gr' || P.t === 'cv')) ? (layer.p[k] ?? mod.p.find((P) => P.k === k)!.def) : undefined) ?? D.currentValue(cfg, id, k, p) ?? (
    k === '@str' ? 1 :
    k === '@w0' ? 0 :
    k === '@w1' ? 1 :
    k === '@o' || k === '@n' ? 0 :
    k === '@moff' ? 0 :
    k === '@mcont' ? 1 :
    mod.p.find((P) => P.k === k)?.def ??
    0
  );
  const edit = (k: string, v: TxKey['v']) => commit(track(k) ? D.setKey(cfg, id, k, p, v).cfg : D.setValue(cfg, id, k, v), `v-${id}-${k}`);
  const toggle = (k: string) => {
    const t = track(k), i = t ? t.keys.findIndex((x) => Math.abs(x.t - p) < D.KEY_EPS) : -1;
    if (i >= 0) commit(D.removeKey(cfg, id, k, i));
    else {
      const value = keyframeValue(val(k));
      if (value !== undefined) commit(D.setKey(cfg, id, k, p, value).cfg);
    }
  };

  const row = (d: Desc) => {
    const v = val(d.k), animated = !!track(d.k), keyed = keyedHere(d.k), keyable = d.t !== 's' && d.t !== 'gr' && d.t !== 'cv', canKey = keyable && !locked;
    const label = d.label ?? d.k;
    return <div className={`st-row ${animated ? 'animated' : ''}`} key={d.k}>
      <span className="st-lab">{label}</span>
      <div className="st-ctl">
        {d.t === 'f' && <><input type="range" aria-label={label} min={d.min} max={d.max} step={d.step ?? 0.01} value={v as number} disabled={locked} onChange={(e) => edit(d.k, parseFloat(e.target.value))} /><output>{fmt(v as number, d.step)}{d.u ?? ''}</output></>}
        {d.t === 'b' && <input type="checkbox" aria-label={label} checked={v === 1} disabled={locked} onChange={(e) => edit(d.k, e.target.checked ? 1 : 0)} />}
        {d.t === 's' && <select aria-label={label} value={String(v)} disabled={locked} onChange={(e) => commit(D.setValue(cfg, id, d.k, Number(e.target.value)))}>{(d.opts ?? []).map((o) => <option key={o[0]} value={o[0]}>{o[1] ?? o[0]}</option>)}</select>}
        {d.t === 'pt' && <div className="st-pt">{[0, 1].map((i) => <input key={i} type="range" aria-label={`${label} ${i ? 'vertical' : 'horizontal'}`} min={d.min ?? -0.5} max={d.max ?? 1.5} step={0.01} value={(v as [number, number])[i]} disabled={locked}
          onChange={(e) => { const n = [...(v as [number, number])] as [number, number]; n[i] = parseFloat(e.target.value); edit(d.k, n); }} />)}</div>}
        {d.t === 'gr' && <GradientEditor value={v} disabled={locked} label={label} onChange={(n) => commit(D.setParam(cfg, id, d.k, n), `v-${id}-${d.k}`)} />}
        {d.t === 'cv' && <CurveEditor value={v} disabled={locked} label={label} onChange={(n) => commit(D.setParam(cfg, id, d.k, n), `v-${id}-${d.k}`)} />}
        {d.t === 'c' && <input type="color" aria-label={label} value={hex(v)} disabled={locked} onChange={(e) => edit(d.k, e.target.value)} />}
      </div>
      {keyable ? <button type="button" className={`st-diamond ${keyed ? 'keyed' : animated ? 'animated' : ''}`} disabled={!canKey} aria-pressed={keyed} onClick={() => toggle(d.k)}
        aria-label={keyed ? `Remove the ${label} keyframe at this point` : `Add a ${label} keyframe at this point`} title={keyed ? 'Remove keyframe here' : 'Add keyframe here'}>{keyed ? '◆' : '◇'}</button> : <span />}
    </div>;
  };
  const sel = (label: string, value: string, opts: string[], onChange: (v: string) => void, name: (o: string) => string = cap) => <div className="st-row" key={label}>
    <span className="st-lab">{label}</span><div className="st-ctl"><select aria-label={label} value={value} disabled={locked} onChange={(e) => onChange(e.target.value)}>{opts.map((o) => <option key={o} value={o}>{name(o)}</option>)}</select></div><span />
  </div>;

  const plain = (label: string, value: number, min: number, max: number, step: number, onChange: (v: number) => void, show = true) => show ? <div className="st-row" key={label}>
    <span className="st-lab">{label}</span><div className="st-ctl"><input type="range" aria-label={label} min={min} max={max} step={step} value={value} disabled={locked} onChange={(e) => onChange(parseFloat(e.target.value))} /><output>{fmt(value, step)}</output></div><span />
  </div> : null;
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
      {mod.perf && <span className={`st-cost ${mod.perf}`} title={PERF[mod.perf]}>{cap(mod.perf)}</span>}</header>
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
      {sel('Timing curve', layer.shape?.t ?? 'linear', txKit.CURVE_IDS, (v) => commit(D.patchLayer(cfg, id, { shape: txKit.normEase({ ...(layer.shape ?? {}), t: v }, false, 'linear') })), curveLabel)}
      {mod.kind !== 'reveal' && sel('Intensity over time', layer.env?.t ?? 'none', ['none', 'bell', 'rise', 'fall'], (v) => commit(D.patchLayer(cfg, id, { env: { ...(layer.env ?? { pk: 0.5, pw: 0.35 }), t: v as TxLayer['env']['t'] } })))}
      {mod.kind !== 'reveal' && layer.env?.t !== undefined && layer.env.t !== 'none' && <>
        {plain('Fade peak at', layer.env.pk, 0.05, 0.95, 0.01, (v) => commit(D.patchLayer(cfg, id, { env: { ...layer.env, pk: v } }), `env-pk-${id}`), layer.env.t === 'bell')}
        {plain('Fade sharpness', layer.env.pw, 0.3, 4, 0.05, (v) => commit(D.patchLayer(cfg, id, { env: { ...layer.env, pw: v } }), `env-pw-${id}`))}
      </>}
      {plain('Hold at both ends', layer.hd ?? 0, 0, 0.45, 0.01, (v) => commit(D.patchLayer(cfg, id, { hd: v }), `hd-${id}`))}
      {mod.kind !== 'reveal' && <>
        {plain('Repeat', layer.rp ?? 1, 1, 8, 1, (v) => commit(D.patchLayer(cfg, id, { rp: v }), `rp-${id}`))}
        {(layer.rp ?? 1) > 1 && <div className="st-row"><span className="st-lab">Ping-pong</span><div className="st-ctl"><input type="checkbox" aria-label="Ping-pong repeat" checked={layer.pp === 1} disabled={locked} onChange={(e) => commit(D.patchLayer(cfg, id, { pp: e.target.checked ? 1 : 0 }))} /></div><span /></div>}
      </>}
      {mod.kind !== 'reveal' && mod.kind !== 'color' && <>{row(FIELD['@o'])}{row(FIELD['@n'])}</>}
      <div className="st-row"><span className="st-lab">Play backwards</span><div className="st-ctl"><input type="checkbox" aria-label="Play backwards" checked={layer.rev} disabled={locked} onChange={(e) => commit(D.patchLayer(cfg, id, { rev: e.target.checked }))} /></div><span /></div>
    </fieldset>
    {layer.mk && <fieldset className="st-group">
      <legend>Mask</legend>
      <div className="st-row"><span className="st-lab">Invert</span><div className="st-ctl"><input type="checkbox" aria-label="Invert mask" checked={layer.mk.inv === 1} disabled={locked} onChange={(e) => commit(D.patchLayer(cfg, id, { mk: { ...layer.mk!, inv: e.target.checked ? 1 : 0 } }))} /></div><span /></div>
      {row(FIELD['@moff'])}{row(FIELD['@mcont'])}
    </fieldset>}
  </div>;
}
