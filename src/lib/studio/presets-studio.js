/*
 * MotionForge Studio presets.
 *
 * Same shape as ../transitions/presets.js (id, name, cat, dur, dir, desc, tags, layers, ctl) plus two optional fields:
 *   tracks   keyframes, as the studio stores them (layer ids are 'l0', 'l1' ... in layer order)
 *   studio   true; the editor builds these through studioPresetConfig (see ../transitions/index.ts)
 *
 * Layers are raw configs: parameters left out take the module's defaults. `ctl` lists the handful of controls Quick mode shows;
 * `layer` is an index into `layers`, `also` mirrors the value onto further layers (paired masks and warps share grid and seed).
 */

export const STUDIO_CATEGORY = { id: 'studio', label: 'Studio' };

const L = (m, p = {}, x = {}) => ({ m, p, ...x });
const C = (id, label, layer, param, x = {}) => ({ id, label, layer, param, ...x });
const K = (l, k, keys, x = {}) => ({ l, k, keys: keys.map(([t, v, e]) => (e ? { t, v, e: { t: e } } : { t, v })), ...x });
const P = (id, name, desc, tags, layers, ctl, x = {}) => ({ id, name, cat: 'studio', desc, tags, layers, ctl, studio: true, ...x });

export const STUDIO_PRESETS = [
  P('st-star-iris', 'Star iris', 'A five-point star opens from the centre, spinning as it grows, with a soft edge glow.', ['shape', 'iris', 'star', 'keyframes'],
    [L('r_sdf', { shp: 4, pts: 5, inr: 0.42, soft: 0.07, rt: 0 }), L('fx_edge', { c: '#ffe9b8', pw: 2.2, gain: 1 })],
    [C('pts', 'Points', 0, 'pts'), C('depth', 'Star depth', 0, 'inr'), C('soft', 'Edge softness', 0, 'soft'), C('glow', 'Edge glow', 1, 'gain')],
    { dur: 1100, tracks: [K('l0', 'rt', [[0, 0], [1, 72, 'cubicOut']])] }),
  P('st-ring-bloom', 'Ring bloom', 'A thin ring opens from the middle and thickens until it fills the frame; a second circle joins it as a union.', ['shape', 'ring', 'mask-stack'],
    [L('r_sdf', { shp: 5, inr: 0.35, soft: 0.05 }), L('r_sdf', { shp: 0, soft: 0.12 }, { bl: 'max', win: [0.35, 1] }), L('fx_flash', { gain: 0.5, edge: 1 })],
    [C('ring', 'Ring radius', 0, 'inr'), C('soft', 'Softness', 0, 'soft', { also: [[1, 'soft']] }), C('flash', 'Flash', 2, 'gain')], { dur: 1200 }),
  P('st-capsule-sweep', 'Capsule sweep', 'A stretched capsule sweeps in at an angle, rotating a little as it goes.', ['shape', 'capsule', 'keyframes'],
    [L('r_sdf', { shp: 6, ar: 2.6, rt: -20, soft: 0.1, c: [0.2, 0.5] }), L('d_stretch', { amt: 0.35, loc: 0.6 })],
    [C('len', 'Length', 0, 'ar'), C('soft', 'Softness', 0, 'soft'), C('stretch', 'Smear', 1, 'amt'), C('round', 'Smear reach', 1, 'loc', { adv: true })],
    { dur: 1000, tracks: [K('l0', 'rt', [[0, -35], [1, 15, 'quadInOut']])] }),
  P('st-tile-stars', 'Tiled stars', 'A grid of stars, each opening on its own schedule until they merge into the next picture.', ['shape', 'grid', 'star'],
    [L('r_sdf', { shp: 4, rep: 6, sp: 0.55, soft: 0.1, pts: 5, rt: 18 })],
    [C('tiles', 'Tiles per side', 0, 'rep'), C('stagger', 'Stagger', 0, 'sp'), C('pts', 'Points', 0, 'pts'), C('rot', 'Rotation', 0, 'rt', { adv: true })], { dur: 1300 }),
  P('st-mask-stack', 'Circle minus box', 'Two shape masks combined: a growing circle with a box cut out of it, so the old picture survives as a frame.', ['shape', 'mask-stack', 'subtract'],
    [L('r_sdf', { shp: 0, soft: 0.1 }), L('r_sdf', { shp: 2, rnd: 0.6, soft: 0.1, c: [0.5, 0.5] }, { bl: 'sub', str: 0.9, win: [0, 0.7] })],
    [C('soft', 'Softness', 0, 'soft', { also: [[1, 'soft']] }), C('round', 'Box rounding', 1, 'rnd'), C('cut', 'Cut-out strength', 1, '@str')], { dur: 1300 }),
  P('st-triangle-shatter', 'Triangle shatter', 'Every grid cell splits into two triangles that tumble away and fall; the next picture fills in behind.', ['fragment', 'triangles', 'shatter'],
    [L('r_tris', { cols: 14, rows: 8, md: 1, sp: 0.6 }), L('d_triangles', { cols: 14, rows: 8, md: 1, sp: 0.6, dist: 0.55, rotd: 110, gr: 0.4 }, { tgt: 'out' })],
    [C('cols', 'Columns', 0, 'cols', { also: [[1, 'cols']] }), C('rows', 'Rows', 0, 'rows', { also: [[1, 'rows']] }), C('order', 'Order', 0, 'md', { also: [[1, 'md']] }), C('dist', 'Scatter', 1, 'dist'), C('seed', 'Seed', 0, 'sd', { adv: true, also: [[1, 'sd']] })], { dur: 1400 }),
  P('st-voronoi-shards', 'Voronoi shards', 'The picture cracks into irregular shards that fly outward while the next picture shows through.', ['fragment', 'shards', 'voronoi'],
    [L('r_voronoi', { sc: 6, md: 0, soft: 0.08, jit: 1 }), L('d_shards', { sc: 6, jit: 1, sp: 0.6, dist: 0.5, rotd: 90, gr: 0.35 }, { tgt: 'out' }), L('fx_flash', { gain: 0.35, edge: 1 })],
    [C('scale', 'Shard size', 0, 'sc', { also: [[1, 'sc']] }), C('irr', 'Irregularity', 0, 'jit', { also: [[1, 'jit']] }), C('dist', 'Scatter', 1, 'dist'), C('grav', 'Gravity', 1, 'gr'), C('seed', 'Seed', 0, 'sd', { adv: true, also: [[1, 'sd']] })], { dur: 1400 }),
  P('st-planet-wrap', 'Little planet', 'The outgoing picture wraps into a small planet as the next one opens from the middle.', ['warp', 'polar', 'keyframes'],
    [L('d_polar', { md: 0, amt: 1, zoom: 1, spin: 0.35 }, { env: { t: 'bell', pk: 0.5, pw: 1 } }), L('r_radial', { soft: 0.2, rough: 0.1 }), L('fx_edge', { c: '#9fd8ff', gain: 0.8 })],
    [C('amt', 'Wrap amount', 0, 'amt'), C('spin', 'Spin', 0, 'spin'), C('rep', 'Repeats', 0, 'rep', { adv: true }), C('soft', 'Edge softness', 1, 'soft')],
    { dur: 1500, tracks: [K('l0', 'zoom', [[0, 1.4], [0.5, 0.8, 'sineInOut'], [1, 1.4]])] }),
  P('st-tunnel-dive', 'Tunnel dive', 'The picture pulls into a tunnel and you fly through it into the next picture.', ['warp', 'polar', 'tunnel'],
    [L('d_polar', { md: 1, amt: 1, zoom: 1.1, spin: 0.6 }, { env: { t: 'bell', pk: 0.5, pw: 1.2 } }), L('r_radial', { soft: 0.25, inv: 1 }), L('b_zoom', { amt: 0.2 })],
    [C('amt', 'Tunnel amount', 0, 'amt'), C('spin', 'Fly speed', 0, 'spin'), C('blur', 'Zoom blur', 2, 'amt')], { dur: 1400 }),
  P('st-advect-smear', 'Flow smear', 'Pixels are pushed through a curl-noise field several times, smearing the picture like wet paint.', ['warp', 'flow', 'advect'],
    [L('d_advect', { ft: 6, amt: 0.28, steps: 5, sc: 2.6 }), L('r_noise', { sc: 2.4, soft: 0.2, bias: 0.35 })],
    [C('amt', 'Smear amount', 0, 'amt'), C('steps', 'Steps', 0, 'steps'), C('scale', 'Field scale', 0, 'sc'), C('soft', 'Edge softness', 1, 'soft'), C('seed', 'Seed', 1, 'sd', { adv: true })], { dur: 1500 }),
  P('st-vortex-advect', 'Vortex pull', 'The picture is dragged around a vortex while a radial mask opens from the same point.', ['warp', 'vortex', 'advect', 'keyframes'],
    [L('d_advect', { ft: 4, amt: 0.3, steps: 5, sc: 3 }), L('r_radial', { soft: 0.22, rough: 0.12 })],
    [C('amt', 'Pull', 0, 'amt'), C('soft', 'Edge softness', 1, 'soft'), C('rough', 'Edge roughness', 1, 'rough')],
    { dur: 1400, tracks: [K('l0', '@str', [[0, 0], [0.5, 1.4, 'sineOut'], [1, 0]])] }),
  P('st-kaleido-iris', 'Kaleido iris', 'A kaleidoscope folds the picture while a polygon iris opens; the fold count animates.', ['warp', 'kaleidoscope', 'iris', 'keyframes'],
    [L('d_kaleido', { n: 6, zoom: 1.1, spin: 0.3 }, { env: { t: 'bell', pk: 0.5, pw: 1 } }), L('r_polygon', { n: 6, soft: 0.1, rnd: 0.2 })],
    [C('segments', 'Segments', 0, 'n'), C('spin', 'Spin', 0, 'spin'), C('sides', 'Iris sides', 1, 'n'), C('soft', 'Softness', 1, 'soft')],
    { dur: 1300, tracks: [K('l1', 'rt', [[0, 0], [1, 60, 'cubicOut']])] }),
  P('st-halftone-dots', 'Halftone press', 'Dots swell across the frame as the picture turns to printed halftone and back.', ['print', 'dots', 'halftone'],
    [L('r_dots', { n: 26, ang: 20, bias: 0.55, soft: 0.14 }), L('fx_halftone', { cells: 70, ang: 20, amt: 1 })],
    [C('dots', 'Dot count', 0, 'n'), C('angle', 'Screen angle', 0, 'ang', { also: [[1, 'ang']] }), C('print', 'Print strength', 1, '@str')], { dur: 1200 }),
  P('st-duotone-ink', 'Duotone ink', 'Ink creeps in from a point; both pictures are pushed into two colours at the midpoint.', ['ink', 'colour', 'keyframes'],
    [L('r_ink', { sc: 2.4, wrp: 0.65, bias: 0.55, soft: 0.1, c: [0.3, 0.6] }), L('fx_duotone', { c1: '#1b1464', c2: '#ffb36b', con: 1.1 })],
    [C('scale', 'Ink scale', 0, 'sc'), C('warp', 'Swirl', 0, 'wrp'), C('pull', 'Pull toward origin', 0, 'bias'), C('shadow', 'Shadow colour', 1, 'c1'), C('light', 'Highlight colour', 1, 'c2')],
    { dur: 1500, tracks: [K('l1', 'amt', [[0, 0], [0.5, 1, 'sineInOut'], [1, 0]])] }),
  P('st-radar-rings', 'Radar rings', 'Concentric rings open one after another, each with a bright leading edge.', ['rings', 'radar'],
    [L('r_rings', { n: 10, md: 0, sp: 0.65, soft: 0.05 }), L('fx_edge', { c: '#8fffd2', gain: 1.1, pw: 2.5 })],
    [C('rings', 'Rings', 0, 'n'), C('order', 'Order', 0, 'md'), C('stagger', 'Stagger', 0, 'sp'), C('glow', 'Glow', 1, 'gain')], { dur: 1300 }),
  P('st-melt-gradmap', 'Melt to gradient', 'The picture drips away in columns and is recoloured through a three-stop gradient on the way.', ['fragment', 'melt', 'colour', 'keyframes'],
    [L('d_melt', { n: 48, len: 0.7, vr: 0.7 }, { tgt: 'out' }), L('r_gradient', { shp: 0, ang: 90, soft: 0.25 }), L('fx_gradmap', { c1: '#0b132b', c2: '#e63946', c3: '#f1faee' })],
    [C('cols', 'Columns', 0, 'n'), C('len', 'Drip length', 0, 'len'), C('soft', 'Edge softness', 1, 'soft'), C('map', 'Gradient strength', 2, '@str')],
    { dur: 1500, tracks: [K('l2', 'amt', [[0, 0], [0.5, 1, 'quadOut'], [1, 0]])] }),
  P('st-hex-glitch', 'Hex glitch', 'A honeycomb opens cell by cell with a glitch tear and RGB split that fade out.', ['digital', 'hex', 'glitch'],
    [L('r_hex', { sc: 8, md: 0, sp: 0.6, soft: 0.2 }), L('d_glitch', { amt: 0.08, bands: 32 }), L('c_split', { amt: 0.014 })],
    [C('cells', 'Cell size', 0, 'sc'), C('order', 'Order', 0, 'md'), C('tear', 'Glitch', 1, 'amt'), C('split', 'RGB split', 2, 'amt')], { dur: 1100 }),
  P('st-luma-poster', 'Luma poster', 'Dark areas of the pictures switch first while the colours are posterised mid-transition.', ['luma', 'colour'],
    [L('r_luma', { src: 2, ord: 0, con: 1.3, soft: 0.16 }), L('fx_posterize', { lv: 4, amt: 1 })],
    [C('order', 'First to change', 0, 'ord'), C('contrast', 'Contrast', 0, 'con'), C('soft', 'Softness', 0, 'soft'), C('levels', 'Colour levels', 1, 'lv')], { dur: 1200 }),
];

export const STUDIO_PRESET_MAP = Object.fromEntries(STUDIO_PRESETS.map((p) => [p.id, p]));
