/*
 * Transition presets (editor-side registry).
 *
 * A preset is plain data: layers (effect modules + parameters + timing) and the named controls it exposes. Applying a preset
 * writes a fully resolved config into the project (`project.tx`), so exports never need this file.
 *
 * Layer fields: m module · p params · o/n outgoing/incoming influence (distort, blur) · tgt (colour layers: out|in|both|result)
 * str strength · win [start,end] window of the transition · shape curve · env envelope {t:bell|rise|fall|none, pk, pw} · bl blend
 */

export const CATEGORIES = [
  { id: 'liquid', label: 'Liquid' }, { id: 'wave', label: 'Wave' }, { id: 'warp', label: 'Warp' }, { id: 'digital', label: 'Digital' },
  { id: 'shatter', label: 'Shatter' }, { id: 'zoom', label: 'Zoom' }, { id: 'organic', label: 'Organic' }, { id: 'slices', label: 'Slices' },
  { id: 'light', label: 'Light' }, { id: 'smoke', label: 'Smoke & ink' },
];

const L = (m, p = {}, o = {}) => ({ m, p, ...o });
const bell = (pk = 0.5, pw = 1) => ({ t: 'bell', pk, pw });
const OUT = { o: 1, n: 0 }, IN = { o: 0, n: 1 }, BOTH = { o: 1, n: 1 };
/** Named control: bind to layer[layer].p[param]. */
const C = (id, label, layer, param, extra = {}) => ({ id, label, layer, param, ...extra });

export const PRESETS = [
  // ---------------------------------------------------------------- liquid
  { id: 'liquid-flow', name: 'Liquid Flow', cat: 'liquid', dur: 1300, desc: 'Both images warp like fluid as a noisy front pushes the new one in.', tags: ['fluid', 'organic', 'smooth'],
    layers: [L('d_flow', { amp: 0.09, sc: 2.2, visc: 0.35, turb: 0.6, drift: 1, flow: 0.25 }, { ...BOTH, env: bell(0.5) }), L('r_noise', { sc: 2.2, soft: 0.2, bias: 0.45, wrp: 0.5 }, { win: [0.08, 0.92] })],
    ctl: [C('amp', 'Deformation', 0, 'amp'), C('visc', 'Viscosity', 0, 'visc'), C('turb', 'Turbulence', 0, 'turb'), C('flow', 'Flow strength', 0, 'flow'), C('sc', 'Fluid scale', 0, 'sc', { adv: true }), C('soft', 'Front softness', 1, 'soft'), C('bias', 'Directional bias', 1, 'bias', { adv: true })] },
  { id: 'liquid-melt', name: 'Melt', cat: 'liquid', dur: 1500, dir: 'down', desc: 'The old image sags and drips away from the top.', tags: ['drip', 'gravity'],
    layers: [L('d_stretch', { amt: 1.1, loc: 0.45 }, { ...OUT, env: bell(0.6) }), L('d_flow', { amp: 0.04, sc: 3, visc: 0.6, turb: 0.3, drift: 0.6, flow: 0.4 }, { ...OUT, env: bell(0.5) }), L('r_linear', { soft: 0.3, wav: 0.07, wfreq: 5, wspd: 0.6 }, { win: [0.05, 0.95] })],
    ctl: [C('sag', 'Sag amount', 0, 'amt'), C('wave', 'Edge drip', 2, 'wav'), C('soft', 'Edge softness', 2, 'soft'), C('wob', 'Wobble', 1, 'amp'), C('visc', 'Viscosity', 1, 'visc', { adv: true })] },
  { id: 'water-displace', name: 'Water Displacement', cat: 'liquid', dur: 1300, desc: 'Ripples spread from the centre and refract both images.', tags: ['ripple', 'water', 'refraction'],
    layers: [L('d_ripple', { amp: 0.035, freq: 16, spd: 1, dec: 1.4 }, { ...BOTH, env: bell(0.45) }), L('d_wave', { amp: 0.012, freq: 9, ang: 90, spd: 1.5, loc: 1 }, { ...BOTH, env: bell(0.5) }), L('r_radial', { soft: 0.3, rough: 0.15, rsc: 5 }, { win: [0.05, 0.95] })],
    ctl: [C('amp', 'Ripple strength', 0, 'amp'), C('freq', 'Ripple frequency', 0, 'freq'), C('dec', 'Ripple decay', 0, 'dec', { adv: true }), C('wave', 'Surface wave', 1, 'amp'), C('soft', 'Reveal softness', 2, 'soft'), C('c', 'Origin', 0, 'c')] },
  { id: 'gooey', name: 'Gooey', cat: 'liquid', dur: 1100, desc: 'Blobs merge like metaballs and swallow the old image.', tags: ['blobs', 'metaball'],
    layers: [L('d_flow', { amp: 0.03, sc: 3.5, visc: 0.8, turb: 0.2, drift: 1, flow: 0 }, { ...BOTH, env: bell(0.5) }), L('r_noise', { sc: 3.6, g: 0.4, soft: 0.04, bias: 0.2, wrp: 0.2 }, { win: [0.05, 0.95] })],
    ctl: [C('sc', 'Blob size', 1, 'sc'), C('edge', 'Edge sharpness', 1, 'soft'), C('wob', 'Wobble', 0, 'amp'), C('bias', 'Directional bias', 1, 'bias', { adv: true })] },

  // ---------------------------------------------------------------- wave
  { id: 'wave-sweep', name: 'Wave Sweep', cat: 'wave', dur: 1100, desc: 'A wave packet rides the front as a wavy edge wipes across.', tags: ['wave', 'wipe'],
    layers: [L('d_wave', { amp: 0.04, freq: 6, ang: 90, spd: 1.2, loc: 0.8 }, { ...BOTH, env: bell(0.5) }), L('r_linear', { soft: 0.14, wav: 0.06, wfreq: 5, wspd: 1.2 }, { win: [0.04, 0.96] })],
    ctl: [C('amp', 'Wave height', 0, 'amp'), C('freq', 'Wave frequency', 0, 'freq'), C('loc', 'Focus at front', 0, 'loc'), C('edge', 'Edge wave', 1, 'wav'), C('soft', 'Edge softness', 1, 'soft')] },
  { id: 'radial-wave', name: 'Radial Wave', cat: 'wave', dur: 1200, desc: 'Concentric rings expand and reveal the next image.', tags: ['rings', 'shockwave'],
    layers: [L('d_ripple', { amp: 0.045, freq: 12, spd: 1, dec: 1.8 }, { ...BOTH, env: bell(0.5) }), L('r_radial', { soft: 0.1, rough: 0, rsc: 4 }, { win: [0, 1] })],
    ctl: [C('amp', 'Ring strength', 0, 'amp'), C('freq', 'Ring frequency', 0, 'freq'), C('spd', 'Ring speed', 0, 'spd', { adv: true }), C('soft', 'Reveal softness', 1, 'soft'), C('c', 'Origin', 0, 'c')] },
  { id: 'interference', name: 'Interference', cat: 'wave', dur: 1300, desc: 'Two ripple sources overlap into interference patterns.', tags: ['ripples', 'two-source'],
    layers: [L('d_ripple', { c: [0.3, 0.5], amp: 0.03, freq: 14, spd: 1, dec: 1.5 }, { ...BOTH, env: bell(0.5) }), L('d_ripple', { c: [0.7, 0.5], amp: 0.03, freq: 14, spd: 1, dec: 1.5 }, { ...BOTH, env: bell(0.5) }), L('r_radial', { soft: 0.25, rough: 0.2, rsc: 4 }, {})],
    ctl: [C('amp', 'Strength A', 0, 'amp'), C('amp2', 'Strength B', 1, 'amp'), C('freq', 'Frequency A', 0, 'freq'), C('freq2', 'Frequency B', 1, 'freq'), C('ca', 'Source A', 0, 'c'), C('cb', 'Source B', 1, 'c')] },
  { id: 'spiral-wave', name: 'Spiral Wave', cat: 'wave', dur: 1400, desc: 'A rotating sweep with a spiralling distortion.', tags: ['spiral', 'rotate'],
    layers: [L('d_swirl', { ang: 140, rad: 0.9, fo: 1, mode: 1 }, { ...BOTH, env: bell(0.5) }), L('r_angular', { st: 90, soft: 0.08, cw: 1, fol: 1 }, {})],
    ctl: [C('ang', 'Spiral twist', 0, 'ang'), C('rad', 'Spiral radius', 0, 'rad'), C('soft', 'Sweep softness', 1, 'soft'), C('st', 'Start angle', 1, 'st'), C('c', 'Center', 1, 'c')] },

  // ---------------------------------------------------------------- warp
  { id: 'vortex', name: 'Vortex', cat: 'warp', dur: 1400, desc: 'The image is sucked into a swirling vortex.', tags: ['swirl', 'twist'],
    layers: [L('d_swirl', { ang: 280, rad: 0.75, fo: 1.4, mode: 0 }, { ...OUT, env: bell(0.7) }), L('d_swirl', { ang: -200, rad: 0.75, fo: 1.4, mode: 0 }, { ...IN, env: bell(0.3) }), L('r_radial', { soft: 0.35, rough: 0.1, rsc: 4 }, { win: [0.2, 0.9] })],
    ctl: [C('ang', 'Outgoing twist', 0, 'ang'), C('ang2', 'Incoming twist', 1, 'ang'), C('rad', 'Vortex radius', 0, 'rad'), C('fo', 'Falloff', 0, 'fo', { adv: true }), C('soft', 'Reveal softness', 2, 'soft'), C('c', 'Center', 0, 'c')] },
  { id: 'lens-warp', name: 'Lens Warp', cat: 'warp', dur: 1200, desc: 'A glass lens bulges over the frame and carries the new image in.', tags: ['lens', 'refraction', 'glass'],
    layers: [L('d_lens', { rad: 0.65, ior: 1.1 }, { ...BOTH, env: bell(0.5) }), L('d_radial', { amt: 0.18, rad: 0.9, fo: 1, mode: 1 }, { ...BOTH, env: bell(0.5) }), L('r_radial', { soft: 0.3, rough: 0, rsc: 4 }, {})],
    ctl: [C('ior', 'Lens strength', 0, 'ior'), C('rad', 'Lens radius', 0, 'rad'), C('bulge', 'Bulge', 1, 'amt'), C('soft', 'Reveal softness', 2, 'soft'), C('c', 'Lens center', 0, 'c')] },
  { id: 'perspective-pull', name: 'Perspective Pull', cat: 'warp', dur: 1200, desc: 'The old frame tilts away in perspective as the new one arrives.', tags: ['3d', 'tilt', 'perspective'],
    layers: [L('d_persp', { k: 0.9, cen: 0 }, { ...OUT, env: { t: 'rise', pk: 0.5, pw: 1.2 } }), L('d_stretch', { amt: 0.35, loc: 0.6 }, { ...OUT, env: bell(0.6) }), L('r_linear', { soft: 0.12, wav: 0, wfreq: 6, wspd: 1 }, { win: [0.1, 0.9] })],
    ctl: [C('k', 'Perspective', 0, 'k'), C('cen', 'Pivot', 0, 'cen', { adv: true }), C('stretch', 'Stretch', 1, 'amt'), C('soft', 'Edge softness', 2, 'soft')] },
  { id: 'fold', name: 'Fold', cat: 'warp', dur: 1100, desc: 'The old image creases into a V and folds away.', tags: ['fold', 'crease'],
    layers: [L('d_bend', { bend: 0.9, fold: 1, loc: 0.4 }, { ...OUT, env: bell(0.5) }), L('r_linear', { soft: 0.05, wav: 0, wfreq: 6, wspd: 1 }, { win: [0.05, 0.95] }), L('fx_edge', { c: '#ffffff', pw: 3, gain: 0.5 }, { str: 1, env: bell(0.5) })],
    ctl: [C('bend', 'Fold depth', 0, 'bend'), C('loc', 'Fold focus', 0, 'loc'), C('soft', 'Edge softness', 1, 'soft'), C('glow', 'Crease highlight', 2, 'gain')] },
  { id: 'tunnel-warp', name: 'Tunnel Warp', cat: 'warp', dur: 1200, desc: 'A rushing tunnel zoom with radial blur.', tags: ['tunnel', 'speed', 'radial blur'],
    layers: [L('d_radial', { amt: 0.9, rad: 1, fo: 1.2, mode: 1 }, { ...OUT, env: { t: 'rise', pk: 0.5, pw: 1 } }), L('d_radial', { amt: -0.9, rad: 1, fo: 1.2, mode: 1 }, { ...IN, env: { t: 'fall', pk: 0.5, pw: 1 } }), L('b_zoom', { amt: 0.18 }, { ...BOTH, env: bell(0.5) }), L('r_radial', { soft: 0.3, rough: 0, rsc: 4 }, { win: [0.25, 0.75] })],
    ctl: [C('amt', 'Warp amount', 0, 'amt'), C('amt2', 'Arrival warp', 1, 'amt'), C('blur', 'Radial blur', 2, 'amt'), C('soft', 'Reveal softness', 3, 'soft'), C('c', 'Center', 2, 'c')] },

  // ---------------------------------------------------------------- digital
  { id: 'pixel-dissolve', name: 'Pixel Dissolve', cat: 'digital', dur: 1100, desc: 'Both images pixelate while pixels swap at random.', tags: ['pixel', '8-bit'],
    layers: [L('d_pixel', { px: 56, jit: 0 }, { ...BOTH, env: bell(0.5) }), L('r_dissolve', { px: 14, soft: 0.04, bias: 0.15 }, { win: [0.2, 0.8] })],
    ctl: [C('px', 'Max pixel size', 0, 'px'), C('jit', 'Pixel jitter', 0, 'jit', { adv: true }), C('blk', 'Dissolve block', 1, 'px'), C('bias', 'Directional bias', 1, 'bias')] },
  { id: 'digital-glitch', name: 'Digital Glitch', cat: 'digital', dur: 900, desc: 'Torn bands, channel split and scanlines, then a hard cut.', tags: ['glitch', 'rgb', 'broken'],
    layers: [L('d_glitch', { bands: 26, amt: 0.1, steps: 11, den: 0.5, vert: 0, blk: 1 }, { ...BOTH, env: bell(0.5) }), L('c_split', { amt: 0.02, ang: 0, rad: 0 }, { env: bell(0.5) }), L('fx_scan', { lines: 220, amt: 0.3, roll: 1, flk: 0.2 }, { tgt: 'result', env: bell(0.5) }), L('r_fade', { at: 0.5, soft: 0.02 }, {})],
    ctl: [C('bands', 'Band count', 0, 'bands'), C('amt', 'Tear distance', 0, 'amt'), C('steps', 'Glitch steps', 0, 'steps'), C('den', 'Density', 0, 'den'), C('split', 'RGB split', 1, 'amt'), C('scan', 'Scanlines', 2, 'amt'), C('at', 'Cut moment', 3, 'at', { adv: true })] },
  { id: 'rgb-split', name: 'RGB Split', cat: 'digital', dur: 1000, desc: 'Colour channels peel apart as a wipe passes.', tags: ['chromatic', 'aberration'],
    layers: [L('c_split', { amt: 0.03, ang: 0, rad: 0 }, { env: bell(0.5) }), L('r_linear', { soft: 0.2, wav: 0, wfreq: 6, wspd: 1 }, { win: [0.08, 0.92] }), L('b_dir', { len: 0.04, ang: 0 }, { ...BOTH, env: bell(0.5) })],
    ctl: [C('amt', 'Split distance', 0, 'amt'), C('rad', 'Radial split', 0, 'rad'), C('blur', 'Motion blur', 2, 'len'), C('soft', 'Wipe softness', 1, 'soft'), C('ang', 'Split angle', 0, 'ang', { adv: true })] },
  { id: 'data-corrupt', name: 'Data Corruption', cat: 'digital', dur: 1000, desc: 'Blocks flip, invert and re-colour before the new image locks in.', tags: ['corrupt', 'blocks'],
    layers: [L('d_glitch', { bands: 18, amt: 0.18, steps: 8, den: 0.55, vert: 0, blk: 1 }, { ...BOTH, env: bell(0.5) }), L('fx_grade', { hu: 90, sat: 0.6, con: 0.4, bri: 0, ex: 0, inv: 0.6 }, { tgt: 'result', env: { t: 'bell', pk: 0.5, pw: 3 } }), L('r_cells', { cols: 16, rows: 9, md: 0, sp: 0.8, shp: 0, soft: 0, sd: 3 }, { win: [0.15, 0.85] })],
    ctl: [C('amt', 'Corruption', 0, 'amt'), C('den', 'Density', 0, 'den'), C('inv', 'Inversion', 1, 'inv'), C('hu', 'Hue shift', 1, 'hu'), C('cols', 'Block columns', 2, 'cols'), C('rows', 'Block rows', 2, 'rows')] },
  { id: 'scanline-reveal', name: 'Scanline Reveal', cat: 'digital', dur: 1200, desc: 'Fine scanlines draw in the new image row by row.', tags: ['crt', 'scan', 'lines'],
    layers: [L('r_strips', { n: 90, md: 0, sp: 0.85, soft: 0.2, ang: 0, wipe: 0 }, {}), L('fx_scan', { lines: 200, amt: 0.35, roll: 0, flk: 0.1 }, { tgt: 'result', env: bell(0.5) }), L('c_split', { amt: 0.006, ang: 0, rad: 0 }, { env: bell(0.5) })],
    ctl: [C('n', 'Line count', 0, 'n'), C('sp', 'Stagger', 0, 'sp'), C('soft', 'Softness', 0, 'soft'), C('dark', 'Scanline darkness', 1, 'amt'), C('split', 'RGB split', 2, 'amt')] },

  // ---------------------------------------------------------------- shatter
  { id: 'glass-shatter', name: 'Glass Shatter', cat: 'shatter', dur: 1300, desc: 'The old image breaks into shards that tumble away.', tags: ['shards', 'break'],
    layers: [L('d_cells', { cols: 16, rows: 10, md: 1, sp: 0.55, dist: 0.5, rotd: 70, gr: 0.5, sd: 5 }, { ...OUT }), L('r_cells', { cols: 16, rows: 10, md: 1, sp: 0.55, shp: 0, soft: 0.06, sd: 5 }, {}), L('fx_edge', { c: '#cfeaff', pw: 2, gain: 0.35 }, { env: bell(0.5) })],
    ctl: [C('cols', 'Columns', 0, 'cols', { also: [[1, 'cols']] }), C('rows', 'Rows', 0, 'rows', { also: [[1, 'rows']] }), C('dist', 'Scatter distance', 0, 'dist'), C('rotd', 'Tumble', 0, 'rotd'), C('gr', 'Gravity', 0, 'gr'), C('sp', 'Stagger', 0, 'sp', { also: [[1, 'sp']] }), C('md', 'Order', 0, 'md', { also: [[1, 'md']] }), C('sd', 'Seed', 0, 'sd', { also: [[1, 'sd']], adv: true })] },
  { id: 'mosaic', name: 'Mosaic', cat: 'shatter', dur: 1200, desc: 'Round tiles grow from random points to form the new image.', tags: ['tiles', 'dots'],
    layers: [L('r_cells', { cols: 18, rows: 10, md: 0, sp: 0.75, shp: 2, soft: 0.35, sd: 2 }, {}), L('d_cells', { cols: 18, rows: 10, md: 0, sp: 0.75, dist: 0.06, rotd: 20, gr: 0, sd: 2 }, { ...BOTH })],
    ctl: [C('cols', 'Columns', 0, 'cols', { also: [[1, 'cols']] }), C('rows', 'Rows', 0, 'rows', { also: [[1, 'rows']] }), C('shp', 'Tile shape', 0, 'shp'), C('soft', 'Softness', 0, 'soft'), C('md', 'Order', 0, 'md', { also: [[1, 'md']] }), C('sp', 'Stagger', 0, 'sp', { also: [[1, 'sp']] })] },
  { id: 'tile-collapse', name: 'Tile Collapse', cat: 'shatter', dur: 1300, desc: 'Tiles fall away from the top down under gravity.', tags: ['fall', 'gravity'],
    layers: [L('d_cells', { cols: 10, rows: 6, md: 2, sp: 0.6, dist: 0.05, rotd: 25, gr: 1.4, sd: 8 }, { ...OUT }), L('r_cells', { cols: 10, rows: 6, md: 2, sp: 0.6, shp: 0, soft: 0, sd: 8 }, {})],
    ctl: [C('cols', 'Columns', 0, 'cols', { also: [[1, 'cols']] }), C('rows', 'Rows', 0, 'rows', { also: [[1, 'rows']] }), C('gr', 'Gravity', 0, 'gr'), C('rotd', 'Tumble', 0, 'rotd'), C('sp', 'Stagger', 0, 'sp', { also: [[1, 'sp']] })] },
  { id: 'block-dissolve', name: 'Block Dissolve', cat: 'shatter', dur: 1000, desc: 'Large blocks swap in a random order.', tags: ['blocks', 'random'],
    layers: [L('r_cells', { cols: 14, rows: 8, md: 0, sp: 0.9, shp: 0, soft: 0.02, sd: 11 }, {})],
    ctl: [C('cols', 'Columns', 0, 'cols'), C('rows', 'Rows', 0, 'rows'), C('md', 'Order', 0, 'md'), C('sp', 'Stagger', 0, 'sp'), C('soft', 'Softness', 0, 'soft'), C('sd', 'Seed', 0, 'sd', { adv: true })] },
  { id: 'explosion', name: 'Explosion', cat: 'shatter', dur: 1200, desc: 'Fragments blast outward from the centre in a flash.', tags: ['blast', 'burst'],
    layers: [L('d_cells', { cols: 14, rows: 8, md: 1, sp: 0.4, dist: 1.1, rotd: 160, gr: 0.2, sd: 4 }, { ...OUT }), L('r_cells', { cols: 14, rows: 8, md: 1, sp: 0.4, shp: 0, soft: 0.05, sd: 4 }, {}), L('d_radial', { amt: 0.25, rad: 1, fo: 1, mode: 0 }, { ...IN, env: { t: 'fall', pk: 0.5, pw: 1 } }), L('fx_flash', { c: '#fff2d0', gain: 0.8, edge: 0 }, { env: bell(0.25, 1.5) })],
    ctl: [C('dist', 'Blast distance', 0, 'dist'), C('rotd', 'Tumble', 0, 'rotd'), C('sp', 'Stagger', 0, 'sp', { also: [[1, 'sp']] }), C('flash', 'Flash', 3, 'gain'), C('zoom', 'Arrival zoom', 2, 'amt')] },

  // ---------------------------------------------------------------- zoom
  { id: 'zoom-burst', name: 'Zoom Burst', cat: 'zoom', dur: 1000, desc: 'A fast push through the old image into the new one.', tags: ['zoom', 'speed', 'radial blur'],
    layers: [L('d_radial', { amt: 0.7, rad: 1, fo: 1, mode: 0 }, { ...OUT, env: { t: 'rise', pk: 0.5, pw: 1.4 } }), L('d_radial', { amt: -0.55, rad: 1, fo: 1, mode: 0 }, { ...IN, env: { t: 'fall', pk: 0.5, pw: 1.4 } }), L('b_zoom', { amt: 0.2 }, { ...BOTH, env: bell(0.5) }), L('r_fade', { at: 0.5, soft: 0.5 }, {})],
    ctl: [C('amt', 'Push amount', 0, 'amt'), C('amt2', 'Arrival settle', 1, 'amt'), C('blur', 'Radial blur', 2, 'amt'), C('soft', 'Blend softness', 3, 'soft'), C('c', 'Center', 0, 'c', { also: [[1, 'c'], [2, 'c']] })] },
  { id: 'camera-push', name: 'Camera Push', cat: 'zoom', dur: 1300, desc: 'A gentle dolly-in with an exposure bloom between shots.', tags: ['cinematic', 'dolly'],
    layers: [L('d_radial', { amt: 0.22, rad: 1, fo: 1, mode: 0 }, { ...OUT, env: { t: 'rise', pk: 0.5, pw: 1 } }), L('d_radial', { amt: -0.18, rad: 1, fo: 1, mode: 0 }, { ...IN, env: { t: 'fall', pk: 0.5, pw: 1 } }), L('fx_grade', { hu: 0, sat: -0.1, con: 0, bri: 0, ex: 0.7, inv: 0 }, { tgt: 'result', env: bell(0.5, 1.5) }), L('r_fade', { at: 0.5, soft: 0.7 }, {})],
    ctl: [C('amt', 'Push amount', 0, 'amt'), C('amt2', 'Arrival settle', 1, 'amt'), C('ex', 'Exposure bloom', 2, 'ex'), C('soft', 'Blend softness', 3, 'soft')] },
  { id: 'focus-pull', name: 'Focus Pull', cat: 'zoom', dur: 1200, desc: 'The old image defocuses, the new one pulls into focus.', tags: ['blur', 'focus', 'depth of field'],
    layers: [L('b_blur', { r: 0.035 }, { ...OUT, env: { t: 'rise', pk: 0.5, pw: 1 } }), L('b_blur', { r: 0.035 }, { ...IN, env: { t: 'fall', pk: 0.5, pw: 1 } }), L('d_radial', { amt: 0.08, rad: 1, fo: 1, mode: 0 }, { ...IN, env: { t: 'fall', pk: 0.5, pw: 1 } }), L('r_fade', { at: 0.5, soft: 0.45 }, {})],
    ctl: [C('r', 'Defocus amount', 0, 'r', { also: [[1, 'r']] }), C('amt', 'Arrival scale', 2, 'amt'), C('soft', 'Blend softness', 3, 'soft')] },
  { id: 'radial-expand', name: 'Radial Expansion', cat: 'zoom', dur: 1100, desc: 'A rough-edged circle opens from the centre.', tags: ['circle', 'iris'],
    layers: [L('r_radial', { soft: 0.12, inv: 0, fol: 1, rough: 0.12, rsc: 6 }, {}), L('d_radial', { amt: 0.12, rad: 1, fo: 1, mode: 1 }, { ...BOTH, env: bell(0.5) })],
    ctl: [C('soft', 'Edge softness', 0, 'soft'), C('rough', 'Edge roughness', 0, 'rough'), C('rsc', 'Roughness scale', 0, 'rsc', { adv: true }), C('c', 'Center', 0, 'c'), C('bulge', 'Edge bulge', 1, 'amt')] },

  // ---------------------------------------------------------------- organic
  { id: 'noise-reveal', name: 'Noise Reveal', cat: 'organic', dur: 1300, desc: 'A cloud-like noise field decides what shows first.', tags: ['noise', 'clouds'],
    layers: [L('r_noise', { sc: 3, g: 0.55, soft: 0.16, bias: 0.2, wrp: 0.35 }, {})],
    ctl: [C('sc', 'Noise scale', 0, 'sc'), C('g', 'Detail', 0, 'g'), C('soft', 'Edge softness', 0, 'soft'), C('bias', 'Directional bias', 0, 'bias'), C('wrp', 'Warp', 0, 'wrp'), C('sd', 'Seed', 0, 'sd', { adv: true })] },
  { id: 'cellular', name: 'Cellular Reveal', cat: 'organic', dur: 1300, desc: 'Cells grow from seed points like crystals or tissue.', tags: ['voronoi', 'cells'],
    layers: [L('r_voronoi', { sc: 6, md: 1, soft: 0.1, jit: 1, bias: 0.1, sd: 3 }, {}), L('fx_edge', { c: '#ffffff', pw: 3, gain: 0.25 }, { env: bell(0.5) })],
    ctl: [C('sc', 'Cell size', 0, 'sc'), C('md', 'Growth mode', 0, 'md'), C('jit', 'Irregularity', 0, 'jit'), C('soft', 'Softness', 0, 'soft'), C('glow', 'Edge glow', 1, 'gain'), C('sd', 'Seed', 0, 'sd', { adv: true })] },
  { id: 'organic-growth', name: 'Organic Growth', cat: 'organic', dur: 1500, desc: 'Several blooms spread, merge and fill the frame.', tags: ['bloom', 'growth'],
    layers: [L('r_blobs', { cnt: 5, rad: 0.55, rough: 0.35, rsc: 3, soft: 0.12, sp: 0.4, sd: 2 }, {}), L('d_flow', { amp: 0.025, sc: 2.5, visc: 0.7, turb: 0.3, drift: 0.8, flow: 0 }, { ...BOTH, env: bell(0.5) })],
    ctl: [C('cnt', 'Bloom count', 0, 'cnt'), C('rad', 'Bloom size', 0, 'rad'), C('rough', 'Roughness', 0, 'rough'), C('soft', 'Softness', 0, 'soft'), C('wob', 'Wobble', 1, 'amp'), C('sd', 'Seed', 0, 'sd', { adv: true })] },
  { id: 'fractal-dissolve', name: 'Fractal Dissolve', cat: 'organic', dur: 1300, desc: 'Fine, high-detail noise erodes the old image.', tags: ['detail', 'erode', 'fractal'],
    layers: [L('r_noise', { sc: 6.5, g: 0.72, soft: 0.07, bias: 0.1, wrp: 0.6 }, {})],
    ctl: [C('sc', 'Noise scale', 0, 'sc'), C('g', 'Detail', 0, 'g'), C('soft', 'Edge softness', 0, 'soft'), C('wrp', 'Warp', 0, 'wrp'), C('sd', 'Seed', 0, 'sd', { adv: true })] },
  { id: 'turbulent-reveal', name: 'Turbulent Reveal', cat: 'organic', dur: 1400, desc: 'Turbulence churns both images while noise unveils the new one.', tags: ['turbulence', 'churn'],
    layers: [L('d_field', { ft: 8, amp: 0.07, sc: 3, spd: 0.8, g: 0.6, fol: 1 }, { ...BOTH, env: bell(0.5) }), L('r_noise', { sc: 2.6, g: 0.55, soft: 0.18, bias: 0.3, wrp: 0.5 }, { win: [0.06, 0.94] })],
    ctl: [C('amp', 'Turbulence strength', 0, 'amp'), C('sc', 'Turbulence scale', 0, 'sc'), C('spd', 'Evolution speed', 0, 'spd'), C('ft', 'Field type', 0, 'ft', { adv: true }), C('soft', 'Reveal softness', 1, 'soft')] },

  // ---------------------------------------------------------------- slices
  { id: 'venetian', name: 'Venetian Blinds', cat: 'slices', dur: 1000, desc: 'Classic blinds open one after another.', tags: ['blinds', 'strips'],
    layers: [L('r_strips', { n: 12, md: 0, sp: 0.6, soft: 0.1, ang: 0, wipe: 0.6 }, {})],
    ctl: [C('n', 'Blind count', 0, 'n'), C('md', 'Order', 0, 'md'), C('sp', 'Stagger', 0, 'sp'), C('wipe', 'Wipe along blind', 0, 'wipe'), C('soft', 'Softness', 0, 'soft'), C('ang', 'Angle', 0, 'ang')] },
  { id: 'staggered-strips', name: 'Staggered Strips', cat: 'slices', dur: 1200, desc: 'Strips slide out in sequence.', tags: ['slide', 'stagger'],
    layers: [L('d_slices', { n: 10, st: 0.55, dist: 1.1, alt: 0, md: 0, ang: 0, sd: 1 }, { ...OUT }), L('r_strips', { n: 10, md: 0, sp: 0.55, soft: 0.04, ang: 0, wipe: 0, sd: 1 }, { win: [0, 1] })],
    ctl: [C('n', 'Strip count', 0, 'n', { also: [[1, 'n']] }), C('st', 'Stagger', 0, 'st', { also: [[1, 'sp']] }), C('dist', 'Slide distance', 0, 'dist'), C('md', 'Order', 0, 'md', { also: [[1, 'md']] }), C('alt', 'Alternate sides', 0, 'alt'), C('ang', 'Angle', 0, 'ang', { also: [[1, 'ang']] })] },
  { id: 'offset-bands', name: 'Offset Bands', cat: 'slices', dur: 1200, desc: 'Bands slide in opposite directions and swap images.', tags: ['bands', 'alternate'],
    layers: [L('d_slices', { n: 8, st: 0.4, dist: 1.0, alt: 1, md: 0, ang: 0, sd: 1 }, { ...BOTH }), L('r_strips', { n: 8, md: 0, sp: 0.4, soft: 0.04, ang: 0, wipe: 0, sd: 1 }, {})],
    ctl: [C('n', 'Band count', 0, 'n', { also: [[1, 'n']] }), C('st', 'Stagger', 0, 'st', { also: [[1, 'sp']] }), C('dist', 'Slide distance', 0, 'dist'), C('alt', 'Alternate sides', 0, 'alt'), C('ang', 'Angle', 0, 'ang', { also: [[1, 'ang']] })] },
  { id: 'wave-slices', name: 'Wave Slices', cat: 'slices', dur: 1300, desc: 'Strips ripple through the frame in a travelling wave.', tags: ['wave', 'strips'],
    layers: [L('d_slices', { n: 24, st: 0.7, dist: 0.5, alt: 0, md: 0, ang: 0, sd: 1 }, { ...BOTH }), L('d_wave', { amp: 0.015, freq: 7, ang: 90, spd: 1, loc: 0.6 }, { ...BOTH, env: bell(0.5) }), L('r_strips', { n: 24, md: 0, sp: 0.7, soft: 0.1, ang: 0, wipe: 0.4, sd: 1 }, {})],
    ctl: [C('n', 'Slice count', 0, 'n', { also: [[2, 'n']] }), C('st', 'Stagger', 0, 'st', { also: [[2, 'sp']] }), C('dist', 'Slide distance', 0, 'dist'), C('amp', 'Wave height', 1, 'amp'), C('wipe', 'Wipe along slice', 2, 'wipe')] },

  // ---------------------------------------------------------------- light
  { id: 'light-sweep', name: 'Light Sweep', cat: 'light', dur: 1100, desc: 'A bright band sweeps across and the image changes behind it.', tags: ['shine', 'sweep'],
    layers: [L('r_linear', { soft: 0.1, wav: 0, wfreq: 6, wspd: 1 }, { win: [0.1, 0.9] }), L('fx_sweep', { c: '#fff4d6', wd: 0.09, ang: 18, gain: 1.4 }, { win: [0.05, 0.95], env: { t: 'none', pk: 0.5, pw: 1 } })],
    ctl: [C('soft', 'Wipe softness', 0, 'soft'), C('wd', 'Band width', 1, 'wd'), C('gain', 'Band intensity', 1, 'gain'), C('c', 'Band color', 1, 'c'), C('ang', 'Band tilt', 1, 'ang')] },
  { id: 'flash', name: 'Flash', cat: 'light', dur: 800, desc: 'A burst of light covers a hard cut.', tags: ['flash', 'cut', 'white'],
    layers: [L('fx_flash', { c: '#ffffff', gain: 1.25, edge: 0 }, { env: bell(0.5, 1.6) }), L('r_fade', { at: 0.5, soft: 0.06 }, {}), L('fx_grade', { hu: 0, sat: -0.3, con: 0, bri: 0, ex: 0.3, inv: 0 }, { env: bell(0.5, 1.2) })],
    ctl: [C('c', 'Flash color', 0, 'c'), C('gain', 'Flash intensity', 0, 'gain'), C('at', 'Cut moment', 1, 'at'), C('soft', 'Cut softness', 1, 'soft'), C('ex', 'Exposure', 2, 'ex')] },
  { id: 'light-leak', name: 'Light Leak', cat: 'light', dur: 1400, desc: 'Warm film light washes across while the image crossfades.', tags: ['film', 'leak', 'warm'],
    layers: [L('fx_leak', { c1: '#ff9a3c', c2: '#ff3d7f', sc: 1.4, gain: 1 }, { win: [0, 1], env: bell(0.5, 1.2) }), L('r_noise', { sc: 1.6, g: 0.5, soft: 0.4, bias: 0.4, wrp: 0.3 }, { win: [0.1, 0.9] }), L('fx_grain', { amt: 0.08, sz: 1.5, spd: 1 }, { env: bell(0.5) })],
    ctl: [C('c1', 'Color A', 0, 'c1'), C('c2', 'Color B', 0, 'c2'), C('gain', 'Intensity', 0, 'gain'), C('sc', 'Spread', 0, 'sc'), C('soft', 'Blend softness', 1, 'soft'), C('grain', 'Film grain', 2, 'amt')] },
  { id: 'glow-reveal', name: 'Glow Reveal', cat: 'light', dur: 1200, desc: 'A glowing edge expands from the centre.', tags: ['glow', 'edge'],
    layers: [L('r_radial', { soft: 0.16, inv: 0, fol: 1, rough: 0.06, rsc: 5 }, {}), L('fx_edge', { c: '#8fd8ff', pw: 1.6, gain: 1.6 }, {}), L('fx_glow', { c: '#bfe9ff', pw: 2, gain: 0.5 }, { env: bell(0.5) })],
    ctl: [C('soft', 'Reveal softness', 0, 'soft'), C('c', 'Glow color', 1, 'c'), C('gain', 'Edge glow', 1, 'gain'), C('pw', 'Glow tightness', 1, 'pw', { adv: true }), C('hl', 'Highlight glow', 2, 'gain'), C('ctr', 'Center', 0, 'c')] },

  // ---------------------------------------------------------------- smoke & ink
  { id: 'ink-bloom', name: 'Ink Bloom', cat: 'smoke', dur: 1700, desc: 'Ink spreads from several drops and swallows the old image.', tags: ['ink', 'bleed'],
    layers: [L('r_blobs', { cnt: 4, rad: 0.5, rough: 0.5, rsc: 3.5, soft: 0.1, sp: 0.5, sd: 6 }, {}), L('d_flow', { amp: 0.03, sc: 2.8, visc: 0.5, turb: 0.8, drift: 0.8, flow: 0 }, { ...BOTH, env: bell(0.5) }), L('fx_edge', { c: '#1a1226', pw: 1.5, gain: -0.8 }, {})],
    ctl: [C('cnt', 'Ink drops', 0, 'cnt'), C('rad', 'Spread', 0, 'rad'), C('rough', 'Bleed', 0, 'rough'), C('soft', 'Softness', 0, 'soft'), C('dark', 'Edge darkness', 2, 'gain'), C('sd', 'Seed', 0, 'sd', { adv: true })] },
  { id: 'smoke-dissolve', name: 'Smoke Dissolve', cat: 'smoke', dur: 1600, desc: 'The old image blurs into drifting smoke.', tags: ['smoke', 'drift'],
    layers: [L('b_blur', { r: 0.025 }, { ...OUT, env: { t: 'rise', pk: 0.5, pw: 1 } }), L('d_field', { ft: 6, amp: 0.05, sc: 2.4, spd: 0.6, g: 0.6, fol: 1 }, { ...BOTH, env: bell(0.5) }), L('r_noise', { sc: 2.2, g: 0.6, soft: 0.3, bias: 0.35, wrp: 0.6 }, { win: [0.05, 0.95] })],
    ctl: [C('r', 'Haze blur', 0, 'r'), C('amp', 'Drift strength', 1, 'amp'), C('sc', 'Drift scale', 1, 'sc'), C('soft', 'Edge softness', 2, 'soft'), C('wrp', 'Swirl', 2, 'wrp')] },
  { id: 'fog-reveal', name: 'Fog Reveal', cat: 'smoke', dur: 1500, desc: 'Fog rolls in, then clears to the new image.', tags: ['fog', 'mist', 'white'],
    layers: [L('fx_tint', { c: '#e9eef5', amt: 0.85, grad: 0 }, { env: bell(0.5, 1.2) }), L('b_blur', { r: 0.02 }, { ...BOTH, env: bell(0.5) }), L('r_noise', { sc: 1.8, g: 0.5, soft: 0.5, bias: 0.15, wrp: 0.3 }, { win: [0.15, 0.85] })],
    ctl: [C('c', 'Fog color', 0, 'c'), C('amt', 'Density', 0, 'amt'), C('r', 'Haze blur', 1, 'r'), C('soft', 'Softness', 2, 'soft'), C('sc', 'Cloud scale', 2, 'sc')] },
  { id: 'color-cloud', name: 'Color Cloud', cat: 'smoke', dur: 1500, desc: 'A tinted cloud blooms and carries the new image in.', tags: ['cloud', 'tint'],
    layers: [L('r_blobs', { cnt: 6, rad: 0.6, rough: 0.5, rsc: 2.8, soft: 0.25, sp: 0.5, sd: 9 }, {}), L('fx_tint', { c: '#ff6fa8', amt: 0.55, grad: 0 }, { env: bell(0.5, 1.4) }), L('d_flow', { amp: 0.035, sc: 2.4, visc: 0.5, turb: 0.7, drift: 0.8, flow: 0 }, { ...BOTH, env: bell(0.5) })],
    ctl: [C('c', 'Cloud color', 1, 'c'), C('amt', 'Tint amount', 1, 'amt'), C('cnt', 'Cloud count', 0, 'cnt'), C('rad', 'Size', 0, 'rad'), C('soft', 'Softness', 0, 'soft'), C('wob', 'Wobble', 2, 'amp')] },
];

export const PRESET_MAP = Object.fromEntries(PRESETS.map((p) => [p.id, p]));

const DIRS = { down: { m: 'down' }, up: { m: 'up' }, left: { m: 'left' }, right: { m: 'right' } };

/** Resolved, JSON-serialisable config for a preset (what gets stored in project.tx). */
export function presetConfig(preset, over = {}) {
  return {
    v: 1, on: true, preset: preset.id, name: preset.name, duration: preset.dur || 1100,
    ease: { t: 'cubicInOut', os: 1, z: 0.55, b: [0.4, 0, 0.2, 1] }, dir: { ...(DIRS[preset.dir] || { m: 'auto' }), ang: 0, nav: 'mirror' },
    seed: 1, edge: 'clamp', quality: 'auto', text: 'fade',
    layers: preset.layers.map((l, i) => ({ id: 'l' + i, m: l.m, p: { ...l.p }, o: l.o, n: l.n, tgt: l.tgt, str: l.str, win: l.win, shape: l.shape, env: l.env, bl: l.bl, rev: l.rev })),
    ...over,
  };
}
