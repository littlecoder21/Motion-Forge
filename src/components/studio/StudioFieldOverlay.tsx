import { useRef, type KeyboardEvent as RKeyEvent, type PointerEvent as RPointerEvent, type ReactElement } from 'react';
import { MODULES, type TxConfig, type TxLayer } from '@/lib/transitions';

/** Which parameter holds an absolute direction (degrees, counter-clockwise from the right) for the effects that have one. */
const DIR_KEY: Record<string, string> = { d_mfield: 'ang', d_liquid: 'fl', d_turb: 'fl', b_aniso: 'ang', b_vel: 'ang' };
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const rad2deg = (r: number) => Math.round((r * 180) / Math.PI);

export type FieldProps = {
  cfg: TxConfig; layer: TxLayer | undefined; locked: boolean;
  /** Current (animated) value of a parameter of the selected layer. */
  valueOf(key: string): number | [number, number] | string | undefined;
  onEdit(key: string, v: number | [number, number]): void;
  onSelect(layerId: string): void;
  onAddField(x: number, y: number): void;
  vectors: boolean;
};

/** Analytic vector of the placed fields (the same maths as the shader's mfld, for the kinds that have a closed form); null = no arrow. */
function vectorAt(layer: TxLayer, qx: number, qy: number, get: (k: string) => number): [number, number] | null {
  if (layer.m === 'd_mfield') {
    const r = Math.hypot(qx, qy) + 1e-4, nx = qx / r, ny = qy / r, k = r / Math.max(get('rad'), 0.01), a = (get('ang') * Math.PI) / 180, ft = get('ft');
    const w = get('infl') >= 1 ? 1 : Math.pow(Math.max(0, 1 - r / Math.max(get('rad'), 0.01)), get('fo'));
    const v: [number, number] | null = ft === 0 ? [Math.cos(a), Math.sin(a)] : ft === 1 ? [nx, ny] : ft === 2 ? [-ny, nx] : ft === 3 ? [-ny / (1 + 3 * k), nx / (1 + 3 * k)] : ft === 4 ? ((): [number, number] => { const x = nx * 0.55 - ny * 0.85, y = ny * 0.55 + nx * 0.85, l = Math.hypot(x, y) || 1; return [x / l, y / l]; })()
      : ft === 5 ? [-nx / (1 + 2 * k), -ny / (1 + 2 * k)] : ft === 6 ? [nx / (1 + 2 * k), ny / (1 + 2 * k)] : null;
    return v && [v[0] * w, v[1] * w];
  }
  if (layer.m === 'd_vortex') { const r = Math.hypot(qx, qy) + 1e-4, w = Math.max(0, 1 - r / Math.max(get('rad'), 0.01)); return [(-qy / r) * w, (qx / r) * w]; }
  return null;
}

/**
 * On-canvas handles for the selected effect: drag its centre (any point parameter), resize its radius, turn its direction, and watch the
 * vectors of the placed fields. Other effects with a point show as dim dots you can click to select; double-click empty space to add a
 * field there. Everything goes through the Inspector's own edit path, so keyframes and undo behave exactly as they do for the sliders.
 */
export function StudioFieldOverlay({ aspect, ...f }: FieldProps & { aspect: number }) {
  const svg = useRef<SVGSVGElement>(null), drag = useRef<{ kind: 'pt' | 'rad' | 'dir'; key: string; of?: string } | null>(null);
  const { layer } = f, VW = 100 * aspect, VH = 100, mod = layer ? MODULES[layer.m] : undefined;
  const num = (k: string): number => { const v = f.valueOf(k); if (typeof v === 'number') return v; const P = mod?.p.find((x) => x.k === k); return typeof P?.def === 'number' ? P.def : 0; };
  const pt = (k: string): [number, number] => { const v = f.valueOf(k); if (Array.isArray(v)) return [v[0] as number, v[1] as number]; const P = mod?.p.find((x) => x.k === k); return Array.isArray(P?.def) ? [(P.def as number[])[0], (P.def as number[])[1]] : [0.5, 0.5]; };
  const uv = (e: { clientX: number; clientY: number }): [number, number] => { const r = svg.current!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height]; };
  const px = (u: [number, number]): [number, number] => [u[0] * VW, (1 - u[1]) * VH];

  const points = mod ? mod.p.filter((P) => P.t === 'pt') : [], radP = mod?.p.find((P) => P.k === 'rad' && P.t === 'f');
  const main = points.find((P) => P.k === 'c') ?? points[0], dirKey = layer ? DIR_KEY[layer.m] : undefined;
  const onMove = (e: RPointerEvent) => {
    const d = drag.current; if (!d || f.locked || !main) return;
    const u = uv(e);
    if (d.kind === 'pt') f.onEdit(d.key, [clamp(u[0], -0.5, 1.5), clamp(u[1], -0.5, 1.5)]);
    else {
      const c = pt(d.of ?? main.k), dx = (u[0] - c[0]) * aspect, dy = u[1] - c[1];
      if (d.kind === 'rad' && radP) f.onEdit('rad', clamp(Math.round(Math.hypot(dx, dy) * 100) / 100, radP.min ?? 0.05, radP.max ?? 3));
      if (d.kind === 'dir') f.onEdit(d.key, rad2deg(Math.atan2(dy, dx)));
    }
  };
  const grab = (kind: 'pt' | 'rad' | 'dir', key: string, of?: string) => (e: RPointerEvent) => { if (f.locked) return; e.stopPropagation(); (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = { kind, key, of }; };
  const nudge = (key: string) => (e: RKeyEvent) => {
    const step = e.shiftKey ? 0.05 : 0.01, dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0, dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
    if ((dx || dy) && !f.locked) { e.preventDefault(); const c = pt(key); f.onEdit(key, [clamp(c[0] + dx, -0.5, 1.5), clamp(c[1] + dy, -0.5, 1.5)]); }
  };

  // vector grid for placed fields
  const arrows: ReactElement[] = [];
  if (f.vectors && layer && main && (layer.m === 'd_mfield' || layer.m === 'd_vortex')) {
    const c = pt(main.k), get = (k: string) => num(k);
    for (let i = 0; i < 11; i++) for (let j = 0; j < 6; j++) {
      const ux = (i + 0.5) / 11, uy = (j + 0.5) / 6, v = vectorAt(layer, (ux - c[0]) * aspect, uy - c[1], get); if (!v) continue;
      const m = Math.min(1, Math.hypot(v[0], v[1])), [sx, sy] = px([ux, uy]), L = 6 * m, ang = Math.atan2(v[1], v[0]);
      arrows.push(<g key={`${i}-${j}`} className="arrow" transform={`translate(${sx} ${sy}) rotate(${(-ang * 180) / Math.PI})`} opacity={0.25 + 0.6 * m}><path d={`M${-L} 0 L${L} 0 M${L - 2.5} -2 L${L} 0 L${L - 2.5} 2`} /></g>);
    }
  }
  // the custom field's anchors (four points, each with an angle)
  const anchors = layer?.m === 'd_vfield' ? [1, 2, 3, 4].filter((i) => i <= num('n')) : [];

  return <svg ref={svg} className="st-overlay" viewBox={`0 0 ${VW} ${VH}`} role="group" aria-label="Field handles on the preview" onPointerMove={onMove} onPointerUp={() => { drag.current = null; }}>
    <rect width={VW} height={VH} fill="transparent" data-h="bg" onDoubleClick={(e) => { if (!f.locked) { const u = uv(e); f.onAddField(clamp(u[0], 0, 1), clamp(u[1], 0, 1)); } }} />
    {arrows}
    {f.cfg.layers.filter((l) => l.on && l.id !== layer?.id).map((l) => { const m = MODULES[l.m], p0 = m?.p.find((P) => P.k === 'c' && P.t === 'pt') ?? m?.p.find((P) => P.t === 'pt'); if (!p0) return null; const v = l.p[p0.k] as [number, number] | undefined, c = px(v ?? (p0.def as [number, number]));
      return <g key={l.id} className="dim" data-h={l.id} onClick={() => f.onSelect(l.id)}><circle className="dot" cx={c[0]} cy={c[1]} r={3.2} /><text x={c[0] + 5} y={c[1] - 4}>{l.name}</text></g>; })}
    {layer && main && (() => {
      const c = px(pt(main.k)), r = radP ? num('rad') : 0, showRing = radP && r < 2.95, rr = r * 100;
      const dirDeg = dirKey ? num(dirKey) : null, dl = Math.max(14, Math.min(rr || 22, 40)), dx = dirDeg === null ? 0 : Math.cos((dirDeg * Math.PI) / 180) * dl, dy = dirDeg === null ? 0 : -Math.sin((dirDeg * Math.PI) / 180) * dl;
      return <g>
        {showRing && <circle className="ring" cx={c[0]} cy={c[1]} r={rr} />}
        {dirDeg !== null && <><line className="ring" x1={c[0]} y1={c[1]} x2={c[0] + dx} y2={c[1] + dy} /><circle className="dot dir" data-h="dir" cx={c[0] + dx} cy={c[1] + dy} r={3.2} onPointerDown={grab('dir', dirKey!, main.k)} /></>}
        {showRing && <circle className="dot rad" data-h="rad" cx={c[0] + rr} cy={c[1]} r={3} onPointerDown={grab('rad', 'rad')} />}
        <circle className="dot" data-h="pt" cx={c[0]} cy={c[1]} r={4} tabIndex={0} role="slider" aria-label={`${layer.name}: ${main.label ?? main.k}`} aria-valuetext={`x ${Math.round(pt(main.k)[0] * 100)}%, y ${Math.round(pt(main.k)[1] * 100)}%`} onPointerDown={grab('pt', main.k)} onKeyDown={nudge(main.k)} />
        <text x={c[0] + 6} y={c[1] + 12}>{layer.name}</text>
      </g>;
    })()}
    {layer && points.filter((P) => P !== main).map((P) => { const c = px(pt(P.k)), idx = P.k.match(/^p(\d)$/)?.[1]; if (layer.m === 'd_vfield' && !(idx && anchors.includes(Number(idx)))) return null;
      const a = layer.m === 'd_vfield' && idx ? num(`a${idx}`) : null, ax = a === null ? 0 : Math.cos((a * Math.PI) / 180) * 12, ay = a === null ? 0 : -Math.sin((a * Math.PI) / 180) * 12;
      return <g key={P.k}>{a !== null && <><line className="ring" x1={c[0]} y1={c[1]} x2={c[0] + ax} y2={c[1] + ay} /><circle className="dot dir" data-h="adir" cx={c[0] + ax} cy={c[1] + ay} r={2.8}
        onPointerDown={grab('dir', `a${idx}`, P.k)} /></>}
        <circle className="dot" data-h="pt" cx={c[0]} cy={c[1]} r={3.6} tabIndex={0} role="slider" aria-label={`${layer.name}: ${P.label ?? P.k}`} onPointerDown={grab('pt', P.k)} onKeyDown={nudge(P.k)} /><text x={c[0] + 5} y={c[1] + 11}>{P.label ?? P.k}</text></g>; })}
  </svg>;
}
