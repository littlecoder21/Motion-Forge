import { useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import { MODULES, type TxConfig } from '@/lib/transitions';
import * as D from '@/lib/studio/doc';
import { NODE_H, NODE_W, T_MASK, T_MIX, T_OUT, T_PICS, applyGraph, chainOf, connect, graphOf, kindOfModule, type GNode } from '@/lib/studio/graph';

type Props = { cfg: TxConfig; getCfg(): TxConfig; selId: string; onSelect(id: string): void; commit(next: TxConfig, key?: string, label?: string): void };
const BLEND: Record<string, string> = { mix: 'Blend', max: 'Union', min: 'Intersect', sub: 'Subtract', add: 'Add', mul: 'Multiply', screen: 'Soft union' };
const KIND: Record<string, string> = { warp: 'Warp', mask: 'Mask', colour: 'Colour' };
const TERM_NOTE: Record<string, string> = { [T_PICS]: 'both pictures', [T_MASK]: 'plain progress', [T_MIX]: 'blend by mask', [T_OUT]: 'to the carousel' };
const START: Record<string, string> = { warp: T_PICS, mask: T_MASK, colour: T_MIX };
const short = (s: string | undefined, n = 17) => {
  const text = typeof s === 'string' && s ? s : 'Unnamed';
  return text.length > n ? text.slice(0, n - 1) + '…' : text;
};

/**
 * Graph mode: the same transition drawn as three chains (warps, masks, colour) that meet at one mix. Drag a node to place it, drag from a
 * node's output dot onto another node to put the other node right after it in its chain. The graph is a view of the layer list, so
 * opening it never changes the transition, and wires that would not make a valid pipeline are refused with the reason.
 */
export function StudioGraph({ cfg, getCfg, selId, onSelect, commit }: Props) {
  const g = useMemo(() => graphOf(cfg), [cfg]);
  const [msg, setMsg] = useState(''), [wire, setWire] = useState<{ from: string; x: number; y: number } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const byId = new Map(g.nodes.map((n) => [n.id, n] as const));
  const w = Math.max(640, ...g.nodes.map((n) => n.x + NODE_W + 40)), h = Math.max(320, ...g.nodes.map((n) => n.y + NODE_H + 40));
  const at = (e: { clientX: number; clientY: number }) => { const r = svg.current?.getBoundingClientRect(); return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) }; };

  const attempt = (from: string, to: string) => {
    const cur = getCfg(), r = connect(graphOf(cur), cur, from, to);
    if (!r.ok) { setMsg(r.errors.join(' ')); return; }
    const ap = applyGraph(cur, r.graph);
    if (!ap.ok) { setMsg(ap.errors.join(' ')); return; }
    if (ap.cfg === cur) { setMsg('Already in that place.'); return; }
    setMsg(''); commit(ap.cfg, undefined, 'Graph: rewire');
  };
  const dragNode = (e: ReactPointerEvent<SVGGElement>, n: GNode) => {
    if (n.kind === 'term' || e.button !== 0) return;
    onSelect(n.id); const o = at(e), dx = o.x - n.x, dy = o.y - n.y, el = e.currentTarget; el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => { const q = at(ev); commit(D.setNodePos(getCfg(), n.id, Math.round(q.x - dx), Math.round(q.y - dy)), `gp-${n.id}`, 'Graph: move node'); };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const startWire = (e: ReactPointerEvent<SVGCircleElement>, from: string) => {
    e.stopPropagation(); e.preventDefault(); setMsg(''); setWire({ from, ...at(e) });
    const move = (ev: PointerEvent) => setWire({ from, ...at(ev) });
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); setWire(null);
      const to = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-gnode]')?.getAttribute('data-gnode'); if (to && to !== from) attempt(from, to);
    };
    const cancel = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); setWire(null); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel);
  };
  const nudge = (dir: -1 | 1) => {
    const l = cfg.layers.find((x) => x.id === selId), kind = l && kindOfModule(l.m); if (!l || !kind) return;
    const ids = chainOf(cfg, kind), i = ids.indexOf(l.id);
    if (dir < 0 && i > 0) attempt(i >= 2 ? ids[i - 2] : START[kind], l.id); else if (dir > 0 && i < ids.length - 1) attempt(ids[i + 1], l.id);
  };
  const onNodeKey = (e: ReactKeyboardEvent<SVGGElement>, n: GNode) => { if (n.layer && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSelect(n.id); } };
  const sel = cfg.layers.find((l) => l.id === selId), selKind = sel && kindOfModule(sel.m), selChain = selKind ? chainOf(cfg, selKind) : [], selIdx = sel ? selChain.indexOf(sel.id) : -1;
  const hasOut = (n: GNode) => n.kind !== 'term' || n.id !== T_OUT;
  const hasIn = (n: GNode) => n.kind !== 'term' || n.id === T_MIX || n.id === T_OUT;
  const sub = (n: GNode) => { if (n.kind === 'term') return TERM_NOTE[n.id] ?? ''; const l = cfg.layers.find((x) => x.id === n.id); if (!l) return ''; const i = n.kind === 'mask' ? chainOf(cfg, 'mask').indexOf(l.id) : -1; return n.kind === 'mask' ? `Mask · ${i === 0 ? 'Base' : BLEND[l.bl] ?? l.bl}` : `${KIND[n.kind]} · ${MODULES[l.m]?.name ?? ''}`; };

  return <section className="st-graph" aria-label="Graph view">
    <div className="st-tl-head"><b>Graph</b><span className="st-hint">Drag a node to place it. Drag from a node’s ● onto another node to put that node after it in its chain. Warps, masks and colour layers each have their own chain.</span>
      <button type="button" className="st-small" onClick={() => commit(D.clearNodePositions(cfg), undefined, 'Graph: reset layout')}><RotateCcw size={13} aria-hidden />Reset layout</button></div>
    <div className="st-graph-scroll"><svg ref={svg} width={w} height={h} role="group" aria-label="Transition pipeline">
      {g.edges.map((e, i) => {
        const a = byId.get(e.from), b = byId.get(e.to); if (!a || !b) return null;
        const x1 = a.x + NODE_W, y1 = a.y + NODE_H / 2, x2 = b.x, y2 = b.y + NODE_H / 2, d = Math.max(40, Math.abs(x2 - x1) / 2);
        return <path key={i} className={`st-ge ${b.kind === 'term' ? a.kind : b.kind}`} d={`M${x1} ${y1} C${x1 + d} ${y1} ${x2 - d} ${y2} ${x2} ${y2}`} fill="none" />;
      })}
      {wire && byId.get(wire.from) && <path className="st-ge wire" fill="none" d={`M${byId.get(wire.from)!.x + NODE_W} ${byId.get(wire.from)!.y + NODE_H / 2} L${wire.x} ${wire.y}`} />}
      {g.nodes.map((n) => { const l = n.layer ? cfg.layers.find((x) => x.id === n.id) : undefined, hue = cfg.studio?.meta[n.id]?.hue, on = !l || l.on;
        return <g key={n.id} data-gnode={n.id} className={`st-gn ${n.kind} ${n.id === selId ? 'sel' : ''} ${on ? '' : 'off'}`} transform={`translate(${n.x} ${n.y})`} tabIndex={n.layer ? 0 : -1} role={n.layer ? 'button' : undefined}
          aria-label={n.layer ? `${n.label}, ${sub(n)}${on ? '' : ', hidden'}` : undefined} aria-pressed={n.layer ? n.id === selId : undefined} onPointerDown={(e) => dragNode(e, n)} onKeyDown={(e) => onNodeKey(e, n)}>
          <rect width={NODE_W} height={NODE_H} rx={10} style={hue !== undefined ? { stroke: `hsl(${hue} 70% 58%)` } : undefined} />
          <text x={12} y={23} className="st-gn-t">{short(n.label)}</text><text x={12} y={42} className="st-gn-s">{short(sub(n), 22)}</text>
          {hasIn(n) && <circle className="st-port in" cx={0} cy={NODE_H / 2} r={5} />}
          {hasOut(n) && <circle className="st-port out" cx={NODE_W} cy={NODE_H / 2} r={7} onPointerDown={(e) => startWire(e, n.id)}><title>Drag onto another node to wire it</title></circle>}
        </g>; })}
    </svg></div>
    <div className="st-graph-bar">
      <span>{sel && selKind ? <>Selected: <b>{sel.name}</b> · position {selIdx + 1} of {selChain.length} in the {KIND[selKind].toLowerCase()} chain</> : 'Select a layer node to move it with the buttons.'}</span>
      <button type="button" className="st-small" disabled={!sel || selIdx < 1} onClick={() => nudge(-1)}>Earlier in chain</button>
      <button type="button" className="st-small" disabled={!sel || selIdx < 0 || selIdx >= selChain.length - 1} onClick={() => nudge(1)}>Later in chain</button>
    </div>
    <p className="st-graph-msg" role="status" aria-live="polite">{msg}</p>
  </section>;
}
