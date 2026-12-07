import type { ScrollConfig } from '../project/types';

/**
 * Shows what "start" and "end" mean: the trigger element (filled) and the viewport (outlined) at the instant each
 * position is reached. The line is the anchor on both that meet.
 */
export function RangeDiagram({ scroll }: { scroll: ScrollConfig }) {
  const T = 34, V = 64, W = 92, H = 120, top = 28;
  const panel = (x0: number, a: { trigger: number; viewport: number }, label: string, tone: string) => {
    const trigTop = top + 8, anchorY = trigTop + a.trigger * T, vTop = anchorY - a.viewport * V;
    return (
      <g key={label}>
        <text x={x0 + W / 2} y={12} textAnchor="middle" className="ams-rd-label">{label}</text>
        <rect x={x0 + 8} y={vTop} width={W - 16} height={V} className="ams-rd-view" style={{ stroke: tone }} />
        <rect x={x0 + 22} y={trigTop} width={W - 44} height={T} className="ams-rd-trigger" />
        <line x1={x0 + 4} x2={x0 + W - 4} y1={anchorY} y2={anchorY} className="ams-rd-anchor" style={{ stroke: tone }} />
      </g>
    );
  };
  const end = scroll.end;
  const endLabel = end.mode === 'distance' ? `+${end.distance}${end.unit}` : 'End';
  return (
    <svg className="ams-rd" viewBox={`0 0 ${W * 2 + 12} ${H}`} width="100%" role="img" aria-label="Scroll start and end positions">
      {panel(0, scroll.start, 'Start', '#26c281')}
      {end.mode === 'position' ? panel(W + 12, end, endLabel, '#ff7a1a') : (
        <g><text x={W + 12 + W / 2} y={12} textAnchor="middle" className="ams-rd-label">{endLabel}</text><text x={W + 12 + W / 2} y={H / 2 + 6} textAnchor="middle" className="ams-rd-text">after the start</text></g>
      )}
    </svg>
  );
}
