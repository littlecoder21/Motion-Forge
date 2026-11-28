import { useState } from 'react';
import { MOTION_PRESETS, MOTION_PRESET_CATEGORIES, applyMotionPreset } from '@/lib/motion-presets';
import { isPaged } from '@/lib/model';
import type { EditorApi } from './editor-types';
import '../motion-engine.css';

/** Motion Engine presets: plain data patches over one composable profile. Applying one replaces the motion profile only — layout, slides and look stay. */
export function MotionPresets({ api, touch }: { api: EditorApi; touch?: boolean }) {
  const { project } = api;
  const [cat, setCat] = useState<string>('All');
  const list = cat === 'All' ? MOTION_PRESETS : MOTION_PRESETS.filter((p) => p.cat === cat);
  const current = project.mo?.label;
  return <div className={`mo-presets${touch ? ' touch' : ''}`}>
    <div className="mo-cats" role="tablist" aria-label="Motion preset categories">
      {['All', ...MOTION_PRESET_CATEGORIES].map((c) => <button type="button" role="tab" aria-selected={cat === c} key={c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>{c}</button>)}
    </div>
    <div className="mo-grid">
      {list.map((p) => <button type="button" key={p.id} className={`mo-card${current === p.name ? ' on' : ''}`} aria-pressed={current === p.name}
        onClick={() => { api.apply((pr) => applyMotionPreset(pr, p)); api.notify(`${p.name} applied`); }}>
        <strong>{p.name}</strong><span>{p.note}</span><em>{p.cat}</em>
      </button>)}
    </div>
    {!isPaged(project.layout) && <p className="mo-hint">Tip: slide transitions apply to Standard, Hero and Vertical. In other layouts a preset shapes card roles, physics, stagger, secondary motion and the camera on top of the layout.</p>}
  </div>;
}
