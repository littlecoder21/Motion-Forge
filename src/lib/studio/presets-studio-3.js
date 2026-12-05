/*
 * MotionForge Studio presets, part 3: the Pro pack.
 *
 * Same shape as ./presets-studio.js (id, name, cat, dur, dir, desc, tags, layers, ctl, studio: true, optional tracks). Every preset is
 * a real stack of effect layers built from the original modules and the Pro engines in ./modules-studio-3.js, so each one opens in
 * the Studio as editable layers, runs in the carousel runtime and exports like any other transition.
 *
 * Layers are raw configs: parameters left out take the module's defaults. `ctl` lists the controls Quick mode shows; `layer` is an
 * index into `layers`, `also` mirrors the value onto further layers (paired masks and warps share grid, order and seed).
 */

export const PRO_CATEGORY = { id: 'pro', label: 'Pro' };

const L = (m, p = {}, x = {}) => ({ m, p, ...x });
const C = (id, label, layer, param, x = {}) => ({ id, label, layer, param, ...x });
const K = (l, k, keys, x = {}) => ({ l, k, keys: keys.map(([t, v, e]) => (e ? { t, v, e: { t: e } } : { t, v })), ...x });
const P = (id, name, desc, tags, layers, ctl, x = {}) => ({ id, name, cat: 'pro', desc, tags, layers, ctl, studio: true, ...x });
const NONE = { t: 'none' };

export const PRO_PRESETS = [
  // ---------------------------------------------------------------- the twelve signature compositions
  P('pro-liquid-dreams', 'Liquid Dreams', 'The picture melts through a curl-noise liquid while a soft gradient-noise mask opens; a faint colour split and a lilac edge glow carry the dreamy feel.', ['liquid', 'organic', 'fluid'],
    [L('d_liquid', { amp: 0.15, vel: 1.1, dens: 2.2, visc: 0.45, turb: 0.6, tens: 0.3, wamp: 0.3, wfreq: 7, pers: 0.5 }), L('r_pnoise', { nt: 1, sc: 2.2, oct: 3, soft: 0.24, turb: 0.5, bias: 0.25 }), L('ch_rgb', { rx: 0.006, bx: -0.006 }), L('fx_edge', { c: '#b9a7ff', gain: 0.5 })],
    [C('amount', 'Liquid amount', 0, 'amp'), C('visc', 'Viscosity', 0, 'visc'), C('flow', 'Flow speed', 0, 'vel'), C('scale', 'Ripple size', 0, 'dens'), C('soft', 'Edge softness', 1, 'soft'), C('split', 'Colour split', 2, 'rx')], { dur: 1700 }),
  P('pro-cinematic-momentum', 'Cinematic Momentum', 'A whip pan: both pictures slide with overshoot behind a long motion blur, a touch of barrel distortion and a light sweep hide the cut.', ['cinematic', 'whip', 'camera'],
    [L('d_pan', { dist: 1.1, os: 0.5 }, { o: 1, n: 0, env: NONE, win: [0, 0.58] }), L('d_pan', { dist: 1.1, os: 0.5 }, { o: 0, n: -1, env: NONE, win: [0.42, 1], rev: true }), L('r_fade', { at: 0.5, soft: 0.12 }), L('b_dir', { len: 0.2 }), L('d_barrel', { k1: 0.5 }), L('fx_sweep', { c: '#fff1d0', wd: 0.1, gain: 0.45 })],
    [C('dist', 'Pan distance', 0, 'dist', { also: [[1, 'dist']] }), C('over', 'Overshoot', 0, 'os', { also: [[1, 'os']] }), C('blur', 'Motion blur', 3, 'len'), C('lens', 'Lens bend', 4, 'k1'), C('sweep', 'Light sweep', 5, 'gain')], { dur: 1000 }),
  P('pro-digital-collapse', 'Digital Collapse', 'Tiles of the picture jump by quantised vectors while the channels tear apart; chromatic noise and scanlines build, then the next picture locks in.', ['digital', 'glitch', 'datamosh'],
    [L('r_cells', { cols: 18, rows: 10, md: 0, sp: 0.7, shp: 0, soft: 0.04 }), L('d_block', { bs: 28, amt: 0.12, steps: 14, den: 0.55, smear: 0.4 }), L('ch_rgb', { rx: 0.016, bx: -0.016, wob: 0.6 }), L('fx_chromnoise', { amt: 0.24 }), L('fx_scan', { amt: 0.3, lines: 220 })],
    [C('cols', 'Tile columns', 0, 'cols'), C('jump', 'Block jump', 1, 'amt'), C('den', 'Corruption', 1, 'den'), C('split', 'Channel tear', 2, 'rx'), C('noise', 'Noise', 3, 'amt')], { dur: 1100 }),
  P('pro-organic-bloom', 'Organic Bloom', 'Metaballs swell and fuse into a gooey bloom while a gentle turbulence breathes through the picture and the grade warms from green shadows to golden highlights.', ['organic', 'bloom', 'metaballs'],
    [L('r_meta', { cnt: 6, rad: 0.45, goo: 2, spd: 0.6, orb: 0.12, rough: 0.25, soft: 0.08 }), L('d_turb', { amp: 0.035, sc: 2, oct: 3, curl: 0.6 }), L('fx_lgg', { sh: '#2d6a4f', hi: '#ffd6a5', con: 0.25 })],
    [C('blobs', 'Blobs', 0, 'cnt'), C('size', 'Bloom size', 0, 'rad'), C('goo', 'Goo', 0, 'goo'), C('soft', 'Edge softness', 0, 'soft'), C('warp', 'Turbulence', 1, 'amp'), C('shadow', 'Shadow tint', 2, 'sh'), C('light', 'Highlight tint', 2, 'hi')], { dur: 1600 }),
  P('pro-neon-energy', 'Neon Energy', 'A wavy wipe is outlined in two-tone neon with crackling arcs along the edge and a ring of energy bursting from the centre.', ['light', 'energy', 'neon'],
    [L('r_linear', { soft: 0.1, wav: 0.04, wfreq: 4 }), L('fx_neon', { c1: '#e8fbff', c2: '#ff2bd6', gain: 1.3, dark: 0.35 }), L('fx_arc', { cl: '#8fe9ff', sc: 7, gain: 1.4 }), L('fx_burst', { cl: '#ff7be5', gain: 0.7 }), L('ch_rgb', { rx: 0.005, bx: -0.005 })],
    [C('soft', 'Wipe softness', 0, 'soft'), C('neon', 'Neon', 1, 'gain'), C('core', 'Neon core', 1, 'c1'), C('glow', 'Neon glow', 1, 'c2'), C('arcs', 'Arcs', 2, 'gain'), C('burst', 'Burst', 3, 'gain')], { dur: 1200 }),
  P('pro-ink-universe', 'Ink Universe', 'Ridged simplex noise spreads like ink in water, carried by a thick, tense liquid; the picture darkens and cools while the ink advances.', ['ink', 'organic', 'smoke'],
    [L('r_pnoise', { nt: 2, md: 1, sc: 2.4, oct: 4, soft: 0.12, turb: 0.8, bias: 0.1, con: 1.2 }), L('d_liquid', { amp: 0.1, visc: 0.75, tens: 0.6, turb: 0.35, wamp: 0.1, dens: 1.8 }), L('fx_lgg', { sh: '#1a2a6a', hi: '#b8c8ff', bal: -0.2, gam: 0.8, con: 0.4 }), L('fx_edge', { c: '#d9e4ff', pw: 3, gain: 0.7 })],
    [C('scale', 'Ink scale', 0, 'sc'), C('detail', 'Octaves', 0, 'oct'), C('warp', 'Swirl', 0, 'turb'), C('liquid', 'Liquid amount', 1, 'amp'), C('visc', 'Thickness', 1, 'visc'), C('tone', 'Darkness', 2, 'con')], { dur: 1800 }),
  P('pro-glass-distortion', 'Glass Distortion', 'The picture is refracted through reeded glass: a wave map becomes refraction, the colours disperse, and a pale sheen crosses the pane.', ['glass', 'texture', 'refraction'],
    [L('d_dmap', { s1: 5, cm: 2, ax: 0.045, ay: 0.015, sc: 16, rt: 90, con: 1.2, evo: 0.5 }), L('ch_rgb', { rx: 0.01, bx: -0.01 }), L('r_linear', { soft: 0.3, ang: 0 }), L('fx_sweep', { c: '#e9f6ff', wd: 0.14, gain: 0.3, ang: 25 })],
    [C('refract', 'Refraction', 0, 'ax'), C('reeds', 'Reed count', 0, 'sc'), C('rot', 'Reed angle', 0, 'rt'), C('disp', 'Dispersion', 1, 'rx'), C('soft', 'Wipe softness', 2, 'soft'), C('sheen', 'Sheen', 3, 'gain')], { dur: 1300 }),
  P('pro-quantum-reveal', 'Quantum Reveal', 'A radial checkerboard of growing squares appears with stepped digital jitter, neon outlines and chromatic noise, as if the picture were resolving from a wave function.', ['digital', 'geometric', 'neon'],
    [L('r_checker', { cols: 14, rows: 8, md: 3, shp: 1, sp: 0.7, soft: 0.3 }), L('d_xy', { wv: 3, ax: 0.02, ay: 0.02, fx: 9, fy: 9, spd: 2 }), L('ch_rgb', { rx: 0.009, bx: -0.009, wob: 0.4 }), L('fx_neon', { c1: '#cfe9ff', c2: '#5b8cff', gain: 1 }), L('fx_chromnoise', { amt: 0.14, sz: 3 })],
    [C('cols', 'Columns', 0, 'cols'), C('rows', 'Rows', 0, 'rows'), C('order', 'Order', 0, 'md'), C('jitter', 'Jitter', 1, 'ax'), C('neon', 'Neon', 3, 'gain'), C('grain', 'Noise', 4, 'amt')], { dur: 1400 }),
  P('pro-particle-genesis', 'Particle Genesis', 'The outgoing picture crumbles into drifting pixel particles that fall away with a little turbulence while the next picture condenses in behind them.', ['particles', 'dust', 'dissolve'],
    [L('r_dissolve', { px: 3, soft: 0.1, bias: 0.6 }), L('d_scatter', { px: 4, dist: 0.5, spread: 0.9, turb: 0.35, gr: 0.2, sp: 0.6 }, { o: 1, n: 0 }), L('fx_glow', { c: '#ffe9b8', pw: 2, gain: 0.22 })],
    [C('size', 'Particle size', 1, 'px'), C('dist', 'Travel', 1, 'dist'), C('spread', 'Spread', 1, 'spread'), C('turb', 'Turbulence', 1, 'turb'), C('gravity', 'Gravity', 1, 'gr'), C('soft', 'Softness', 0, 'soft')], { dur: 1500 }),
  P('pro-chromatic-rush', 'Chromatic Rush', 'Lens-style RGB dispersion explodes from the centre with a zoom blur and barrel bend, then collapses into the next picture.', ['chromatic', 'speed', 'lens'],
    [L('r_linear', { soft: 0.22 }), L('ch_rgb', { rx: 0.03, bx: -0.03, rad: 0.7 }), L('b_zoomx', { amt: 0.16, inner: 0.1 }), L('d_barrel', { k1: 0.3 }), L('fx_chanmix', { sw: 1, amt: 0.35 })],
    [C('soft', 'Wipe softness', 0, 'soft'), C('disp', 'Dispersion', 1, 'rx'), C('radial', 'Lens blend', 1, 'rad'), C('zoom', 'Zoom blur', 2, 'amt'), C('lens', 'Lens bend', 3, 'k1'), C('swap', 'Channel swap', 4, 'amt')], { dur: 1000 }),
  P('pro-fluid-horizon', 'Fluid Horizon', 'A horizon of travelling water waves sweeps the frame; the surface flows along the travel direction, stretches with an anamorphic blur and warms into sunset tones.', ['liquid', 'water', 'cinematic'],
    [L('r_linear', { ang: 90, soft: 0.25, wav: 0.04, wfreq: 5 }), L('d_liquid', { amp: 0.11, vel: 0.9, wamp: 0.5, wfreq: 10, pers: 0.6, visc: 0.55 }), L('b_aniso', { len: 0.12, disc: 0.003 }), L('fx_lgg', { sh: '#3a2a8a', hi: '#ffb27a', con: 0.2 })],
    [C('soft', 'Horizon softness', 0, 'soft'), C('wave', 'Wave height', 1, 'wamp'), C('freq', 'Wave frequency', 1, 'wfreq'), C('amount', 'Liquid amount', 1, 'amp'), C('streak', 'Streak', 2, 'len'), C('sky', 'Sky tint', 3, 'hi')], { dur: 1600 }),
  P('pro-geometric-motion', 'Geometric Motion', 'A tilted checkerboard of squares grows while every tile of the old picture rotates and shrinks away; a hairline glow traces the edges.', ['geometric', 'tiles', 'grid'],
    [L('r_checker', { cols: 10, rows: 6, md: 1, shp: 1, sp: 0.6, soft: 0.25, rt: 15 }), L('d_tiles', { cols: 10, rows: 6, md: 1, sp: 0.6, mode: 0, rot: 120, sc: 0.4 }, { o: 1, n: 0 }), L('fx_edge', { c: '#ffffff', gain: 0.6, pw: 3 })],
    [C('cols', 'Columns', 0, 'cols', { also: [[1, 'cols']] }), C('rows', 'Rows', 0, 'rows', { also: [[1, 'rows']] }), C('order', 'Order', 0, 'md', { also: [[1, 'md']] }), C('rot', 'Tile rotation', 1, 'rot'), C('shrink', 'Shrink', 1, 'sc'), C('grid', 'Grid angle', 0, 'rt')], { dur: 1300 }),

  // ---------------------------------------------------------------- family starters
  P('pro-liquid-morph', 'Liquid Morph', 'One picture flows into the other through a thick, slow liquid; no hard edges, only a wide gradient-noise blend.', ['organic', 'liquid', 'morph'],
    [L('d_liquid', { amp: 0.18, vel: 0.8, dens: 1.6, visc: 0.7, turb: 0.3, tens: 0.5, wamp: 0.15, pers: 0.7 }), L('r_pnoise', { nt: 1, sc: 1.6, oct: 2, soft: 0.45, turb: 0.3, bias: 0.15 })],
    [C('amount', 'Liquid amount', 0, 'amp'), C('visc', 'Viscosity', 0, 'visc'), C('tension', 'Surface tension', 0, 'tens'), C('soft', 'Blend width', 1, 'soft')], { dur: 1800 }),
  P('pro-gooey-merge', 'Gooey Merge', 'Blobs of the next picture swell and merge with a sharp, glossy goo edge over a tense, viscous warp.', ['organic', 'goo', 'metaballs'],
    [L('r_meta', { cnt: 5, rad: 0.4, goo: 3, soft: 0.02, rough: 0.1, orb: 0.1 }), L('d_liquid', { amp: 0.08, visc: 0.8, tens: 0.8, turb: 0.2, wamp: 0.1 }), L('fx_edge', { c: '#ffffff', gain: 0.5, pw: 3 })],
    [C('blobs', 'Blobs', 0, 'cnt'), C('size', 'Blob size', 0, 'rad'), C('goo', 'Goo', 0, 'goo'), C('warp', 'Warp', 1, 'amp'), C('gloss', 'Edge gloss', 2, 'gain')], { dur: 1500 }),
  P('pro-whip-pan', 'Whip Pan', 'Both pictures whip sideways with overshoot behind a strong motion blur and a hint of RGB split.', ['cinematic', 'whip', 'camera'],
    [L('d_pan', { dist: 1.2, os: 0.4 }, { o: 1, n: 0, env: NONE, win: [0, 0.58] }), L('d_pan', { dist: 1.2, os: 0.4 }, { o: 0, n: -1, env: NONE, win: [0.42, 1], rev: true }), L('r_fade', { at: 0.5, soft: 0.1 }), L('b_dir', { len: 0.28 }), L('ch_rgb', { rx: 0.01, bx: -0.01 })],
    [C('dist', 'Pan distance', 0, 'dist', { also: [[1, 'dist']] }), C('over', 'Overshoot', 0, 'os', { also: [[1, 'os']] }), C('blur', 'Motion blur', 3, 'len'), C('split', 'RGB split', 4, 'rx')], { dur: 800 }),
  P('pro-lens-distortion', 'Lens Distortion', 'The frame bulges through a wide-angle lens with radial dispersion as the pictures cross-dissolve.', ['cinematic', 'lens', 'optical'],
    [L('d_barrel', { k1: 0.9, k2: 0.2 }), L('ch_rgb', { rx: 0.014, bx: -0.014, rad: 1 }), L('r_fade', { at: 0.5, soft: 0.6 })],
    [C('bend', 'Barrel', 0, 'k1'), C('edge', 'Edge curvature', 0, 'k2'), C('disp', 'Dispersion', 1, 'rx'), C('blend', 'Blend softness', 2, 'soft')], { dur: 1200 }),
  P('pro-focus-pull', 'Focus Pull', 'The picture defocuses away from a focus point, the pictures swap at the blurriest moment and focus pulls back in.', ['cinematic', 'blur', 'focus'],
    [L('b_focus', { foc: 0.02, r: 0.05, fo: 0.8, dep: 0.3 }), L('r_fade', { at: 0.5, soft: 0.7 }), L('fx_lgg', { con: 0.15, amt: 0.6 })],
    [C('radius', 'Max blur', 0, 'r'), C('sharp', 'Sharp radius', 0, 'foc'), C('depth', 'Depth influence', 0, 'dep'), C('blend', 'Blend softness', 1, 'soft')], { dur: 1200 }),
  P('pro-datamosh-blocks', 'Datamosh Blocks', 'Blocks of the old picture smear along the travel direction with quantised motion vectors, then give way to the new one.', ['digital', 'datamosh', 'glitch'],
    [L('r_cells', { cols: 22, rows: 12, md: 2, sp: 0.8, shp: 0, soft: 0.02 }), L('d_block', { bs: 40, amt: 0.16, steps: 10, den: 0.7, smear: 0.8 }), L('ch_rgb', { rx: 0.008, bx: -0.008 })],
    [C('cols', 'Block columns', 0, 'cols'), C('jump', 'Smear length', 1, 'amt'), C('den', 'Density', 1, 'den'), C('align', 'Align with travel', 1, 'smear')], { dur: 1000 }),
  P('pro-checkerboard', 'Checkerboard', 'Two phases of a checkerboard flip in turn, each tile opening as a clean block.', ['geometric', 'checker', 'grid'],
    [L('r_checker', { cols: 8, rows: 5, md: 0, shp: 0, sp: 0.5, soft: 0.1 }), L('fx_edge', { c: '#ffffff', gain: 0.35, pw: 3 })],
    [C('cols', 'Columns', 0, 'cols'), C('rows', 'Rows', 0, 'rows'), C('order', 'Order', 0, 'md'), C('shape', 'Tile reveal', 0, 'shp'), C('stagger', 'Stagger', 0, 'sp')], { dur: 1000 }),
  P('pro-rotating-tiles', 'Rotating Tiles', 'Every tile of the old picture rotates on a diagonal wave while a round window of the next picture grows inside each cell.', ['geometric', 'tiles', 'rotation'],
    [L('r_cells', { cols: 10, rows: 6, md: 3, sp: 0.6, shp: 2, soft: 0.25 }), L('d_tiles', { cols: 10, rows: 6, md: 3, sp: 0.6, mode: 0, rot: 120, sc: 0 }, { o: 1, n: 0 })],
    [C('cols', 'Columns', 0, 'cols', { also: [[1, 'cols']] }), C('rows', 'Rows', 0, 'rows', { also: [[1, 'rows']] }), C('shape', 'Cell shape', 0, 'shp'), C('rot', 'Rotation', 1, 'rot'), C('soft', 'Softness', 0, 'soft')], { dur: 1300 }),
  P('pro-paper-tear', 'Paper Tear', 'A ragged, fibrous tear runs across the frame with a soft shadow along the torn edge and a little paper grain.', ['texture', 'paper', 'tear'],
    [L('r_tear', { rough: 0.45, sc: 8, fib: 0.6 }), L('fx_edge', { c: '#ffffff', gain: -0.6, pw: 2 }), L('fx_grain', { amt: 0.08, sz: 2 })],
    [C('rough', 'Roughness', 0, 'rough'), C('scale', 'Tear scale', 0, 'sc'), C('fibre', 'Fibre detail', 0, 'fib'), C('shadow', 'Shadow', 1, 'gain'), C('grain', 'Grain', 2, 'amt')], { dur: 1100 }),
  P('pro-laser-scan', 'Laser Scan', 'A red laser line scans across the frame, jittering slightly; the next picture appears behind it with a faint colour split.', ['light', 'laser', 'scan'],
    [L('r_linear', { soft: 0.015 }), L('fx_laser', { cl: '#ff4d6d', wd: 0.2, glow: 0.08, jit: 0.4 }), L('ch_rgb', { rx: 0.004, bx: -0.004 })],
    [C('width', 'Line width', 1, 'wd'), C('glow', 'Glow', 1, 'glow'), C('colour', 'Laser colour', 1, 'cl'), C('jitter', 'Jitter', 1, 'jit')], { dur: 1000 }),
  P('pro-smoke-reveal', 'Smoke Reveal', 'Billowing simplex smoke drifts across and reveals the next picture, tinted ash-grey in the middle of the move.', ['organic', 'smoke', 'fluid'],
    [L('r_pnoise', { nt: 2, md: 2, sc: 2.2, oct: 4, soft: 0.3, turb: 0.7, bias: 0.3 }), L('d_turb', { amp: 0.07, sc: 2.2, curl: 0.8, evo: 0.8 }), L('fx_tint', { c: '#8d8f96', amt: 0.35 })],
    [C('scale', 'Smoke scale', 0, 'sc'), C('soft', 'Softness', 0, 'soft'), C('curl', 'Swirl', 1, 'curl'), C('tint', 'Tint', 2, 'amt')], { dur: 1700 }),
];

export const PRO_PRESET_MAP = Object.fromEntries(PRO_PRESETS.map((p) => [p.id, p]));
