/*
 * MotionForge Studio presets, part 4: the second Pro pack. Same shape and rules as ./presets-studio-3.js (category "Pro").
 * These use the gradient / curve parameters, the custom vector field and the light / texture effects from ./modules-studio-4.js.
 */
import { PRO_CATEGORY } from './presets-studio-3.js';

const L = (m, p = {}, x = {}) => ({ m, p, ...x });
const C = (id, label, layer, param, x = {}) => ({ id, label, layer, param, ...x });
const P = (id, name, desc, tags, layers, ctl, x = {}) => ({ id, name, cat: PRO_CATEGORY.id, desc, tags, layers, ctl, studio: true, ...x });

export const PRO_PRESETS_2 = [
  P('pro-plasma-surge', 'Plasma Surge', 'A wavy wipe is ridden by a band of swirling plasma whose colours come from a four-stop gradient you can edit.', ['light', 'energy', 'plasma'],
    [L('r_linear', { soft: 0.2, wav: 0.05, wfreq: 4 }), L('fx_plasma', { src: 1, sc: 2.5, warp: 1.1, gain: 1.4 }), L('d_turb', { amp: 0.025, sc: 3, curl: 0.7 }), L('ch_rgb', { rx: 0.005, bx: -0.005 })],
    [C('soft', 'Wipe softness', 0, 'soft'), C('colours', 'Plasma colours', 1, 'g'), C('scale', 'Plasma scale', 1, 'sc'), C('swirl', 'Swirl', 1, 'warp'), C('gain', 'Intensity', 1, 'gain'), C('warp', 'Warp', 2, 'amp')], { dur: 1300 }),
  P('pro-flare-reveal', 'Lens Flare Reveal', 'A bright light crosses the frame with halo, streak and ghost reflections while the next picture washes in behind it.', ['light', 'cinematic', 'flare'],
    [L('r_linear', { soft: 0.5, ang: 20 }), L('fx_flare', { gain: 1.2, size: 0.11, ghosts: 4 }), L('fx_lgg', { sh: '#35407a', hi: '#ffc58a', con: 0.15, amt: 0.7 })],
    [C('soft', 'Wipe softness', 0, 'soft'), C('gain', 'Flare intensity', 1, 'gain'), C('size', 'Flare size', 1, 'size'), C('ghosts', 'Ghosts', 1, 'ghosts'), C('streak', 'Streak', 1, 'streak'), C('colour', 'Flare colour', 1, 'cl')], { dur: 1400 }),
  P('pro-frost-over', 'Frost Over', 'Ice crystals creep across the picture: a ridged-noise mask grows under a Voronoi refraction, frosted ridges and sparkles, with a cold grade.', ['texture', 'frost', 'glass'],
    [L('r_pnoise', { nt: 1, md: 1, sc: 6, oct: 4, soft: 0.2, bias: 0.2 }), L('d_dmap', { s1: 4, cm: 2, ax: 0.025, ay: 0.025, sc: 14, evo: 0.3 }, { o: 1, n: 1 }), L('fx_frost', { sc: 11, gain: 1, cover: 0.35, spark: 0.6 }), L('fx_lgg', { sh: '#3b5f9a', hi: '#d6ecff', con: 0.1, amt: 0.8 })],
    [C('scale', 'Frost scale', 0, 'sc'), C('soft', 'Edge softness', 0, 'soft'), C('refract', 'Refraction', 1, 'ax'), C('gain', 'Frost', 2, 'gain'), C('spread', 'Frost spread', 2, 'cover'), C('spark', 'Sparkle', 2, 'spark')], { dur: 1700 }),
  P('pro-liquid-metal', 'Liquid Metal', 'A viscous, tense liquid carries the picture while a flowing chrome surface rides the reveal edge, its colours picked from an editable gradient.', ['liquid', 'metal', 'organic'],
    [L('r_pnoise', { nt: 1, sc: 2, oct: 3, soft: 0.25, turb: 0.4, bias: 0.25 }), L('d_liquid', { amp: 0.1, visc: 0.8, tens: 0.7, turb: 0.3, wamp: 0.15 }), L('fx_metal', { src: 0, sc: 2.2, bump: 1.8, amt: 0.9 }), L('fx_edge', { c: '#e8f0ff', gain: 0.35, pw: 3 })],
    [C('scale', 'Mask scale', 0, 'sc'), C('soft', 'Edge softness', 0, 'soft'), C('liquid', 'Liquid amount', 1, 'amp'), C('visc', 'Viscosity', 1, 'visc'), C('metal', 'Metal amount', 2, 'amt'), C('relief', 'Surface relief', 2, 'bump'), C('colours', 'Metal colours', 2, 'g')], { dur: 1700 }),
  P('pro-heat-haze', 'Heat Haze', 'A shimmering heat line rises from the bottom of the frame while the pictures cross-dissolve and warm up.', ['organic', 'haze', 'cinematic'],
    [L('r_fade', { at: 0.5, soft: 1 }), L('d_haze', { amp: 0.022, freq: 16, rise: 1.8, turb: 0.6, y0: 0, reach: 1 }), L('fx_lgg', { sh: '#7a3b2e', hi: '#ffcf8a', con: 0.2, amt: 0.7 })],
    [C('amount', 'Shimmer', 1, 'amp'), C('freq', 'Shimmer frequency', 1, 'freq'), C('rise', 'Rise speed', 1, 'rise'), C('line', 'Heat line', 1, 'y0'), C('reach', 'Reach', 1, 'reach'), C('warm', 'Warmth', 2, 'amt')], { dur: 1500 }),
  P('pro-fabric-wave', 'Fabric Wave', 'The picture ripples like cloth pinned along one edge, with folds that grow with distance from the pin, as a soft wipe reveals the next.', ['texture', 'fabric', 'wave'],
    [L('r_linear', { soft: 0.18, ang: 0 }), L('d_fabric', { amp: 0.05, folds: 4, wind: 1.5, pin: 1, tens: 0.4 }), L('fx_edge', { c: '#ffffff', gain: -0.35, pw: 2 })],
    [C('soft', 'Wipe softness', 0, 'soft'), C('amount', 'Fabric amount', 1, 'amp'), C('folds', 'Folds', 1, 'folds'), C('wind', 'Wind', 1, 'wind'), C('pin', 'Pinned edge', 1, 'pin'), C('tension', 'Tension', 1, 'tens'), C('shadow', 'Fold shadow', 2, 'gain')], { dur: 1300 }),
  P('pro-custom-field-flow', 'Custom Field Flow', 'A hand-placed vector field: three anchors steer the picture around each other while a noise mask opens. Move the anchors to draw your own flow.', ['fields', 'flow', 'custom'],
    [L('r_pnoise', { nt: 1, sc: 2.4, oct: 3, soft: 0.3, bias: 0.25 }), L('d_vfield', { n: 3, amp: 0.14, pw: 2 }), L('ch_rgb', { rx: 0.006, bx: -0.006 })],
    [C('soft', 'Mask softness', 0, 'soft'), C('amount', 'Field strength', 1, 'amp'), C('power', 'Falloff power', 1, 'pw'), C('anchors', 'Anchors', 1, 'n'), C('a1', 'Anchor 1', 1, 'p1'), C('a2', 'Anchor 2', 1, 'p2'), C('a3', 'Anchor 3', 1, 'p3')], { dur: 1500 }),
  P('pro-tone-curve-fade', 'Tone Curve Fade', 'A cross-dissolve that crushes through a steep tone curve at the midpoint, with a duotone gradient map riding the reveal.', ['colour', 'grade', 'fade'],
    [L('r_fade', { at: 0.5, soft: 1 }), L('fx_curves', { cv: [[0, 0], [0.35, 0.1], [0.65, 0.92], [1, 1]], ch: 0, amt: 1 }), L('fx_gradmap2', { g: [[0, '#10162e'], [0.55, '#e0457b'], [1, '#ffe08a']], src: 1, amt: 0.6 })],
    [C('curve', 'Tone curve', 1, 'cv'), C('apply', 'Curve applies to', 1, 'ch'), C('colours', 'Gradient', 2, 'g'), C('amount', 'Gradient amount', 2, 'amt'), C('source', 'Gradient reads from', 2, 'src')], { dur: 1200 }),
  P('pro-thermal-scan', 'Thermal Scan', 'A laser-like wipe turns the outgoing picture into a thermal image through a gradient map just before it gives way.', ['colour', 'scan', 'digital'],
    [L('r_linear', { soft: 0.06 }), L('fx_gradmap2', { g: [[0, '#001a5c'], [0.35, '#12c4b8'], [0.65, '#fff04d'], [1, '#ff3b30']], src: 0, con: 1.3, amt: 0.95 }, { tgt: 'out' }), L('fx_laser', { cl: '#ffe08a', wd: 0.15, glow: 0.05, jit: 0.2, gain: 0.8 })],
    [C('soft', 'Wipe softness', 0, 'soft'), C('colours', 'Thermal colours', 1, 'g'), C('contrast', 'Contrast', 1, 'con'), C('laser', 'Scan line', 2, 'gain')], { dur: 1100 }),
];

export const PRO_PRESET_MAP_2 = Object.fromEntries(PRO_PRESETS_2.map((p) => [p.id, p]));
