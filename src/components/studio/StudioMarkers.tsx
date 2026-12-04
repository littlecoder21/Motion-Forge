import { Plus, Trash2 } from 'lucide-react';
import type { TxConfig } from '@/lib/transitions';
import * as D from '@/lib/studio/doc';

type Props = { cfg: TxConfig; p: number; commit(next: TxConfig, key?: string, label?: string): void; onScrub(p: number): void };

/** Named points on the timeline. The playhead and dragged keyframes snap to them (hold Alt to bypass), so animation can line up with a beat. */
export function StudioMarkers({ cfg, p, commit, onScrub }: Props) {
  const ms = cfg.studio?.markers ?? [];
  return <section className="st-markers" aria-label="Markers">
    <div className="st-tl-head"><b>Markers</b><span className="st-hint">Named points that the playhead and keys snap to.</span>
      <button type="button" className="st-small" disabled={ms.length >= 24} onClick={() => commit(D.addMarker(cfg, p, `Marker ${ms.length + 1}`), undefined, 'Marker: add')}><Plus size={13} aria-hidden />Add at playhead</button></div>
    {ms.length === 0 ? <p className="st-empty">No markers yet.</p> : <ul className="st-marker-list">
      {ms.map((m, i) => <li key={i}>
        <input className="st-mname" value={m.name} maxLength={30} aria-label={`Name of marker ${i + 1}`} onChange={(e) => commit(D.renameMarker(cfg, i, e.target.value), `mn-${i}`, 'Marker: rename')} />
        <label>Time<input type="number" min={0} max={100} step={1} value={Math.round(m.t * 100)} aria-label={`Time of ${m.name}`} onChange={(e) => commit(D.moveMarker(cfg, i, (parseFloat(e.target.value) || 0) / 100).cfg, `mt-${i}`, 'Marker: move')} /><span>%</span></label>
        <button type="button" className="st-small" onClick={() => onScrub(m.t)}>Go to</button>
        <button type="button" className="st-icon sm" aria-label={`Delete ${m.name}`} onClick={() => commit(D.removeMarker(cfg, i), undefined, 'Marker: delete')}><Trash2 size={14} /></button>
      </li>)}
    </ul>}
  </section>;
}
