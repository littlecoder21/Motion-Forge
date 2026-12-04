import { MODULES, type TxConfig } from '../transitions/index';
import * as D from './doc';

/**
 * Graph mode. The transition is always a layer list; the graph is a view of it, so switching modes never changes the configuration.
 * The pipeline has three chains that meet at one mix:
 *
 *   Pictures ──▶ warps ──────────┐
 *                                ├──▶ Mix ──▶ colour layers ──▶ Output
 *   Mask start ──▶ masks ────────┘
 *
 * Warps (distort, RGB split, blur) accumulate in chain order; masks combine in chain order with each layer's blend mode; colour
 * layers run after the mix. Wiring a node means choosing its place in its chain. `compileGraph` accepts any edge set and rejects the
 * ones that are not a valid pipeline (cycles, forks, merges, mixed kinds, unconnected nodes) with plain-language messages.
 */
export type GKind = 'warp' | 'mask' | 'colour';
export type GNode = { id: string; kind: GKind | 'term'; label: string; x: number; y: number; layer?: string };
export type GEdge = { from: string; to: string };
export type Graph = { nodes: GNode[]; edges: GEdge[] };
export type Compiled = { ok: true; order: string[] } | { ok: false; errors: string[] };

export const T_PICS = 'pics', T_MASK = 'm0', T_MIX = 'mix', T_OUT = 'out';
const TERMS = [T_PICS, T_MASK, T_MIX, T_OUT];
const START: Record<GKind, string> = { warp: T_PICS, mask: T_MASK, colour: T_MIX };
const END: Record<GKind, string> = { warp: T_MIX, mask: T_MIX, colour: T_OUT };
const KINDS: GKind[] = ['warp', 'mask', 'colour'];
const LANE: Record<GKind, number> = { warp: 36, mask: 150, colour: 264 };
export const NODE_W = 150, NODE_H = 56, STEP = 176;

export const kindOfModule = (moduleId: string): GKind | undefined => {
  const k = MODULES[moduleId]?.kind; return k === 'reveal' ? 'mask' : k === 'color' ? 'colour' : k ? 'warp' : undefined;
};
const TERM_LABEL: Record<string, string> = { [T_PICS]: 'Pictures', [T_MASK]: 'Mask start', [T_MIX]: 'Mix', [T_OUT]: 'Output' };

/** Layer ids of one chain, in the order they run. */
export function chainOf(cfg: TxConfig, kind: GKind): string[] { return cfg.layers.filter((l) => kindOfModule(l.m) === kind).map((l) => l.id); }

/** The graph view of a config. Node positions come from `studio.meta` (gx, gy) when the user placed them, else from an automatic layout. */
export function graphOf(cfg: TxConfig): Graph {
  const nodes: GNode[] = [], edges: GEdge[] = [], chains = { warp: chainOf(cfg, 'warp'), mask: chainOf(cfg, 'mask'), colour: chainOf(cfg, 'colour') };
  const mixX = 24 + STEP * (Math.max(chains.warp.length, chains.mask.length) + 1), outX = mixX + STEP * (chains.colour.length + 1);
  nodes.push({ id: T_PICS, kind: 'term', label: TERM_LABEL[T_PICS], x: 24, y: LANE.warp }, { id: T_MASK, kind: 'term', label: TERM_LABEL[T_MASK], x: 24, y: LANE.mask },
    { id: T_MIX, kind: 'term', label: TERM_LABEL[T_MIX], x: mixX, y: (LANE.warp + LANE.mask) / 2 + 20 }, { id: T_OUT, kind: 'term', label: TERM_LABEL[T_OUT], x: outX, y: LANE.colour });
  KINDS.forEach((kind) => {
    const ids = chains[kind]; let prev = START[kind];
    ids.forEach((id, i) => {
      const layer = cfg.layers.find((l) => l.id === id)!, m = cfg.studio?.meta[id];
      nodes.push({ id, kind, layer: id, label: typeof layer.name === 'string' && layer.name ? layer.name : (MODULES[layer.m]?.name ?? 'Unnamed'), x: m?.gx ?? (kind === 'colour' ? mixX + STEP * (i + 1) - 40 : 24 + STEP * (i + 1)), y: m?.gy ?? LANE[kind] });
      edges.push({ from: prev, to: id }); prev = id;
    });
    edges.push({ from: prev, to: END[kind] });
  });
  return { nodes, edges };
}

/**
 * Validates a graph and resolves it to a layer order. The layers of each kind keep the array positions they have in `cfg`; only their
 * order among themselves comes from the wiring. That is what makes graphOf → compileGraph the identity.
 */
export function compileGraph(g: Graph, cfg: TxConfig): Compiled {
  const errors: string[] = [], byId = new Map(g.nodes.map((n) => [n.id, n] as const));
  const name = (id: string) => byId.get(id)?.label ?? id;
  const outs = new Map<string, string[]>(); const ins = new Map<string, number>();
  g.edges.forEach((e) => {
    if (!byId.has(e.from) || !byId.has(e.to)) { errors.push('A wire points at a node that does not exist.'); return; }
    (outs.get(e.from) ?? outs.set(e.from, []).get(e.from)!).push(e.to); ins.set(e.to, (ins.get(e.to) ?? 0) + 1);
  });
  const orders: Record<GKind, string[]> = { warp: [], mask: [], colour: [] }, seen = new Set<string>();
  KINDS.forEach((kind) => {
    const visited = new Set<string>(); let cur = START[kind];
    for (let guard = 0; guard <= g.nodes.length + 1; guard++) {
      const next = outs.get(cur) ?? [];
      if (next.length === 0) { errors.push(`The ${kind} chain stops at ${name(cur)}: nothing follows it.`); return; }
      if (next.length > 1) { errors.push(`${name(cur)} feeds more than one node (${next.map(name).join(', ')}); a chain has no branches.`); return; }
      const to = next[0], node = byId.get(to)!;
      if (TERMS.includes(to)) {
        if (to !== END[kind]) errors.push(`${name(cur)} cannot feed ${name(to)}: the ${kind} chain ends at ${name(END[kind])}.`);
        return;
      }
      if (node.kind !== kind) { errors.push(`${name(to)} is a ${node.kind === 'term' ? 'fixed' : node.kind} node and cannot sit in the ${kind} chain after ${name(cur)}: masks combine with masks, warps with warps, and colour layers run after the mix.`); return; }
      if (visited.has(to)) { errors.push(`${name(to)} is wired back into its own chain (a cycle).`); return; }
      visited.add(to); seen.add(to); orders[kind].push(to); cur = to;
    }
    errors.push(`The ${kind} chain never reaches ${name(END[kind])}.`);
  });
  g.nodes.forEach((n) => {
    if (n.kind === 'term') return;
    if (!seen.has(n.id)) errors.push(`${n.label} is not connected to the pipeline.`);
    else if ((ins.get(n.id) ?? 0) > 1) errors.push(`${n.label} has more than one input.`);
  });
  const layerIds = new Set(cfg.layers.map((l) => l.id));
  g.nodes.forEach((n) => { if (n.kind !== 'term' && !layerIds.has(n.id)) errors.push(`${n.label} is not a layer of this transition.`); });
  cfg.layers.forEach((l) => { if (!g.nodes.some((n) => n.id === l.id)) errors.push(`${l.name} is missing from the graph.`); });
  if (errors.length) return { ok: false, errors: [...new Set(errors)] };
  // slot assignment: each kind refills the array positions its layers already occupy
  const next: string[] = cfg.layers.map((l) => l.id), slots: Record<GKind, number[]> = { warp: [], mask: [], colour: [] };
  cfg.layers.forEach((l, i) => { const k = kindOfModule(l.m); if (k) slots[k].push(i); });
  KINDS.forEach((k) => { slots[k].forEach((pos, j) => { next[pos] = orders[k][j]; }); });
  return { ok: true, order: next };
}

/** Applies a graph to the config. Returns the same object when the order does not change (so history sees no edit). */
export function applyGraph(cfg: TxConfig, g: Graph): { ok: true; cfg: TxConfig } | { ok: false; errors: string[] } {
  const r = compileGraph(g, cfg); if (!r.ok) return r;
  return { ok: true, cfg: D.setOrder(cfg, r.order) };
}

/**
 * Wires `from` to `to`: `to` takes the place right after `from` in the chain (a start node means "first", an end node means "last").
 * Cross-kind wires are refused with the same message compileGraph gives. Returns the new graph, or the reasons it was refused.
 */
export function connect(g: Graph, cfg: TxConfig, from: string, to: string): { ok: true; graph: Graph } | { ok: false; errors: string[] } {
  const a = g.nodes.find((n) => n.id === from), b = g.nodes.find((n) => n.id === to);
  if (!a || !b || from === to) return { ok: false, errors: ['Pick two different nodes.'] };
  const kind: GKind | undefined = a.kind === 'term' ? KINDS.find((k) => START[k] === from) : a.kind;
  if (!kind) return { ok: false, errors: [`${a.label} has no output to wire from.`] };
  const bad = b.kind === 'term' ? to !== END[kind] : b.kind !== kind;
  if (bad) return { ok: false, errors: [b.kind === 'term' ? `${a.label} cannot feed ${b.label}: the ${kind} chain ends at ${TERM_LABEL[END[kind]]}.` : `${b.label} is a ${b.kind} node and cannot follow ${a.label}: masks combine with masks, warps with warps, and colour layers run after the mix.`] };
  const ids = chainOf(cfg, kind);
  let order: string[];
  if (b.kind === 'term') {
    if (a.kind === 'term') { if (ids.length) return { ok: false, errors: [`Wiring ${a.label} straight to ${b.label} would disconnect ${ids.length} layer${ids.length > 1 ? 's' : ''}. Remove them first.`] }; order = []; }
    else order = [...ids.filter((x) => x !== from), from];
  } else {
    const rest = ids.filter((x) => x !== to), at = a.kind === 'term' ? 0 : rest.indexOf(from) + 1;
    order = [...rest.slice(0, at), to, ...rest.slice(at)];
  }
  const edges = g.edges.filter((e) => !(order.includes(e.from) || order.includes(e.to) || ids.includes(e.from) || ids.includes(e.to) || (e.from === START[kind] && e.to === END[kind])));
  let prev = START[kind]; order.forEach((id) => { edges.push({ from: prev, to: id }); prev = id; }); edges.push({ from: prev, to: END[kind] });
  return { ok: true, graph: { nodes: g.nodes, edges } };
}
