import { useMemo, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { MODULES, txKit, type TxConfig, type TxEase, type TxLayer } from '@/lib/transitions';
import * as D from '@/lib/studio/doc';

export type KeySel = { l: string; k: string; i: number } | null;
type Props = {
  cfg: TxConfig; getCfg(): TxConfig; p: number; layer: TxLayer | undefined; keySel: KeySel; setKeySel(k: KeySel): void;
  onScrub(p: number): void; commit(next: TxConfig, key?: string): void; onSelectLayer(id: string): void;
};
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const FIELD_LABEL: Record<string, string> = { '@str': 'Strength', '@w0': 'Starts at', '@w1': 'Ends at', '@o': 'Outgoing picture', '@n': 'Incoming picture', '@moff': 'Mask offset', '@mcont': 'Mask contrast' };
const label = (cfg: TxConfig, l: string, k: string) => {
  const layer = cfg.layers.find((x) => x.id === l);
  const p = layer ? MODULES[layer.m]?.p.find((x) => x.k === k) : undefined;
  return `${layer?.name ?? l} · ${FIELD_LABEL[k] ?? p?.label ?? k}`;
};

/**
 * Keyframes on the transition's progress. Click the ruler or an empty lane to move the playhead, drag a diamond to retime it, arrow keys nudge it.
 * Time here is progress after the transition's overall curve, which is what the carousel runtime evaluates.
 */
export function StudioTimeline({ cfg, getCfg, p, layer, keySel, setKeySel, onScrub, commit, onSelectLayer }: Props) {
  const tracks = cfg.studio?.tracks ?? [];
  const sel = keySel ? D.trackOf(cfg, keySel.l, keySel.k) : undefined, selKey = sel && keySel ? sel.keys[keySel.i] : undefined;
  const targets = useMemo(() => (layer ? txKit.anim.targets(layer) : []), [layer]);
  const scrubFrom = (e: ReactPointerEvent<HTMLElement>) => {
    const lane = e.currentTarget, rect = lane.getBoundingClientRect(); lane.setPointerCapture(e.pointerId);
    const at = (x: number, alt: boolean) => { const t = clamp((x - rect.left) / rect.width, 0, 1); onScrub(alt ? t : D.snapTime(getCfg(), t)); }; // snaps to markers; Alt bypasses
    at(e.clientX, e.altKey);
    const move = (ev: PointerEvent) => at(ev.clientX, ev.altKey), up = () => { lane.removeEventListener('pointermove', move); lane.removeEventListener('pointerup', up); lane.removeEventListener('pointercancel', up); };
    lane.addEventListener('pointermove', move); lane.addEventListener('pointerup', up); lane.addEventListener('pointercancel', up);
  };
  const dragKey = (e: ReactPointerEvent<HTMLButtonElement>, l: string, k: string, i: number) => {
    e.stopPropagation(); setKeySel({ l, k, i });
    const el = e.currentTarget, rect = (el.parentElement as HTMLElement).getBoundingClientRect(); el.setPointerCapture(e.pointerId);
    let idx = i;
    const move = (ev: PointerEvent) => {
      const t0 = clamp((ev.clientX - rect.left) / rect.width, 0, 1), r = D.patchKey(getCfg(), l, k, idx, { t: ev.altKey ? t0 : D.snapTime(getCfg(), t0) }); idx = r.index;
      commit(r.cfg, `kt-${l}-${k}`); setKeySel({ l, k, i: idx });
    };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const keyDown = (e: ReactKeyboardEvent<HTMLButtonElement>, l: string, k: string, i: number, t: number) => {
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); commit(D.removeKey(getCfg(), l, k, i)); setKeySel(null); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault(); const r = D.patchKey(getCfg(), l, k, i, { t: clamp(t + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 0.05 : 0.01), 0, 1) });
      commit(r.cfg, `kn-${l}-${k}`); setKeySel({ l, k, i: r.index });
    }
  };
  const addTrack = (k: string) => {
    if (!layer || !k) return;
    const v = D.currentValue(cfg, layer.id, k, p); if (v === undefined) return;
    const a = D.setKey(cfg, layer.id, k, 0, v as never).cfg, b = D.setKey(a, layer.id, k, 1, v as never);
    commit(b.cfg); setKeySel({ l: layer.id, k, i: 0 });
  };
  const sampleLine = useMemo(() => {
    if (!sel || !keySel) return '';
    const layerOf = cfg.layers.find((x) => x.id === keySel.l), T = txKit.anim.target(layerOf, keySel.k); if (!T || (T.t !== 'f' && T.t !== 'b')) return '';
    const span = T.max - T.min || 1; const pts: string[] = [];
    for (let i = 0; i <= 64; i++) { const v = txKit.anim.valueAt(cfg, cfg.studio, keySel.l, keySel.k, i / 64); if (typeof v === 'number') pts.push(`${(i / 64 * 100).toFixed(1)},${(38 - clamp((v - T.min) / span, 0, 1) * 36).toFixed(1)}`); }
    return pts.join(' ');
  }, [cfg, sel, keySel]);

  return <section className="st-timeline" aria-label="Keyframes">
    <div className="st-tl-head">
      <b>Keyframes</b>
      <span className="st-hint">Progress after the overall curve{cfg.studio?.markers.length ? ' · snaps to markers (hold Alt to bypass)' : ''}</span>
      {layer && targets.length > 0 && <label className="st-add"><Plus size={13} aria-hidden /><select value="" aria-label="Animate a value of the selected layer" onChange={(e) => { addTrack(e.target.value); e.target.value = ''; }}>
        <option value="">Animate…</option>{targets.filter(([k]) => !D.trackOf(cfg, layer.id, k)).map(([k, name]) => <option key={k} value={k}>{FIELD_LABEL[k] ?? name}</option>)}</select></label>}
    </div>
    <div className="st-tl-grid">
      <div className="st-tl-corner" />
      <div className="st-ruler" onPointerDown={scrubFrom} aria-hidden>{[0, 25, 50, 75, 100].map((t) => <span key={t} style={{ left: `${t}%` }}>{t}%</span>)}{(cfg.studio?.markers ?? []).map((m, i) => <i key={i} title={m.name} style={{ left: `${m.t * 100}%` }} />)}</div>
      {tracks.length === 0 && <p className="st-empty st-tl-empty">Nothing is animated yet. Use the ◇ beside any value, or Animate… above, to add keyframes.</p>}
      {tracks.map((tr) => <div className="st-tl-row" key={tr.l + tr.k} data-sel={keySel?.l === tr.l && keySel.k === tr.k}>
        <button type="button" className="st-tl-label" onClick={() => { onSelectLayer(tr.l); setKeySel({ l: tr.l, k: tr.k, i: 0 }); }} title={label(cfg, tr.l, tr.k)}>{label(cfg, tr.l, tr.k)}</button>
        <div className="st-lane" onPointerDown={scrubFrom}>
          {tr.keys.map((k, i) => <button type="button" key={i} className={`st-key ${keySel?.l === tr.l && keySel.k === tr.k && keySel.i === i ? 'on' : ''} ${k.h ? 'hold' : ''}`} style={{ left: `${k.t * 100}%` }}
            aria-label={`${label(cfg, tr.l, tr.k)} key ${i + 1} at ${Math.round(k.t * 100)}%. Arrow keys move it, Delete removes it.`}
            onPointerDown={(e) => dragKey(e, tr.l, tr.k, i)} onKeyDown={(e) => keyDown(e, tr.l, tr.k, i, k.t)} onFocus={() => setKeySel({ l: tr.l, k: tr.k, i })} />)}
        </div>
      </div>)}
      {tracks.length > 0 && <div className="st-playhead-wrap" aria-hidden><i style={{ left: `${p * 100}%` }} /></div>}
    </div>
    {sel && keySel && selKey && <div className="st-keyedit">
      <div className="st-ke-title"><b>{label(cfg, keySel.l, keySel.k)}</b>
        <button type="button" className="st-small" onClick={() => onScrub(selKey.t)}>Go to key</button>
        <button type="button" className="st-small danger" onClick={() => { commit(D.removeKey(getCfg(), keySel.l, keySel.k, keySel.i)); setKeySel(null); }} aria-label="Remove this keyframe"><Trash2 size={13} /></button>
        <button type="button" className="st-small danger" onClick={() => { commit(D.clearTrack(getCfg(), keySel.l, keySel.k)); setKeySel(null); }}>Remove track</button>
      </div>
      <div className="st-ke-grid">
        <label>Time<input type="number" min={0} max={100} step={1} value={Math.round(selKey.t * 100)} onChange={(e) => { const r = D.patchKey(getCfg(), keySel.l, keySel.k, keySel.i, { t: clamp(parseFloat(e.target.value) / 100, 0, 1) }); commit(r.cfg, 'kt-num'); setKeySel({ ...keySel, i: r.index }); }} /><span>%</span></label>
        <label>Easing to next key<select value={selKey.e?.t ?? 'linear'} disabled={!!selKey.h} onChange={(e) => commit(D.patchKey(getCfg(), keySel.l, keySel.k, keySel.i, { e: e.target.value === 'linear' ? null : (txKit.normEase({ t: e.target.value }, false, 'linear') as TxEase) }).cfg)}>{txKit.CURVE_IDS.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
        <label className="st-check"><input type="checkbox" checked={!!selKey.h} onChange={(e) => commit(D.patchKey(getCfg(), keySel.l, keySel.k, keySel.i, { h: e.target.checked ? 1 : undefined }).cfg)} />Hold (step to next)</label>
        <label>Repeat<select value={sel.loop} onChange={(e) => commit(D.patchTrack(getCfg(), keySel.l, keySel.k, { loop: e.target.value as 'none' | 'loop' | 'pingpong' }))}><option value="none">Once</option><option value="loop">Loop</option><option value="pingpong">Ping-pong</option></select></label>
        <label>Delay<input type="number" min={0} max={100} step={5} value={Math.round(sel.dl * 100)} onChange={(e) => commit(D.patchTrack(getCfg(), keySel.l, keySel.k, { dl: clamp(parseFloat(e.target.value) / 100 || 0, 0, 1) }), 'dl')} /><span>%</span></label>
        <label>Speed<input type="number" min={0.1} max={8} step={0.1} value={sel.sp} onChange={(e) => commit(D.patchTrack(getCfg(), keySel.l, keySel.k, { sp: clamp(parseFloat(e.target.value) || 1, 0.1, 8) }), 'sp')} /><span>×</span></label>
        <label className="st-check"><input type="checkbox" checked={sel.rev === 1} onChange={(e) => commit(D.patchTrack(getCfg(), keySel.l, keySel.k, { rev: e.target.checked ? 1 : 0 }))} />Play backwards</label>
      </div>
      {sampleLine && <svg className="st-curve" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="Shape of the animated value over the transition"><polyline points={sampleLine} fill="none" /><line x1={p * 100} x2={p * 100} y1="0" y2="40" /></svg>}
    </div>}
  </section>;
}
