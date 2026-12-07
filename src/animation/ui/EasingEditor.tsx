import { useMemo } from 'react';
import type { EasingSpec } from '../project/types';
import { EASING_PRESETS } from '../project/channels';
import { easingFn, getRuntime } from './runtime-host';
import { Num, Row, Select } from './controls';

type Kind = 'preset' | 'bezier' | 'steps' | 'spring' | 'bounce' | 'elastic' | 'inertia';
const kindOf = (e: EasingSpec): Kind => {
  if (typeof e === 'string') { if (/^cubic-bezier/.test(e)) return 'bezier'; if (/^steps/.test(e)) return 'steps'; return 'preset'; }
  return e.type === 'custom' ? 'preset' : (e.type as Kind);
};
const bezierPoints = (e: EasingSpec): [number, number, number, number] => {
  if (typeof e === 'object' && e.type === 'bezier') return e.points;
  if (typeof e === 'string') { const m = /^cubic-bezier\(([^)]+)\)$/.exec(e); if (m) { const p = m[1].split(',').map(Number); if (p.length === 4) return p as [number, number, number, number]; } }
  return [0.25, 0.1, 0.25, 1];
};

export function Curve({ easing, size = 96 }: { easing: EasingSpec; size?: number }) {
  const d = useMemo(() => {
    const f = easingFn(easing), pts: string[] = [], pad = 12, w = size - pad * 2;
    let lo = 0, hi = 1;
    const ys: number[] = []; for (let i = 0; i <= 80; i++) { const y = f(i / 80); ys.push(y); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    ys.forEach((y, i) => pts.push(`${i ? 'L' : 'M'}${(pad + (i / 80) * w).toFixed(1)} ${(pad + (1 - (y - lo) / (hi - lo)) * w).toFixed(1)}`));
    return { path: pts.join(' '), y0: pad + (1 - (0 - lo) / (hi - lo)) * w, y1: pad + (1 - (1 - lo) / (hi - lo)) * w, pad, w };
  }, [easing, size]);
  return (
    <svg className="ams-curve" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Easing curve">
      <line x1={d.pad} x2={d.pad + d.w} y1={d.y0} y2={d.y0} /><line x1={d.pad} x2={d.pad + d.w} y1={d.y1} y2={d.y1} />
      <path d={d.path} />
    </svg>
  );
}

/** Edits any easing the runtime understands: presets, cubic-bezier, steps, spring, bounce, elastic, inertia. */
export function EasingEditor({ value, onChange, onMatchDuration }: { value: EasingSpec; onChange: (e: EasingSpec) => void; onMatchDuration?: (ms: number) => void }) {
  const kind = kindOf(value);
  const set = (k: Kind) => {
    if (k === 'preset') onChange('easeOut'); else if (k === 'bezier') onChange({ type: 'bezier', points: bezierPoints(value) });
    else if (k === 'steps') onChange({ type: 'steps', count: 5, jump: 'end' }); else if (k === 'spring') onChange({ type: 'spring', stiffness: 170, damping: 26, mass: 1, velocity: 0 });
    else if (k === 'bounce') onChange({ type: 'bounce', bounciness: 0.5, count: 3 }); else if (k === 'elastic') onChange({ type: 'elastic', amplitude: 1, period: 0.3 }); else onChange({ type: 'inertia', friction: 5 });
  };
  const obj = typeof value === 'object' ? value : null;
  const springMs = obj?.type === 'spring' ? (getRuntime().easing(obj) as unknown as { durationMs?: number }).durationMs : undefined;
  return (
    <div className="ams-easing">
      <div className="ams-easing-top">
        <div className="ams-easing-fields">
          <Row label="Type"><Select value={kind} onChange={set} ariaLabel="Easing type" options={[{ value: 'preset', label: 'Preset' }, { value: 'bezier', label: 'Cubic bezier' }, { value: 'steps', label: 'Steps' }, { value: 'spring', label: 'Spring' }, { value: 'bounce', label: 'Bounce' }, { value: 'elastic', label: 'Elastic' }, { value: 'inertia', label: 'Inertia' }]} /></Row>
          {kind === 'preset' && <Row label="Curve"><Select value={typeof value === 'string' && (EASING_PRESETS as readonly string[]).includes(value) ? value : 'linear'} onChange={onChange} ariaLabel="Easing preset" options={EASING_PRESETS} /></Row>}
          {kind === 'bezier' && (() => { const p = bezierPoints(value); const upd = (i: number, v: number) => { const n = [...p] as [number, number, number, number]; n[i] = v; onChange({ type: 'bezier', points: n }); };
            return <div className="ams-grid4">{[0, 1, 2, 3].map((i) => <Num key={i} value={p[i]} step={0.05} min={i % 2 === 0 ? 0 : undefined} max={i % 2 === 0 ? 1 : undefined} onChange={(v) => upd(i, v)} ariaLabel={['x1', 'y1', 'x2', 'y2'][i]} />)}</div>; })()}
          {obj?.type === 'steps' && <><Row label="Steps"><Num value={obj.count} min={1} max={100} onChange={(count) => onChange({ ...obj, count: Math.round(count) })} /></Row><Row label="Jump"><Select value={obj.jump ?? 'end'} onChange={(jump) => onChange({ ...obj, jump })} options={['end', 'start', 'both', 'none'] as const} /></Row></>}
          {obj?.type === 'spring' && <>
            <Row label="Stiffness"><Num value={obj.stiffness} min={1} max={2000} onChange={(stiffness) => onChange({ ...obj, stiffness })} /></Row>
            <Row label="Damping"><Num value={obj.damping} min={0} max={200} onChange={(damping) => onChange({ ...obj, damping })} /></Row>
            <Row label="Mass"><Num value={obj.mass} min={0.1} max={50} step={0.1} onChange={(mass) => onChange({ ...obj, mass })} /></Row>
            <Row label="Velocity"><Num value={obj.velocity ?? 0} min={-50} max={50} onChange={(velocity) => onChange({ ...obj, velocity })} /></Row>
            {springMs !== undefined && <div className="ams-hint">Settles in about {springMs} ms{onMatchDuration && <> · <button type="button" className="ams-link" onClick={() => onMatchDuration(springMs)}>use as duration</button></>}</div>}
          </>}
          {obj?.type === 'bounce' && <><Row label="Bounciness"><Num value={obj.bounciness} min={0.05} max={0.95} step={0.05} onChange={(bounciness) => onChange({ ...obj, bounciness })} /></Row><Row label="Bounces"><Num value={obj.count} min={1} max={8} onChange={(count) => onChange({ ...obj, count: Math.round(count) })} /></Row></>}
          {obj?.type === 'elastic' && <><Row label="Amplitude"><Num value={obj.amplitude} min={1} max={4} step={0.1} onChange={(amplitude) => onChange({ ...obj, amplitude })} /></Row><Row label="Period"><Num value={obj.period} min={0.05} max={1} step={0.05} onChange={(period) => onChange({ ...obj, period })} /></Row></>}
          {obj?.type === 'inertia' && <Row label="Friction"><Num value={obj.friction} min={0.5} max={20} step={0.5} onChange={(friction) => onChange({ ...obj, friction })} /></Row>}
        </div>
        <Curve easing={value} />
      </div>
    </div>
  );
}
