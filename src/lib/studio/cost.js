/*
 * MotionForge Studio render-cost model (pure; no imports).
 *
 * A rough GPU cost estimate built from what the generated shader really does: texture reads per pixel (blur multiplies them, RGB
 * split triples them, picture-reading effects add more) plus noise evaluations, counted per effect from its own settings and the
 * quality level (fractal octaves are capped by quality). It is for comparing variants; the live frame time is the truth. The scale
 * is the one the Studio's per-device calibration already learned, so transitions made only of the original effects score exactly as
 * before.
 */
const Q = { performance: { oct: 2, taps: 5 }, balanced: { oct: 3, taps: 9 }, high: { oct: 5, taps: 14 } };
const num = (v, d) => (typeof v === 'number' && v - v === 0 ? v : d);

/** Noise evaluations (each one fractal octave of one noise call) and extra texture reads for the effects that need more than their kind suggests. */
const MODEL = {
  d_liquid: (p, q) => ({ noise: num(p.st, 2) * 5 * Math.max(1, Math.min(q.oct, Math.ceil(q.oct * (1 - num(p.visc, 0.45)) + 1.5 * num(p.visc, 0.45)))) }),
  d_turb: (p, q) => ({ noise: ((num(p.curl, 0.4) < 0.999 ? 2 : 0) + (num(p.curl, 0.4) > 0.001 ? 3 : 0)) * Math.min(num(p.oct, 3), q.oct), reads: num(p.edge, 0) > 0.001 ? 3 : 0 }),
  r_pnoise: (p, q) => ({ noise: Math.min(num(p.oct, 4), q.oct) + (num(p.turb, 0.3) > 0.001 ? 2 * Math.min(2, q.oct) : 0) }),
  d_xy: (p, q) => ({ noise: p.wv === 2 ? 2 * Math.min(num(p.oct, 2), 4) : 0 }),
  d_dmap: (p, q) => {
    const src = (s) => (s === 0 ? 1 : s === 1 || s === 2 ? Math.min(3, q.oct) : s === 3 || s === 4 ? 3 : 0), img = (s) => (s === 9 || s === 10 ? 1 : 0);
    const per = src(p.s1) + (p.cmb > 0 ? src(p.s2) : 0), imgs = img(p.s1) + (p.cmb > 0 ? img(p.s2) : 0), n = p.cm === 2 ? 3 : p.cm === 1 ? 2 : 1;
    return { noise: per * n, reads: imgs * n };
  },
  d_mfield: (p, q) => ({ noise: p.ft === 7 ? 3 * Math.min(num(p.oct, 2), q.oct) : p.ft === 8 ? 2 * Math.min(num(p.oct, 2), q.oct) : 0 }),
  b_vel: (p, q) => ({ noise: p.ft === 7 ? 3 * Math.min(2, q.oct) : p.ft === 8 ? 2 * Math.min(2, q.oct) : 0 }),
  d_haze: () => ({ noise: 2 }), d_scatter: () => ({ noise: 2 }), r_tear: (p, q) => ({ noise: Math.min(4, q.oct) }),
  r_meta: (p) => ({ noise: 1, alu: num(p.cnt, 5) * 0.4 }),
  fx_metal: (p, q) => ({ noise: 3 * Math.min(3, q.oct) }), fx_arc: (p, q) => ({ noise: Math.min(num(p.oct, 3), q.oct) }), fx_frost: () => ({ noise: 4 }),
  b_focus: () => ({ reads: 1 }), r_channel: () => ({ reads: 2 }),
  d_displace: () => ({ reads: 6 }), r_luma: () => ({ reads: 2 }),
};

/**
 * @param cfg  a normalised transition ({ layers: [{ m, on, p }] })
 * @param mods the effect registry (id -> { kind, deps, perf, name })
 * @returns { score, level: 'light'|'medium'|'heavy', notes: string[], heaviest: string }
 */
export function estimateCost(cfg, mods, quality) {
  const q = Q[quality] || Q.balanced;
  let reads = 2, alu = 0, blur = 0, noise = 0, chroma = false, top = 0, heaviest = ''; const notes = [];
  cfg.layers.filter((l) => l.on).forEach((l) => {
    const m = mods[l.m]; if (!m) return;
    if (m.kind === 'blur') blur++;
    if (m.kind === 'chroma' || m.kind === 'chan') chroma = true;
    const mod = MODEL[l.m] ? MODEL[l.m](l.p || {}, q) : null;
    let cost;
    if (mod) { const n = mod.noise || 0; if (n) noise++; reads += mod.reads || 0; cost = n * 1.5 + (mod.alu !== undefined ? mod.alu : n ? 0 : m.kind === 'color' ? 0.5 : m.kind === 'reveal' ? 0.6 : 1); }
    else if ((m.deps || []).indexOf('noise') >= 0) { noise++; cost = q.oct * 1.5; }
    else cost = m.kind === 'color' ? 0.5 : m.kind === 'reveal' ? 0.6 : 1;
    alu += cost;
    if (cost > top) { top = cost; heaviest = m.name || m.id; }
  });
  if (chroma) reads *= 3; if (blur) reads *= q.taps;
  const score = Math.round((reads + alu) * 10) / 10;
  if (blur) notes.push(`Blur reads each picture ${q.taps} times per pixel at this quality.`);
  if (chroma) notes.push('RGB split / channel displacement triples the texture reads.');
  if (noise > 2) notes.push(`${noise} noise-based effects: each adds several noise octaves per pixel (octaves are capped at ${q.oct} at this quality).`);
  if (top >= 12 && heaviest) notes.push(`${heaviest} is the heaviest layer here.`);
  return { score, level: score < 16 ? 'light' : score < 60 ? 'medium' : 'heavy', notes, heaviest };
}
