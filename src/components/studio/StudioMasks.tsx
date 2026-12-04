import { ChevronDown, ChevronUp, Eye, EyeOff } from 'lucide-react';
import { MODULES, type TxConfig } from '@/lib/transitions';
import * as D from '@/lib/studio/doc';

type Props = {
  cfg: TxConfig; selId: string; onSelect(id: string): void; commit(next: TxConfig, key?: string, label?: string): void;
  maskView: boolean; onMaskView(v: boolean): void; notify(msg: string): void;
};
const COMBINE: [string, string][] = [['mix', 'Blend (replace)'], ['max', 'Union'], ['min', 'Intersect'], ['sub', 'Subtract'], ['add', 'Add'], ['mul', 'Multiply'], ['screen', 'Soft union']];
const SHAPES: [number, string][] = [[0, 'Circle'], [1, 'Box'], [2, 'Rounded box'], [3, 'Triangle'], [4, 'Star'], [5, 'Ring'], [6, 'Capsule']];
const OTHERS: [string, string][] = [['r_gradient', 'Gradient'], ['r_noise', 'Noise'], ['r_polygon', 'Polygon'], ['r_linear', 'Wipe']];

/**
 * The mask stack as a builder: every reveal layer in order, how it combines with the ones above it (union, intersect, subtract ...),
 * and its invert, offset and contrast. "Show mask" previews the combined result as black (outgoing) to white (incoming).
 */
export function StudioMasks({ cfg, selId, onSelect, commit, maskView, onMaskView, notify }: Props) {
  const masks = cfg.layers.filter((l) => MODULES[l.m]?.kind === 'reveal');
  const add = (moduleId: string, label: string, shape?: number) => {
    const before = new Set(cfg.layers.map((l) => l.id)); let next = D.addLayer(cfg, moduleId);
    const made = next.layers.find((l) => !before.has(l.id));
    if (!made) { notify('A transition can have up to 8 layers.'); return; }
    if (shape !== undefined) next = D.setValue(next, made.id, 'shp', shape);
    next = D.patchLayer(next, made.id, { name: `${label} mask`, bl: masks.length ? 'max' : 'mix' });
    commit(next, undefined, `Mask: add ${label.toLowerCase()}`); onSelect(made.id);
  };
  const move = (id: string, dir: -1 | 1) => {
    const i = masks.findIndex((m) => m.id === id), other = masks[i + dir]; if (!other) return;
    commit(D.moveLayer(cfg, id, cfg.layers.findIndex((l) => l.id === other.id)), undefined, 'Mask: reorder');
  };
  return <section className="st-masks" aria-label="Mask builder">
    <div className="st-tl-head">
      <b>Masks</b><span className="st-hint">Masks decide where the incoming picture shows. They combine top to bottom.</span>
      <label className="st-check st-maskview"><input type="checkbox" checked={maskView} onChange={(e) => onMaskView(e.target.checked)} />Show mask in preview</label>
    </div>
    {maskView && <p className="st-hint">Black is the outgoing picture, white the incoming one. Luma matte reads flat black and white slides here, so it looks different from the real pictures.</p>}
    {masks.length === 0 && <p className="st-empty">No masks yet: without one, the pictures simply cross-fade. Add a shape below.</p>}
    <ol className="st-mask-list">
      {masks.map((l, i) => { const locked = D.isLocked(cfg, l.id); return <li key={l.id} className={`${l.id === selId ? 'on' : ''} ${l.on ? '' : 'off'}`}>
        <div className="st-mask-top">
          <button type="button" className="st-lname" onClick={() => onSelect(l.id)} aria-current={l.id === selId}><b>{l.name}</b><small>{MODULES[l.m]?.name}</small></button>
          <button type="button" className="st-icon sm" onClick={() => commit(D.patchLayer(cfg, l.id, { on: !l.on }), undefined, `Mask: ${l.on ? 'hide' : 'show'}`)} aria-label={l.on ? `Hide ${l.name}` : `Show ${l.name}`}>{l.on ? <Eye size={14} /> : <EyeOff size={14} />}</button>
          <button type="button" className="st-icon sm" disabled={i === 0} onClick={() => move(l.id, -1)} aria-label={`Move ${l.name} up`}><ChevronUp size={14} /></button>
          <button type="button" className="st-icon sm" disabled={i === masks.length - 1} onClick={() => move(l.id, 1)} aria-label={`Move ${l.name} down`}><ChevronDown size={14} /></button>
        </div>
        <div className="st-mask-ops">
          <label>Combine<select aria-label={`How ${l.name} combines with the masks above`} value={i === 0 ? 'mix' : l.bl} disabled={i === 0 || locked} title={i === 0 ? 'The first mask is the base' : undefined}
            onChange={(e) => commit(D.patchLayer(cfg, l.id, { bl: e.target.value }), undefined, `Mask: combine as ${COMBINE.find((c) => c[0] === e.target.value)?.[1].toLowerCase()}`)}>{COMBINE.map(([v, n]) => <option key={v} value={v}>{i === 0 && v === 'mix' ? 'Base' : n}</option>)}</select></label>
          <label className="st-check"><input type="checkbox" checked={l.mk?.inv === 1} disabled={locked} onChange={(e) => commit(D.patchLayer(cfg, l.id, { mk: { ...l.mk!, inv: e.target.checked ? 1 : 0 } }), undefined, 'Mask: invert')} />Invert</label>
          <label>Offset<input type="range" min={-1} max={1} step={0.01} value={l.mk?.off ?? 0} disabled={locked} aria-label={`${l.name} offset`} onChange={(e) => commit(D.setValue(cfg, l.id, '@moff', parseFloat(e.target.value)), `m-off-${l.id}`, 'Mask: offset')} /></label>
          <label>Contrast<input type="range" min={0.2} max={6} step={0.05} value={l.mk?.cont ?? 1} disabled={locked} aria-label={`${l.name} contrast`} onChange={(e) => commit(D.setValue(cfg, l.id, '@mcont', parseFloat(e.target.value)), `m-cont-${l.id}`, 'Mask: contrast')} /></label>
        </div>
      </li>; })}
    </ol>
    <div className="st-mask-add" role="group" aria-label="Add a mask">
      <span className="st-hint">Add</span>
      {SHAPES.map(([n, name]) => <button type="button" className="st-small" key={name} onClick={() => add('r_sdf', name, n)}>{name}</button>)}
      {OTHERS.map(([id, name]) => <button type="button" className="st-small" key={id} onClick={() => add(id, name)}>{name}</button>)}
    </div>
  </section>;
}
