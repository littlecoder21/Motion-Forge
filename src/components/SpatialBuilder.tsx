import { RotateCcw } from 'lucide-react';
import type { EditorApi } from './editor-types';
import { FORMATION_META } from '@/lib/schema';
import type { CardInteractionStyle, Formation } from '@/lib/model';

type Point = { x: number; y: number; z: number };
type TransformKey = 'x' | 'y' | 'z' | 'rx' | 'ry' | 'rz' | 'sx' | 'sy' | 'scale' | 'w' | 'h' | 'opacity';
type InteractionKey = 'hover' | 'focus' | 'press';
const interactionFields: [string, keyof Omit<CardInteractionStyle, 'enabled'>, number, number, string][] = [
  ['X offset', 'x', -500, 500, 'px'], ['Y offset', 'y', -500, 500, 'px'], ['Z offset', 'z', -1200, 1200, 'px'],
  ['Rotate X', 'rx', -180, 180, '°'], ['Rotate Y', 'ry', -180, 180, '°'], ['Rotate Z', 'rz', -180, 180, '°'],
  ['Scale', 'scale', 70, 170, '%'], ['Opacity', 'opacity', 0, 100, '%'], ['Blur', 'blur', 0, 12, 'px'], ['Brightness', 'brightness', 0, 200, '%'],
];

const PATH_PRESETS: { name: string; points: Point[]; closed?: boolean }[] = [
  { name: 'Arc', points: [{ x: -44, y: 8, z: -10 }, { x: -22, y: 22, z: -20 }, { x: 0, y: 26, z: -28 }, { x: 22, y: 22, z: -20 }, { x: 44, y: 8, z: -10 }] },
  { name: 'S-Curve', points: [{ x: -44, y: -10, z: -10 }, { x: -22, y: 18, z: -30 }, { x: 0, y: -12, z: -16 }, { x: 22, y: 18, z: -30 }, { x: 44, y: -10, z: -10 }] },
  { name: 'Wave', points: [{ x: -44, y: -16, z: 0 }, { x: -22, y: 16, z: -12 }, { x: 0, y: -16, z: -24 }, { x: 22, y: 16, z: -12 }, { x: 44, y: -16, z: 0 }] },
  { name: 'Spiral', points: [{ x: 0, y: 0, z: 0 }, { x: 18, y: 20, z: -18 }, { x: -20, y: 24, z: -36 }, { x: -28, y: -12, z: -54 }, { x: 16, y: -24, z: -72 }] },
  { name: 'Helix', points: [{ x: -30, y: -24, z: -20 }, { x: -38, y: -8, z: -40 }, { x: 0, y: 10, z: -60 }, { x: 38, y: 26, z: -40 }, { x: 30, y: 42, z: -20 }] },
  { name: 'Figure 8', points: [{ x: 0, y: 0, z: 0 }, { x: 32, y: 24, z: -8 }, { x: 0, y: 0, z: -16 }, { x: -32, y: -24, z: -8 }, { x: 0, y: 0, z: 0 }], closed: true },
];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function NumberField({ label, value, min, max, step = 1, unit, onChange, inherited = false, onReset }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (value: number) => void; inherited?: boolean; onReset?: () => void;
}) {
  return <label className="spatial-number">
    <span>{label}{inherited ? <small>Inherited</small> : null}</span>
    <span className="spatial-number-input"><input type="number" value={value} min={min} max={max} step={step} aria-label={label}
      onChange={(event) => {
        if (event.target.value === '') return;
        const next = Number(event.target.value);
        if (Number.isFinite(next)) onChange(clamp(next, min, max));
      }} /><i>{unit}</i>{onReset && <button type="button" className="spatial-reset-field" title={`Reset ${label} to inherited`} aria-label={`Reset ${label} to inherited`} onClick={onReset}><RotateCcw size={11} /></button>}</span>
  </label>;
}

function ToggleButton({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return <button type="button" className={`spatial-toggle ${value ? 'on' : ''}`} aria-pressed={value} onClick={() => onChange(!value)}>{label}</button>;
}

export function SpatialBuilder({ api }: { api: EditorApi }) {
  const { project } = api;
  const { spatial } = project;
  const slide = api.slides.activeSlide;
  const overrides = slide?.spatialOverride ?? {};

  const setPathPoint = (index: number, key: keyof Point, value: number) => api.apply((p) => ({
    ...p,
    spatial: { ...p.spatial, customPath: p.spatial.customPath.map((point, i) => i === index ? { ...point, [key]: value } : point) },
  }));
  const setOverride = (key: TransformKey, value: number | undefined) => api.slides.patchSpatialOverride(key, value);
  const setInteraction = (key: InteractionKey, patch: Partial<CardInteractionStyle>) => api.apply((p) => ({
    ...p, spatial: { ...p.spatial, [key]: { ...p.spatial[key], ...patch } },
  }));
  const addPoint = () => {
    if (spatial.customPath.length >= 24) { api.notify('A custom path can contain up to 24 points.'); return; }
    const last = spatial.customPath[spatial.customPath.length - 1] ?? { x: 0, y: 0, z: 0 };
    api.apply((p) => ({ ...p, spatial: { ...p.spatial, customPath: [...p.spatial.customPath, { x: clamp(last.x + 18, -100, 100), y: last.y, z: last.z - 12 }] } }));
  };
  const resetOverrides = () => {
    api.apply((p) => ({ ...p, slides: p.slides.map((card, index) => index === p.active ? { ...card, spatialOverride: undefined } : card) }));
  };

  if (project.layout !== 'spatial') return <section className="spatial-builder">
    <div className="spatial-builder-intro"><span className="spatial-builder-mark">3D</span><div><strong>Spatial workspace</strong><small>Build and preview editable 3D carousels.</small></div></div>
    <p className="ctl-note">Your current 2D layout is unchanged. Switch this project to Spatial 3D when you are ready; your slide content and motion settings will be kept.</p>
    <button type="button" className="spatial-primary" onClick={() => api.apply((p) => ({ ...p, layout: 'spatial', angle: 0 }))}>Switch to Spatial 3D</button>
  </section>;

  return <div className="spatial-builder">
    <div className="spatial-builder-intro"><span className="spatial-builder-mark">3D</span><div><strong>Spatial workspace</strong><small>{project.slides.length} cards · live preview</small></div></div>

    <section className="spatial-builder-section">
      <div className="section-row"><span>FORMATION</span></div>
      <label className="field-label"><span className="ctl-label">Arrangement</span>
        <select value={spatial.formation} aria-label="3D formation" onChange={(event) => api.set('spatial.formation', event.target.value as Formation)}>
          {FORMATION_META.map((formation) => <option key={formation.id} value={formation.id}>{formation.label}</option>)}
        </select>
      </label>
      <div className="spatial-field-grid">
        <NumberField label="Card width" value={spatial.cardW} min={6} max={70} unit="%" onChange={(v) => api.set('spatial.cardW', v, true)} />
        <NumberField label="Card height" value={spatial.cardH} min={10} max={90} unit="%" onChange={(v) => api.set('spatial.cardH', v, true)} />
        {['ring', 'cylinder', 'helix', 'spiral', 'tunnel', 'wave', 'orbit', 'sphere', 'multi', 'arc', 'vortex'].includes(spatial.formation) &&
          <NumberField label="Radius" value={spatial.radius} min={10} max={90} unit="%" onChange={(v) => api.set('spatial.radius', v, true)} />}
        {['ring', 'helix', 'spiral', 'orbit', 'multi', 'arc', 'vortex'].includes(spatial.formation) &&
          <NumberField label="Angular spacing" value={spatial.spacing} min={0} max={120} unit="°" onChange={(v) => api.set('spatial.spacing', v, true)} />}
        {['linear', 'grid', 'stack', 'depth'].includes(spatial.formation) &&
          <NumberField label="Horizontal gap" value={spatial.horizontalGap} min={0} max={30} unit="%" onChange={(v) => api.set('spatial.horizontalGap', v, true)} />}
        {['grid', 'stack'].includes(spatial.formation) &&
          <NumberField label="Vertical gap" value={spatial.verticalGap} min={0} max={30} unit="%" onChange={(v) => api.set('spatial.verticalGap', v, true)} />}
        {['grid', 'stack', 'depth'].includes(spatial.formation) &&
          <NumberField label="Depth gap" value={spatial.depthGap} min={0} max={30} unit="%" onChange={(v) => api.set('spatial.depthGap', v, true)} />}
        {spatial.formation === 'grid' && <>
          <NumberField label="Rows" value={spatial.gridRows} min={1} max={8} onChange={(v) => api.set('spatial.gridRows', Math.round(v), true)} />
          <NumberField label="Columns" value={spatial.gridCols} min={1} max={12} onChange={(v) => api.set('spatial.gridCols', Math.round(v), true)} />
        </>}
        {spatial.formation === 'helix' || spatial.formation === 'spiral' ?
          <NumberField label="Rise per card" value={spatial.rise} min={-40} max={40} unit="%" onChange={(v) => api.set('spatial.rise', v, true)} /> : null}
      </div>
    </section>

    <section className="spatial-builder-section">
      <div className="section-row"><span>CAMERA & ORIENTATION</span></div>
      <label className="field-label"><span className="ctl-label">Card orientation</span>
        <select value={spatial.orientation} onChange={(event) => api.set('spatial.orientation', event.target.value)}>
          <option value="formation">Follow formation</option><option value="camera">Face camera</option><option value="path">Follow path</option>
          <option value="tangent">Follow tangent</option><option value="center">Look at center</option><option value="manual">Manual</option>
        </select>
      </label>
      <div className="spatial-field-grid">
        <NumberField label="Perspective" value={spatial.perspective} min={300} max={3000} step={50} unit="px" onChange={(v) => api.set('spatial.perspective', v, true)} />
        <NumberField label="Camera distance" value={spatial.distance} min={-800} max={800} step={10} unit="px" onChange={(v) => api.set('spatial.distance', v, true)} />
        <NumberField label="Camera pitch" value={spatial.pitch} min={-75} max={75} unit="°" onChange={(v) => api.set('spatial.pitch', v, true)} />
        <NumberField label="Camera yaw" value={spatial.yaw} min={-180} max={180} unit="°" onChange={(v) => api.set('spatial.yaw', v, true)} />
      </div>
      <div className="spatial-toggle-row">
        <ToggleButton label="Snap" value={spatial.snap} onChange={(v) => api.set('spatial.snap', v)} />
        <ToggleButton label="Auto-rotate" value={spatial.autoRotate} onChange={(v) => api.set('spatial.autoRotate', v)} />
      </div>
    </section>

    <section className="spatial-builder-section">
      <div className="section-row"><span>CARD STATES</span></div>
      <div className="spatial-subhead">Active card</div>
      <div className="spatial-field-grid">
        <NumberField label="Overall scale" value={spatial.activeScale} min={70} max={170} unit="%" onChange={(v) => api.set('spatial.activeScale', v, true)} />
        <NumberField label="Lift" value={spatial.activeLift} min={-200} max={300} unit="px" onChange={(v) => api.set('spatial.activeLift', v, true)} />
        <NumberField label="Role scale" value={spatial.active.scale} min={70} max={170} unit="%" onChange={(v) => api.set('spatial.active.scale', v, true)} />
        <NumberField label="Depth offset" value={spatial.active.z} min={-200} max={300} unit="px" onChange={(v) => api.set('spatial.active.z', v, true)} />
        <NumberField label="X offset" value={spatial.active.x} min={-500} max={500} unit="px" onChange={(v) => api.set('spatial.active.x', v, true)} />
        <NumberField label="Y offset" value={spatial.active.y} min={-500} max={500} unit="px" onChange={(v) => api.set('spatial.active.y', v, true)} />
        <NumberField label="Rotate X" value={spatial.active.rx} min={-180} max={180} unit="°" onChange={(v) => api.set('spatial.active.rx', v, true)} />
        <NumberField label="Rotate Y" value={spatial.active.ry} min={-180} max={180} unit="°" onChange={(v) => api.set('spatial.active.ry', v, true)} />
        <NumberField label="Rotate Z" value={spatial.active.rz} min={-180} max={180} unit="°" onChange={(v) => api.set('spatial.active.rz', v, true)} />
        <NumberField label="Opacity" value={spatial.active.opacity} min={0} max={100} unit="%" onChange={(v) => api.set('spatial.active.opacity', v, true)} />
        <NumberField label="Blur" value={spatial.active.blur} min={0} max={12} unit="px" onChange={(v) => api.set('spatial.active.blur', v, true)} />
        <NumberField label="Brightness" value={spatial.active.brightness} min={0} max={200} unit="%" onChange={(v) => api.set('spatial.active.brightness', v, true)} />
      </div>
      <div className="spatial-subhead">Neighbor cards</div>
      <div className="spatial-field-grid">
        <NumberField label="Scale" value={spatial.neighbor.scale} min={70} max={170} unit="%" onChange={(v) => api.set('spatial.neighbor.scale', v, true)} />
        <NumberField label="Depth" value={spatial.neighbor.z} min={-200} max={300} unit="px" onChange={(v) => api.set('spatial.neighbor.z', v, true)} />
        <NumberField label="Opacity" value={spatial.neighbor.opacity} min={0} max={100} unit="%" onChange={(v) => api.set('spatial.neighbor.opacity', v, true)} />
        <NumberField label="Blur" value={spatial.neighbor.blur} min={0} max={12} unit="px" onChange={(v) => api.set('spatial.neighbor.blur', v, true)} />
      </div>
      <div className="spatial-subhead">Distant cards</div>
      <div className="spatial-field-grid">
        <NumberField label="Scale" value={spatial.distant.scale} min={70} max={170} unit="%" onChange={(v) => api.set('spatial.distant.scale', v, true)} />
        <NumberField label="Depth" value={spatial.distant.z} min={-200} max={300} unit="px" onChange={(v) => api.set('spatial.distant.z', v, true)} />
        <NumberField label="Opacity" value={spatial.distant.opacity} min={0} max={100} unit="%" onChange={(v) => api.set('spatial.distant.opacity', v, true)} />
        <NumberField label="Blur" value={spatial.distant.blur} min={0} max={12} unit="px" onChange={(v) => api.set('spatial.distant.blur', v, true)} />
      </div>
      <div className="spatial-subhead">Pointer & keyboard effects</div>
      <NumberField label="Transition" value={spatial.interactionDuration} min={0} max={1500} unit="ms" onChange={(v) => api.set('spatial.interactionDuration', v, true)} />
      <p className="spatial-card-hint">Effects compose over the card's formation and active state. Press is transient; focus stays until focus moves.</p>
      {([
        ['hover', 'Mouse hover'],
        ['focus', 'Card focus'],
        ['press', 'Pointer / touch press'],
      ] as [InteractionKey, string][]).map(([key, label]) => {
        const state = spatial[key];
        return <details className="spatial-interaction-details" key={key}>
          <summary>{label}<span>{state.enabled ? 'Enabled' : 'Off'}</span></summary>
          <div className="spatial-toggle-row"><ToggleButton label={`Enable ${label.toLowerCase()}`} value={state.enabled} onChange={(enabled) => setInteraction(key, { enabled })} /></div>
          {state.enabled && <div className="spatial-field-grid">
            {interactionFields.map(([fieldLabel, field, min, max, unit]) =>
              <NumberField key={field} label={fieldLabel} value={state[field]} min={min} max={max} unit={unit}
                onChange={(value) => setInteraction(key, { [field]: value })} />)}
          </div>}
        </details>;
      })}
    </section>

    {spatial.formation === 'custom' && <section className="spatial-builder-section">
      <div className="section-row"><span>CUSTOM PATH</span><span className="mono">{spatial.customPath.length}/24</span></div>
      <div className="spatial-path-presets">{PATH_PRESETS.map((preset) => <button type="button" key={preset.name} onClick={() => api.apply((p) => ({ ...p, spatial: { ...p.spatial, customPath: preset.points, pathClosed: !!preset.closed } }))}>{preset.name}</button>)}</div>
      <div className="spatial-toggle-row">
        <ToggleButton label="Smooth curve" value={spatial.pathSmooth} onChange={(v) => api.set('spatial.pathSmooth', v)} />
        <ToggleButton label="Closed" value={spatial.pathClosed} onChange={(v) => api.set('spatial.pathClosed', v)} />
        <ToggleButton label="Reverse" value={spatial.pathReverse} onChange={(v) => api.set('spatial.pathReverse', v)} />
      </div>
      <div className="spatial-path-list">{spatial.customPath.map((point, index) => <div className="spatial-path-point" key={`${index}`}>
        <strong>P{index + 1}</strong>
        {(['x', 'y', 'z'] as const).map((axis) => <label key={axis}><span>{axis.toUpperCase()}</span><input type="number" value={point[axis]} min={axis === 'z' ? -200 : -100} max={axis === 'z' ? 200 : 100} aria-label={`Path point ${index + 1} ${axis.toUpperCase()}`}
          onChange={(event) => { if (event.target.value === '') return; const value = Number(event.target.value); if (Number.isFinite(value)) setPathPoint(index, axis, clamp(value, axis === 'z' ? -200 : -100, axis === 'z' ? 200 : 100)); }} /></label>)}
        <button type="button" aria-label={`Remove path point ${index + 1}`} title="Remove point" disabled={spatial.customPath.length <= 2} onClick={() => api.apply((p) => ({ ...p, spatial: { ...p.spatial, customPath: p.spatial.customPath.filter((_, i) => i !== index) } }))}>×</button>
      </div>)}</div>
      <div className="spatial-action-row">
        <button type="button" disabled={spatial.customPath.length >= 24} onClick={addPoint}>Add point</button>
        <button type="button" onClick={() => api.apply((p) => ({ ...p, spatial: { ...p.spatial, customPath: [...p.spatial.customPath].reverse() } }))}>Reverse points</button>
      </div>
      <small className="ctl-hint">Cards are spaced by distance along the curve. Use the viewport preview to inspect the result.</small>
    </section>}

    <section className="spatial-builder-section">
      <div className="section-row"><span>SELECTED CARD · {String(project.active + 1).padStart(2, '0')}</span>
        {slide?.spatialOverride && <button type="button" className="quiet-icon" title="Reset all card overrides" aria-label="Reset all card overrides" onClick={resetOverrides}><RotateCcw size={13} /></button>}
      </div>
      <p className="spatial-card-hint">Select a card in the live preview, then edit its transform. Position values are offsets from the formation; unset values inherit it.</p>
      <div className="spatial-transform-grid">
        {([
          ['Position X', 'x', 0, -500, 500, 'px'], ['Position Y', 'y', 0, -500, 500, 'px'], ['Position Z', 'z', 0, -1200, 1200, 'px'],
          ['Rotation X', 'rx', 0, -180, 180, '°'], ['Rotation Y', 'ry', 0, -180, 180, '°'], ['Rotation Z', 'rz', 0, -180, 180, '°'],
          ['Scale X', 'sx', 1, 0.1, 3, '×'], ['Scale Y', 'sy', 1, 0.1, 3, '×'], ['Uniform scale', 'scale', 1, 0.1, 3, '×'],
          ['Card width', 'w', spatial.cardW, 6, 70, '%'], ['Card height', 'h', spatial.cardH, 10, 90, '%'], ['Opacity', 'opacity', 100, 0, 100, '%'],
        ] as [string, TransformKey, number, number, number, string][]).map(([label, key, inheritedValue, min, max, unit]) =>
          <NumberField key={key} label={label} value={overrides[key] ?? inheritedValue} min={min} max={max} step={key === 'scale' || key === 'sx' || key === 'sy' ? 0.1 : 1} unit={unit} inherited={overrides[key] === undefined}
            onChange={(value) => setOverride(key, value)} onReset={overrides[key] === undefined ? undefined : () => setOverride(key, undefined)} />)}
      </div>
      <div className="spatial-action-row">
        <button type="button" onClick={resetOverrides} disabled={!slide?.spatialOverride}>Reset all overrides</button>
      </div>
    </section>
  </div>;
}
