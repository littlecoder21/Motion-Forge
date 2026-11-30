import { Box, Film, LayoutGrid, Palette, Settings2, Sparkles, type LucideIcon } from 'lucide-react';
import { defaultFx, defaultLook, defaultSpatial, isPaged, LAYOUTS, type Formation, type Layout, type Motion, type Project } from './model';

/**
 * Every control in the editor is described here once. The desktop inspector and the mobile sheet both render
 * this schema, so a setting can never exist on one surface and not the other — and a control is only shown
 * when it actually affects the current layout/transition (no dead controls).
 */
export type Opt = { value: string | number; label: string; note?: string };
type Gate = (p: Project) => boolean;
type Base = { show?: Gate; hint?: string | ((p: Project) => string) };
export type Ctl =
  | (Base & { kind: 'range'; key: string; label: string; min: number; max: number; step?: number; unit?: string; fmt?: (v: number) => string })
  | (Base & { kind: 'toggle'; key: string; label: string })
  | (Base & { kind: 'select'; key: string; label: string; options: Opt[] })
  | (Base & { kind: 'segment'; key: string; label: string; options: Opt[] })
  | (Base & { kind: 'choice'; key: string; label: string; family: 'layout' | 'motion' | 'formation'; options: Opt[]; onPick?: (p: Project, value: string) => Project })
  | (Base & { kind: 'color'; key: string; label: string })
  | (Base & { kind: 'direction'; key: string; label: string })
  | (Base & { kind: 'curve' })
  | (Base & { kind: 'actions'; label: string; items: { label: string; apply: (p: Project) => Project }[] })
  | (Base & { kind: 'note'; text: string });
export type Sub = { id: string; label: string; nested?: boolean; summary?: (p: Project) => string; controls?: Ctl[]; custom?: 'slides' | 'presets' | 'themes' };
export type Cat = { id: string; label: string; icon: LucideIcon; subs: Sub[] };

export const LAYOUT_META: { id: Layout; label: string; descriptor: string }[] = [
  { id: 'standard', label: 'Standard', descriptor: 'One slide at a time' }, { id: 'hero', label: 'Hero', descriptor: 'Immersive full bleed' },
  { id: 'centered', label: 'Centered', descriptor: 'Focused side-peek' }, { id: 'multi', label: 'Multi-card', descriptor: 'Browse a collection' },
  { id: 'coverflow', label: 'Coverflow', descriptor: 'Perspective depth' }, { id: 'stack', label: 'Stack', descriptor: 'Layered cards' },
  { id: 'vertical', label: 'Vertical', descriptor: 'Up and down motion' }, { id: 'marquee', label: 'Marquee', descriptor: 'Continuous loop' },
  { id: 'spotlight', label: 'Spotlight', descriptor: 'Lit focus, soft edges' }, { id: 'accordion', label: 'Accordion', descriptor: 'Panels that expand' },
  { id: 'fan', label: 'Fan', descriptor: 'Hand-of-cards arc' }, { id: 'wheel', label: 'Wheel', descriptor: 'Circular gallery' },
  { id: 'deck', label: 'Infinite deck', descriptor: 'Swipe cards away' }, { id: 'spatial', label: 'Spatial 3D', descriptor: 'Rings, tunnels, cascades' },
];
export const MOTION_META: { id: Motion; label: string; descriptor: string }[] = [
  { id: 'slide', label: 'Slide', descriptor: 'Directional travel' }, { id: 'fade', label: 'Fade', descriptor: 'Clean crossfade' }, { id: 'zoom', label: 'Zoom', descriptor: 'Scale and fade' },
  { id: 'lift', label: 'Lift', descriptor: 'Rise into place' }, { id: 'elastic', label: 'Elastic', descriptor: 'Spring settle' }, { id: 'zoomthrough', label: 'Fly-through', descriptor: 'Dolly into the next' },
  { id: 'flip', label: 'Flip', descriptor: 'Single-sided 3D flip' }, { id: 'tilt', label: 'Tilt', descriptor: 'Slide with a turn' }, { id: 'depthpush', label: 'Depth push', descriptor: 'Push through Z' },
  { id: 'wipe', label: 'Wipe', descriptor: 'Directional reveal' }, { id: 'diagonal', label: 'Diagonal', descriptor: 'Angled reveal' }, { id: 'circle', label: 'Iris', descriptor: 'Circular reveal' },
  { id: 'blinds', label: 'Blinds', descriptor: 'Slatted reveal' }, { id: 'blur', label: 'Focus pull', descriptor: 'Blur dissolve' }, { id: 'parallax', label: 'Parallax', descriptor: 'Layered speeds' },
  { id: 'wave', label: 'Liquid wave', descriptor: 'Rippling edge' },
];
export const FORMATION_META: { id: Formation; label: string; descriptor: string }[] = [
  { id: 'linear', label: 'Linear', descriptor: 'Straight horizontal rail' }, { id: 'grid', label: 'Grid', descriptor: 'Rows and columns' },
  { id: 'stack', label: 'Stack', descriptor: 'Layered cards' }, { id: 'depth', label: 'Depth stack', descriptor: 'Reciding depth stack' },
  { id: 'ring', label: 'Ring', descriptor: 'Circular carousel' }, { id: 'cylinder', label: 'Cylinder', descriptor: 'Edge-to-edge panels' }, { id: 'helix', label: 'Helix', descriptor: 'Climbing spiral' },
  { id: 'spiral', label: 'Spiral', descriptor: 'Inward spiral' }, { id: 'tunnel', label: 'Tunnel', descriptor: 'Receding depth' }, { id: 'wave', label: 'Wave', descriptor: 'Rolling sine wave' },
  { id: 'orbit', label: 'Orbit', descriptor: 'Tilted halo' }, { id: 'sphere', label: 'Sphere', descriptor: 'Globe of cards (8+)' }, { id: 'multi', label: 'Multi-orbit', descriptor: 'Two staggered rings' },
  { id: 'cascade', label: 'Cascade', descriptor: 'Receding staircase' }, { id: 'isometric', label: 'Isometric', descriptor: 'Parallel plates' }, { id: 'arc', label: 'Arc wheel', descriptor: 'Horseshoe of cards' },
  { id: 'vortex', label: 'Vortex', descriptor: 'Tiled wormhole (16+)' }, { id: 'custom', label: 'Custom path', descriptor: 'Editable spatial curve' },
];
export const CARD_STYLE_OPTS: Opt[] = [
  { value: 'classic', label: 'Classic', note: 'Full-bleed photo card' }, { value: 'frame', label: 'Framed print', note: 'White border all around' },
  { value: 'polaroid', label: 'Polaroid', note: 'Thick bottom, caption strip' }, { value: 'glass', label: 'Frosted glass', note: 'Translucent mat' }, { value: 'glow', label: 'Neon edge', note: 'Glowing outline' },
];
export const EASING_OPTS: Opt[] = ['Ease out', 'Ease in out', 'Linear', 'Spring', 'Back', 'Expo out', 'Quart in out', 'Circ out', 'Custom'].map((v) => ({ value: v, label: v }));

const toOpts = (m: { id: string; label: string; descriptor: string }[]): Opt[] => m.map((x) => ({ value: x.id, label: x.label, note: x.descriptor }));

// ---- gates: a control appears only when the engine actually reads it ----
const paged: Gate = (p) => isPaged(p.layout);
const spatial: Gate = (p) => p.layout === 'spatial';
const notSpatial: Gate = (p) => p.layout !== 'spatial';
const isFormation = (...f: Formation[]): Gate => (p) => p.layout === 'spatial' && f.includes(p.spatial.formation);
const usesCardW: Gate = (p) => (['centered', 'coverflow', 'stack', 'spotlight', 'fan', 'wheel', 'deck', 'accordion'] as Layout[]).includes(p.layout);
const usesCardH: Gate = (p) => !isPaged(p.layout) && p.layout !== 'spatial';
const usesGap: Gate = (p) => (['multi', 'centered', 'accordion', 'marquee', 'coverflow'] as Layout[]).includes(p.layout) || (p.layout === 'spatial' && p.spatial.formation === 'cylinder');
const usesSpring: Gate = (p) => p.layout !== 'marquee' && (p.fx.spring || (isPaged(p.layout) && p.motion === 'elastic'));
const tweenTiming: Gate = (p) => p.layout !== 'marquee' && !usesSpring(p);
const usesIntensity: Gate = (p) => {
  if (isPaged(p.layout)) return (['zoom', 'lift', 'zoomthrough', 'tilt', 'parallax', 'blur', 'wave'] as Motion[]).includes(p.motion) || (['zoom', 'lift', 'zoomthrough', 'tilt', 'parallax', 'blur', 'wave'] as string[]).includes(p.motionOut);
  return (['centered', 'coverflow', 'stack', 'spotlight', 'fan', 'wheel', 'deck', 'spatial'] as Layout[]).includes(p.layout);
};
const usesDepth: Gate = (p) => p.layout === 'coverflow' || (isPaged(p.layout) && (p.motion === 'depthpush' || p.motionOut === 'depthpush'));
const usesBlur: Gate = (p) => p.layout === 'spotlight' || (isPaged(p.layout) && (p.motion === 'blur' || p.motionOut === 'blur'));
const autoRotating: Gate = (p) => p.layout === 'spatial' && p.spatial.autoRotate;
/** Any way of moving the slides by hand is on. */
const anyInput: Gate = (p) => p.nav.drag || p.nav.touch || p.nav.wheel;
/** Cards are mats / frames only for the styles that draw them. */
const framed: Gate = (p) => p.look.cardStyle === 'frame' || p.look.cardStyle === 'polaroid';

const patchSpatial = (patch: Partial<Project['spatial']>) => (p: Project): Project => ({ ...p, spatial: { ...p.spatial, ...patch } });
const range = (key: string, label: string, min: number, max: number, extra: Partial<Extract<Ctl, { kind: 'range' }>> = {}): Ctl => ({ kind: 'range', key, label, min, max, ...extra });
const toggle = (key: string, label: string, extra: Partial<Base> = {}): Ctl => ({ kind: 'toggle', key, label, ...extra });
const gateNot3D: Ctl = { kind: 'actions', label: 'The 3D controls apply to the Spatial 3D layout.', show: notSpatial, items: [{ label: 'Switch to Spatial 3D', apply: (p) => ({ ...p, layout: 'spatial', angle: 0 }) }] };

export const setLayoutValue = (p: Project, v: string): Project => {
  const layout = v as Layout;
  if (!LAYOUTS.includes(layout)) return p;
  return { ...p, layout, angle: layout === 'vertical' ? 90 : p.layout === 'vertical' && p.angle === 90 ? 0 : p.angle };
};

export const CATEGORIES: Cat[] = [
  {
    id: 'carousel', label: 'Carousel', icon: LayoutGrid, subs: [
      { id: 'layout', label: 'Layout', nested: true, summary: (p) => LAYOUT_META.find((l) => l.id === p.layout)?.label ?? p.layout, controls: [
        { kind: 'choice', key: 'layout', label: 'Layout system', family: 'layout', options: toOpts(LAYOUT_META), onPick: setLayoutValue },
      ] },
      { id: 'slides', label: 'Slides', nested: true, custom: 'slides', summary: (p) => `${p.slides.length} slide${p.slides.length === 1 ? '' : 's'}` },
      { id: 'structure', label: 'Structure', controls: [
        range('visible', 'Visible cards', 2, 5, { show: (p) => p.layout === 'multi' }),
        range('gap', 'Card gap', 0, 48, { unit: 'px', show: usesGap }),
        range('look.cardW', 'Card width', 30, 100, { unit: '%', show: usesCardW, hint: (p) => (p.layout === 'accordion' ? 'Width of the expanded panel.' : '') }),
        range('look.cardH', 'Card height', 40, 100, { unit: '%', show: usesCardH }),
        { kind: 'note', text: 'Standard, Hero and Vertical show one full-bleed slide at a time, so they have no card geometry.', show: paged },
        { kind: 'note', text: 'Spatial 3D card size and spacing live in the 3D tab.', show: spatial },
      ] },
      { id: 'navigation', label: 'Navigation', controls: [
        toggle('nav.arrows', 'Previous / next buttons', { hint: 'Turn off to hide both arrow buttons.' }),
        { kind: 'segment', key: 'nav.arrowStyle', label: 'Arrow style', show: (p) => p.nav.arrows, options: [{ value: 'round', label: 'Round' }, { value: 'square', label: 'Square' }, { value: 'minimal', label: 'Minimal' }] },
        { kind: 'segment', key: 'nav.pagination', label: 'Pagination', options: [{ value: 'dots', label: 'Bars' }, { value: 'fraction', label: '01 / 04' }, { value: 'none', label: 'Off' }], hint: 'Choose Off to hide the navigation dashes.' },
        { kind: 'segment', key: 'nav.paginationStyle', label: 'Dash style', show: (p) => p.nav.pagination === 'dots' && !p.nav.thumbs, options: [{ value: 'bar', label: 'Bars' }, { value: 'dot', label: 'Dots' }, { value: 'line', label: 'Lines' }] },
        { kind: 'segment', key: 'nav.position', label: 'Controls position', options: [{ value: 'bottom', label: 'Split' }, { value: 'center', label: 'Center' }, { value: 'sides', label: 'Sides' }] },
        toggle('nav.thumbs', 'Thumbnail strip'), toggle('nav.progress', 'Progress bar'), toggle('nav.keyboard', 'Keyboard arrows'),
      ] },
      { id: 'input', label: 'Touch & drag', controls: [
        toggle('nav.drag', 'Mouse drag', { hint: 'Click and drag with a mouse or trackpad button.' }),
        toggle('nav.touch', 'Touch swipe', { hint: 'Swipe with a finger or pen on phones and tablets.' }),
        toggle('nav.wheel', 'Touchpad & wheel'),
        { kind: 'segment', key: 'nav.wheelMode', label: 'Wheel behaviour', show: (p) => p.nav.wheel, options: [{ value: 'swipe', label: 'Touchpad swipe' }, { value: 'scroll', label: 'Step per notch' }],
          hint: (p) => (p.nav.wheelMode === 'swipe' ? 'Two-finger swipes scrub smoothly and snap on release. Vertical page scrolling is left alone; Shift + wheel also works.' : 'Every wheel notch moves one slide and captures page scroll while the pointer is over the carousel.') },
        range('nav.sensitivity', 'Sensitivity', 40, 250, { unit: '%', show: anyInput }),
        toggle('nav.invert', 'Reverse direction', { show: anyInput }),
      ] },
    ],
  },
  {
    id: 'motion', label: 'Motion', icon: Film, subs: [
      { id: 'transition', label: 'Transition', nested: true, summary: (p) => (isPaged(p.layout) ? (MOTION_META.find((m) => m.id === p.motion)?.label ?? p.motion) : 'Layout-driven'), controls: [
        { kind: 'note', text: 'Transitions apply to Standard, Hero and Vertical. Other layouts animate through their own geometry — shape that with Timing, Easing and Dynamics.', show: (p) => !isPaged(p.layout) },
        { kind: 'actions', label: 'Switch to a layout that uses transitions.', show: (p) => !isPaged(p.layout), items: [{ label: 'Hero', apply: (p) => setLayoutValue(p, 'hero') }, { label: 'Standard', apply: (p) => setLayoutValue(p, 'standard') }] },
        { kind: 'choice', key: 'motion', label: 'Incoming transition', family: 'motion', options: toOpts(MOTION_META), show: paged },
        { kind: 'select', key: 'motionOut', label: 'Outgoing slide', show: paged, options: [{ value: '', label: 'Same as incoming' }, ...MOTION_META.map((m) => ({ value: m.id, label: m.label }))], hint: 'Give the leaving slide its own exit.' },
      ] },
      { id: 'direction', label: 'Direction', controls: [
        { kind: 'direction', key: 'angle', label: 'Travel direction', show: paged },
        { kind: 'segment', key: 'fx.origin', label: 'Transform origin', show: paged, options: ['center', 'top', 'bottom', 'left', 'right'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })) },
        range('fx.speed', 'Scroll speed', 10, 300, { unit: 'px/s', show: (p) => p.layout === 'marquee' }),
        toggle('fx.reverse', 'Reverse direction', { show: (p) => p.layout === 'marquee' }),
        { kind: 'note', text: 'Direction only applies to the paged layouts and the marquee.', show: (p) => !isPaged(p.layout) && p.layout !== 'marquee' },
      ] },
      { id: 'timing', label: 'Timing', controls: [
        range('duration', 'Duration', 250, 2400, { step: 50, unit: 'ms', show: tweenTiming }),
        range('fx.delay', 'Start delay', 0, 1000, { step: 20, unit: 'ms', show: (p) => p.layout !== 'marquee' }),
        range('fx.stagger', 'Stagger', 0, 300, { step: 10, unit: 'ms', show: (p) => p.layout !== 'marquee' && p.layout !== 'accordion' && p.layout !== 'spatial', hint: 'Cards farther from the active one start later.' },),
        { kind: 'note', text: 'Spring physics sets its own duration — tune it in Dynamics.', show: (p) => p.layout !== 'marquee' && usesSpring(p) },
      ] },
      { id: 'easing', label: 'Easing', nested: true, summary: (p) => (usesSpring(p) ? 'Spring physics' : p.easing), controls: [
        { kind: 'select', key: 'easing', label: 'Curve', options: EASING_OPTS, show: tweenTiming },
        { kind: 'curve', show: (p) => tweenTiming(p) && p.easing === 'Custom' },
        range('fx.overshoot', 'Overshoot', 0, 100, { unit: '%', show: (p) => tweenTiming(p) && (p.easing === 'Back' || p.easing === 'Spring') }),
        { kind: 'note', text: 'Easing curves apply to timed motion. This project uses spring physics (see Dynamics).', show: (p) => p.layout !== 'marquee' && usesSpring(p) },
      ] },
      { id: 'dynamics', label: 'Dynamics', controls: [
        toggle('fx.spring', 'Spring physics', { show: (p) => p.layout !== 'marquee' }),
        range('fx.stiffness', 'Stiffness', 40, 600, { show: usesSpring }), range('fx.damping', 'Damping', 4, 60, { show: usesSpring, hint: 'Lower damping = more bounce.' }),
        toggle('fx.momentum', 'Momentum on release', { show: (p) => anyInput(p) && p.layout !== 'marquee' }),
        range('fx.inertia', 'Inertia', 0, 100, { unit: '%', show: (p) => anyInput(p) && p.fx.momentum && p.layout !== 'marquee' }),
      ] },
      { id: 'advanced', label: 'Advanced', controls: [
        range('fx.intensity', 'Intensity', 0, 200, { unit: '%', show: usesIntensity, hint: 'Scales rotation, scale and travel effects.' }),
        range('fx.depth', 'Depth', 0, 200, { unit: '%', show: usesDepth }),
        range('fx.blur', 'Blur amount', 0, 30, { unit: 'px', show: usesBlur }),
        { kind: 'note', text: 'This layout/transition has no extra tuning — everything it reads is in Timing and Dynamics.', show: (p) => !usesIntensity(p) && !usesDepth(p) && !usesBlur(p) },
      ] },
    ],
  },
  {
    id: 'style', label: 'Style', icon: Palette, subs: [
      { id: 'themes', label: 'Themes', custom: 'themes' },
      { id: 'cards', label: 'Cards', controls: [
        { kind: 'select', key: 'look.cardStyle', label: 'Card style', options: CARD_STYLE_OPTS },
        range('look.frame', 'Frame width', 0, 12, { unit: '%', show: framed, hint: 'Border thickness as a share of card width.' }),
        range('look.glow', 'Edge glow', 0, 100, { unit: '%', show: (p) => p.look.cardStyle === 'glow' }),
        range('look.reflect', 'Floor reflection', 0, 100, { unit: '%', hint: 'Mirrors each card below it. Shown in Chrome, Edge and Safari.' }),
        range('look.radius', 'Corner radius', 0, 48, { unit: 'px' }), range('look.shadow', 'Shadow', 0, 100, { unit: '%' }),
        toggle('look.border', 'Hairline border'), toggle('look.sheen', 'Glass sheen'), { kind: 'color', key: 'look.stage', label: 'Stage background' },
      ] },
      { id: 'images', label: 'Images', nested: true, summary: (p) => `Overlay ${p.look.overlay}%`, controls: [
        range('look.overlay', 'Text overlay', 0, 100, { unit: '%', show: (p) => p.layers.overlay }), range('look.brightness', 'Image brightness', 50, 140, { unit: '%' }),
      ] },
      { id: 'type', label: 'Typography', controls: [
        { kind: 'segment', key: 'look.font', label: 'Typeface', options: [{ value: 'sans', label: 'Sans' }, { value: 'serif', label: 'Serif' }, { value: 'mono', label: 'Mono' }] },
        range('look.titleScale', 'Headline size', 60, 150, { unit: '%' }),
        { kind: 'segment', key: 'look.align', label: 'Text alignment', options: [{ value: 'start', label: 'Left' }, { value: 'center', label: 'Center' }, { value: 'end', label: 'Right' }] },
        { kind: 'segment', key: 'look.valign', label: 'Text position', options: [{ value: 'top', label: 'Top' }, { value: 'center', label: 'Middle' }, { value: 'end', label: 'Bottom' }] },
      ] },
      { id: 'effects', label: 'Effects', controls: [range('look.vignette', 'Vignette', 0, 100, { unit: '%' })] },
      { id: 'layers', label: 'Layers', controls: [
        toggle('layers.image', 'Background image'), toggle('layers.overlay', 'Color overlay'), toggle('layers.eyebrow', 'Eyebrow'), toggle('layers.title', 'Heading'),
        toggle('layers.body', 'Description'), toggle('layers.cta', 'Call to action'), toggle('layers.index', 'Slide counter'),
      ] },
    ],
  },
  {
    id: 'spatial', label: '3D', icon: Box, subs: [
      { id: 'formation', label: 'Formation', nested: true, summary: (p) => (p.layout === 'spatial' ? (FORMATION_META.find((f) => f.id === p.spatial.formation)?.label ?? '') : 'Off'), controls: [
        gateNot3D,
        { kind: 'choice', key: 'spatial.formation', label: 'Formation', family: 'formation', options: toOpts(FORMATION_META), show: spatial },
        { kind: 'actions', label: 'Quick shapes', show: spatial, items: [
          { label: 'Compact', apply: patchSpatial({ radius: 46, cardW: 24, spacing: 32, pitch: 0 }) }, { label: 'Wide arc', apply: patchSpatial({ radius: 60, cardW: 26, spacing: 30, pitch: -4 }) },
          { label: 'Dramatic', apply: patchSpatial({ pitch: -18, activeScale: 125, depthFade: 70, lighting: 60, perspective: 900 }) }, { label: 'Gallery', apply: patchSpatial({ radius: 52, cardW: 28, spacing: 34, pitch: 0, depthFade: 45 }) },
        ] },
        { kind: 'note', text: 'Cylinder and Sphere look best with 6–8+ slides.', show: isFormation('cylinder', 'sphere') },
        { kind: 'note', text: 'Vortex, Cascade, Arc wheel and Isometric look best with 12+ slides — presets add sample slides for you.', show: isFormation('vortex', 'cascade', 'arc', 'isometric') },
      ] },
      { id: 'path', label: 'Custom path', nested: true, summary: (p) => `${p.spatial.customPath.length} points`, controls: [
        gateNot3D,
        toggle('spatial.pathSmooth', 'Smooth interpolation', { show: isFormation('custom') }),
        toggle('spatial.pathClosed', 'Close path', { show: isFormation('custom') }),
        toggle('spatial.pathReverse', 'Reverse direction', { show: isFormation('custom') }),
        { kind: 'actions', label: 'Path presets', show: isFormation('custom'), items: [
          { label: 'Arc', apply: (p) => ({ ...p, spatial: { ...p.spatial, customPath: [{x:-44,y:8,z:-10},{x:-22,y:22,z:-20},{x:0,y:26,z:-28},{x:22,y:22,z:-20},{x:44,y:8,z:-10}] } }) },
          { label: 'S curve', apply: (p) => ({ ...p, spatial: { ...p.spatial, customPath: [{x:-44,y:-10,z:-10},{x:-22,y:18,z:-30},{x:0,y:-12,z:-16},{x:22,y:18,z:-30},{x:44,y:-10,z:-10}] } }) },
          { label: 'Wave', apply: (p) => ({ ...p, spatial: { ...p.spatial, customPath: [{x:-44,y:-16,z:0},{x:-22,y:16,z:-12},{x:0,y:-16,z:-24},{x:22,y:16,z:-12},{x:44,y:-16,z:0}] } }) },
          { label: 'Helix', apply: (p) => ({ ...p, spatial: { ...p.spatial, customPath: [{x:-30,y:-24,z:-20},{x:-38,y:-8,z:-40},{x:0,y:10,z:-60},{x:38,y:26,z:-40},{x:30,y:42,z:-20}] } }) },
        ] },
        { kind: 'actions', label: 'Path points', show: isFormation('custom'), items: [
          { label: 'Add point', apply: (p) => ({ ...p, spatial: { ...p.spatial, customPath: [...p.spatial.customPath, { x: 0, y: 0, z: -(p.spatial.customPath.length * 4) }] } }) },
          { label: 'Remove last', apply: (p) => ({ ...p, spatial: { ...p.spatial, customPath: p.spatial.customPath.length > 2 ? p.spatial.customPath.slice(0, -1) : p.spatial.customPath } }) },
          { label: 'Reset', apply: (p) => ({ ...p, spatial: { ...p.spatial, customPath: defaultSpatial().customPath } }) },
        ] },
        { kind: 'note', text: 'Edit exact point coordinates in project JSON or select custom path presets. Points are distributed by arc distance at preview time.' },
      ] },
      { id: 'geometry', label: 'Geometry', controls: [
        gateNot3D,
        range('spatial.gridRows', 'Grid rows', 1, 8, { unit: '', show: isFormation('grid') }),
        range('spatial.gridCols', 'Grid columns', 1, 12, { unit: '', show: isFormation('grid') }),
        range('spatial.horizontalGap', 'Horizontal gap', 0, 30, { unit: '%', show: isFormation('grid', 'stack', 'depth') }),
        range('spatial.verticalGap', 'Vertical gap', 0, 30, { unit: '%', show: isFormation('grid', 'stack') }),
        range('spatial.depthGap', 'Depth gap', 0, 30, { unit: '%', show: isFormation('grid', 'stack', 'depth') }),
        range('spatial.radius', 'Radius', 10, 90, { unit: '%', show: isFormation('ring', 'helix', 'spiral', 'orbit', 'sphere', 'multi', 'tunnel', 'wave', 'arc', 'vortex') }),
        range('spatial.vRadius', 'Vertical radius', 0, 60, { unit: '%', show: isFormation('orbit', 'arc') }),
        range('spatial.cardW', 'Card width', 6, 70, { unit: '%', show: spatial }), range('spatial.cardH', 'Card height', 10, 90, { unit: '%', show: spatial }),
        range('spatial.spacing', 'Angular spacing', 0, 120, { unit: '°', fmt: (v) => (v === 0 ? 'Auto' : `${v}°`), show: isFormation('ring', 'helix', 'spiral', 'orbit', 'multi', 'arc', 'vortex'), hint: 'Auto spreads every slide around the full circle.' }),
        range('spatial.spacing', 'Step spacing', 0, 120, { unit: '%', show: isFormation('cascade', 'isometric'), hint: 'Horizontal step between cards, as a share of card width.' }),
        range('spatial.elevation', 'Height offset', -40, 40, { unit: '%', show: spatial }),
        range('spatial.rise', 'Rise per slide', -40, 40, { unit: '%', show: isFormation('helix', 'spiral') }),
        range('spatial.rise', 'Step height', -40, 40, { unit: '%', show: isFormation('cascade', 'isometric'), hint: 'Vertical step between cards.' }),
        range('spatial.depthStep', 'Depth step', 0, 60, { unit: '%', show: isFormation('cascade', 'vortex'), hint: 'How far each card sits behind the last, as a share of card width.' }),
        range('spatial.amplitude', 'Wave amplitude', 0, 40, { unit: '%', show: isFormation('wave') }),
        range('spatial.twist', 'Twist per slide', -60, 60, { unit: '°', show: isFormation('tunnel') }),
        range('spatial.cardYaw', 'Card turn', -85, 85, { unit: '°', show: spatial, hint: 'Extra turn on every card — slanted plates, skewed tiles.' }),
        range('spatial.cardPitch', 'Card tip', -85, 85, { unit: '°', show: spatial }),
        range('gap', 'Panel gap', 0, 48, { unit: 'px', show: isFormation('cylinder') }),
      ] },
      { id: 'camera', label: 'Camera', nested: true, summary: (p) => (p.layout === 'spatial' ? `${p.spatial.perspective}px · ${p.spatial.pitch}°` : 'Off'), controls: [
        gateNot3D,
        range('spatial.perspective', 'Perspective', 300, 3000, { step: 50, unit: 'px', show: spatial }), range('spatial.distance', 'Camera distance', -800, 800, { step: 10, unit: 'px', show: spatial }),
        range('spatial.pitch', 'Tilt (pitch)', -75, 75, { unit: '°', show: spatial }), range('spatial.yaw', 'Turn (yaw)', -180, 180, { unit: '°', show: spatial }), range('spatial.roll', 'Roll', -45, 45, { unit: '°', show: spatial }),
        range('spatial.mouseTilt', 'Pointer tilt', 0, 30, { unit: '°', show: spatial, hint: 'Set to 0° to disable pointer-driven camera tilt.' }),
        range('spatial.mouseDepth', 'Pointer depth', 0, 200, { unit: 'px', show: spatial, hint: 'Adds pointer-linked depth parallax to the 3D cards. Set to 0 to disable.' }),
      ] },
      { id: 'rotation', label: 'Rotation', controls: [
        gateNot3D,
        { kind: 'segment', key: 'spatial.orientation', label: 'Card orientation', show: spatial, options: [
          { value: 'formation', label: 'Formation' }, { value: 'camera', label: 'Face camera' }, { value: 'path', label: 'Follow path' },
          { value: 'tangent', label: 'Tangent' }, { value: 'center', label: 'Look at center' }, { value: 'manual', label: 'Manual' },
        ] },
        { kind: 'segment', key: 'spatial.facing', label: 'Card facing', show: isFormation('ring', 'cylinder', 'helix', 'spiral', 'orbit', 'multi', 'arc'), options: [{ value: 'out', label: 'Outward' }, { value: 'in', label: 'Inside view' }, { value: 'front', label: 'Always front' }],
          hint: 'Inside view puts the camera in the ring: a concave, curved-screen panorama.' },
        range('nav.sensitivity', 'Rotation sensitivity', 40, 250, { unit: '%', show: spatial }),
        toggle('spatial.snap', 'Snap to slide', { show: spatial }), toggle('fx.momentum', 'Momentum', { show: spatial }), range('fx.inertia', 'Inertia', 0, 100, { unit: '%', show: (p) => p.layout === 'spatial' && p.fx.momentum }),
      ] },
      { id: 'depth', label: 'Depth', controls: [
        gateNot3D,
        range('spatial.active.scale', 'Active scale', 70, 170, { unit: '%', show: spatial }),
        range('spatial.active.z', 'Active Z offset', -200, 300, { unit: 'px', show: spatial }),
        range('spatial.active.opacity', 'Active opacity', 0, 100, { unit: '%', show: spatial }),
        range('spatial.active.blur', 'Active blur', 0, 12, { unit: 'px', show: spatial }),
        range('spatial.neighbor.scale', 'Neighbor scale', 70, 170, { unit: '%', show: spatial }),
        range('spatial.neighbor.z', 'Neighbor Z offset', -200, 300, { unit: 'px', show: spatial }),
        range('spatial.neighbor.opacity', 'Neighbor opacity', 0, 100, { unit: '%', show: spatial }),
        range('spatial.neighbor.blur', 'Neighbor blur', 0, 12, { unit: 'px', show: spatial }),
        range('spatial.distant.scale', 'Distant scale', 70, 170, { unit: '%', show: spatial }),
        range('spatial.distant.z', 'Distant Z offset', -200, 300, { unit: 'px', show: spatial }),
        range('spatial.distant.opacity', 'Distant opacity', 0, 100, { unit: '%', show: spatial }),
        range('spatial.distant.blur', 'Distant blur', 0, 12, { unit: 'px', show: spatial }),
        range('spatial.depthFade', 'Depth fade', 0, 100, { unit: '%', show: spatial }), range('spatial.depthBlur', 'Depth blur', 0, 12, { unit: 'px', show: spatial, hint: 'Blur is GPU-heavy — keep low on mobile.' }),
        range('spatial.lighting', 'Depth shading', 0, 90, { unit: '%', show: spatial }), range('spatial.activeScale', 'Active scale', 90, 170, { unit: '%', show: spatial }), range('spatial.activeLift', 'Active lift', 0, 300, { unit: 'px', show: spatial }),
      ] },
      { id: 'interaction', label: 'Interaction', controls: [
        gateNot3D, toggle('spatial.clickFocus', 'Click a card to focus', { show: spatial }),
        toggle('nav.drag', 'Mouse drag to rotate', { show: spatial }), toggle('nav.touch', 'Touch swipe to rotate', { show: spatial }), toggle('nav.wheel', 'Touchpad & wheel', { show: spatial }),
        toggle('spatial.pauseHover', 'Pause on hover', { show: autoRotating }),
      ] },
      { id: 'animation', label: 'Animation', controls: [
        gateNot3D, toggle('spatial.autoRotate', 'Auto-rotate', { show: spatial }), range('spatial.speed', 'Rotation speed', 2, 120, { unit: '°/s', show: autoRotating }), toggle('spatial.reverse', 'Reverse', { show: autoRotating }),
      ] },
      { id: 'appearance', label: 'Appearance', controls: [
        gateNot3D, toggle('spatial.backface', 'Show card backs', { show: spatial }), range('look.shadow', 'Shadow', 0, 100, { unit: '%', show: spatial }),
      ] },
    ],
  },
  { id: 'presets', label: 'Presets', icon: Sparkles, subs: [{ id: 'library', label: 'Library', custom: 'presets' }] },
  {
    id: 'settings', label: 'Settings', icon: Settings2, subs: [
      { id: 'autoplay', label: 'Autoplay', controls: [
        toggle('autoplay', 'Autoplay'), range('interval', 'Interval', 1200, 8000, { step: 200, unit: 'ms', show: (p) => p.autoplay && !autoRotating(p) && p.layout !== 'marquee' }),
        toggle('nav.pauseOnHover', 'Pause on hover', { show: (p) => p.layout !== 'spatial' }),
        { kind: 'note', text: 'Spatial 3D auto-rotate is configured in the 3D tab.', show: autoRotating },
      ] },
      { id: 'loop', label: 'Loop', controls: [toggle('loop', 'Loop slides', { show: (p) => p.layout !== 'accordion' && p.layout !== 'marquee' && p.layout !== 'spatial' }), toggle('seamlessLoop', 'Seamless loop', { show: (p) => p.loop && !['accordion', 'marquee', 'spatial'].includes(p.layout) }),
        { kind: 'note', text: 'This layout always loops (or never does) by design.', show: (p) => ['accordion', 'marquee', 'spatial'].includes(p.layout) }] },
      { id: 'responsive', label: 'Responsive', nested: true, summary: (p) => (p.responsive.on ? `Below ${p.responsive.breakpoint}px` : 'Off'), controls: [
        toggle('responsive.on', 'Adapt on small screens', { hint: 'Measured on the carousel itself, so it also reacts inside narrow containers.' }),
        range('responsive.breakpoint', 'Breakpoint', 320, 900, { step: 10, unit: 'px', show: (p) => p.responsive.on }),
        { kind: 'select', key: 'responsive.mobile.layout', label: 'Layout on small screens', show: (p) => p.responsive.on, options: [{ value: '', label: 'Same as desktop' }, ...LAYOUT_META.map((l) => ({ value: l.id, label: l.label }))] },
        { kind: 'select', key: 'responsive.mobile.visible', label: 'Visible cards (Multi-card)', show: (p) => p.responsive.on, options: [{ value: 0, label: 'Same as desktop' }, { value: 2, label: '2' }, { value: 3, label: '3' }] },
        { kind: 'select', key: 'responsive.mobile.gap', label: 'Card gap', show: (p) => p.responsive.on, options: [{ value: -1, label: 'Same as desktop' }, { value: 0, label: '0 px' }, { value: 8, label: '8 px' }, { value: 12, label: '12 px' }, { value: 16, label: '16 px' }] },
        range('responsive.mobile.intensity', 'Motion intensity', 0, 200, { unit: '%', show: (p) => p.responsive.on }),
        toggle('responsive.mobile.arrows', 'Show arrow buttons', { show: (p) => p.responsive.on }),
      ] },
      { id: 'a11y', label: 'Accessibility', controls: [
        { kind: 'note', text: 'Built in, always on: ARIA carousel roles, keyboard arrows (toggle in Navigation), a Pause control whenever autoplay is enabled, off-screen pausing, and prefers-reduced-motion support (motion jumps instead of animating, autoplay and marquee stop).' },
      ] },
      { id: 'reset', label: 'Reset', controls: [
        { kind: 'actions', label: 'Reset a group to its defaults', items: [
          { label: 'Motion', apply: (p) => ({ ...p, fx: defaultFx(), easing: 'Ease out', duration: 720, motionOut: '', bezier: [0.22, 0.75, 0.25, 1] }) },
          { label: '3D', apply: (p) => ({ ...p, spatial: defaultSpatial() }) }, { label: 'Style', apply: (p) => ({ ...p, look: defaultLook() }) },
        ] },
      ] },
    ],
  },
];
