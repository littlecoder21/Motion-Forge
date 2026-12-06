import { ArrowDown, ArrowUp, Copy, Save } from 'lucide-react';
import type { TxConfig, TxGroup } from '@/lib/transitions';
import { duplicateGroup, extractComposition, moveGroup, patchGroup, type Composition } from '@/lib/studio/compose-api';

type Props = { cfg: TxConfig; group: TxGroup; members: number; commit(next: TxConfig, key?: string, label?: string): void; onSave(c: Composition): void; onNew(id: string): void; notify(msg: string): void };

/** A group's own controls: intensity, the part of the transition it plays in, how its intensity fades, and duplicate / reorder / save as a composition. */
export function StudioGroupPanel({ cfg, group, members, commit, onSave, onNew, notify }: Props) {
  const id = group.id, str = group.str ?? 1, w0 = group.w0 ?? 0, w1 = group.w1 ?? 1, env = group.env ?? 'none';
  const set = (patch: Parameters<typeof patchGroup>[2], key: string) => commit(patchGroup(cfg, id, patch), `g-${key}-${id}`, 'Group: settings');
  return <div className="st-gpanel" role="group" aria-label={`${group.name} settings`}>
    <label>Intensity<input type="range" min={0} max={2} step={0.01} value={str} aria-label="Group intensity" onChange={(e) => set({ str: parseFloat(e.target.value) }, 'str')} /><output>{str.toFixed(2)}</output></label>
    <label>Starts at<input type="range" min={0} max={0.98} step={0.01} value={w0} aria-label="Group start" onChange={(e) => set({ w0: parseFloat(e.target.value), w1: Math.max(w1, parseFloat(e.target.value) + 0.02) }, 'w0')} /><output>{Math.round(w0 * 100)}%</output></label>
    <label>Ends at<input type="range" min={0.02} max={1} step={0.01} value={w1} aria-label="Group end" onChange={(e) => set({ w1: parseFloat(e.target.value), w0: Math.min(w0, parseFloat(e.target.value) - 0.02) }, 'w1')} /><output>{Math.round(w1 * 100)}%</output></label>
    <label>Fade<select aria-label="Group fade" value={env} onChange={(e) => set({ env: e.target.value as 'none' | 'bell' | 'rise' | 'fall' }, 'env')}><option value="none">None</option><option value="bell">In and out</option><option value="rise">In</option><option value="fall">Out</option></select><span /></label>
    <p className="st-note">Intensity and fade scale every layer in the group; the range squeezes their start and end times into that part of the transition.</p>
    <div className="st-row-actions">
      <button type="button" className="st-small" disabled={!members} onClick={() => { const r = duplicateGroup(cfg, id); if (!r.id) { notify('There is no room for another copy of this group.'); return; } commit(r.cfg, undefined, 'Group: duplicate'); onNew(r.id); }}><Copy size={13} aria-hidden /><span>Duplicate</span></button>
      <button type="button" className="st-small" disabled={!members} onClick={() => commit(moveGroup(cfg, id, -1), undefined, 'Group: move up')} aria-label={`Move ${group.name} up`}><ArrowUp size={13} aria-hidden /></button>
      <button type="button" className="st-small" disabled={!members} onClick={() => commit(moveGroup(cfg, id, 1), undefined, 'Group: move down')} aria-label={`Move ${group.name} down`}><ArrowDown size={13} aria-hidden /></button>
      <button type="button" className="st-small" disabled={!members} onClick={() => { const c = extractComposition(cfg, id); if (c) { onSave(c); notify(`Saved “${c.name}” as a composition. Add it from the Add panel.`); } }}><Save size={13} aria-hidden /><span>Save as composition</span></button>
    </div>
  </div>;
}
