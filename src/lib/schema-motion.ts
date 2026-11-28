import { CATEGORIES as BASE_CATEGORIES, type Cat, type Ctl, type Opt, type Sub } from './schema';
import { isPaged, motionKit, type Project } from './model';
import { clearMotion, patchMotion } from './motion-presets';
import type { MotionProfile } from './motion-types';

/**
 * Motion Engine controls. They live in their own module so schema.ts stays readable, and they are merged into the Motion tab here.
 * Both the desktop inspector and the mobile sheet render `CATEGORIES` from this file, so a control can never exist on one surface only.
 *
 * Classic (legacy) sub-groups are shown while a project has no `mo` profile; the engine groups replace them once it is on.
 */
type Gate = (p: Project) => boolean;
export type XSub = Omit<Sub, 'custom'> & { custom?: Sub['custom'] | 'motion'; show?: Gate };
export type XCat = Omit<Cat, 'subs'> & { subs: XSub[] };

const mo = (p: Project) => p.mo as MotionProfile;
const engine: Gate = (p) => !!p.mo;
const pagedEngine: Gate = (p) => isPaged(p.layout);

const R = (key: string, label: string, min: number, max: number, extra: Partial<Extract<Ctl, { kind: 'range' }>> = {}): Ctl => ({ kind: 'range', key, label, min, max, ...extra });
const T = (key: string, label: string, extra: Partial<{ show: Gate; hint: string | ((p: Project) => string) }> = {}): Ctl => ({ kind: 'toggle', key, label, ...extra });
const S = (key: string, label: string, options: Opt[], extra: Partial<{ show: Gate; hint: string | ((p: Project) => string) }> = {}): Ctl => ({ kind: 'select', key, label, options, ...extra });
const G = (key: string, label: string, options: Opt[], extra: Partial<{ show: Gate; hint: string | ((p: Project) => string) }> = {}): Ctl => ({ kind: 'segment', key, label, options, ...extra });
const N = (text: string, show?: Gate): Ctl => ({ kind: 'note', text, show });
const A = (label: string, items: { label: string; apply: (p: Project) => Project }[], show?: Gate): Ctl => ({ kind: 'actions', label, items, show });
const o = (v: string, label?: string): Opt => ({ value: v, label: label ?? v });
const pct = (v: number) => `${Math.round(v * 100)}%`;
const times = (v: number) => `${v.toFixed(2)}×`;
const patch = (x: Record<string, unknown>) => (p: Project): Project => patchMotion(p, x);

// ---------- easing vocabulary ----------
const EASE_OPTS: Opt[] = [
  o('linear', 'Linear'), o('ease', 'Ease'), o('easeIn', 'Ease in'), o('easeOut', 'Ease out'), o('easeInOut', 'Ease in-out'),
  o('quadOut', 'Quad out'), o('quadInOut', 'Quad in-out'), o('cubicOut', 'Cubic out'), o('cubicInOut', 'Cubic in-out'), o('quartOut', 'Quart out'), o('quartInOut', 'Quart in-out'), o('quintOut', 'Quint out'), o('quintInOut', 'Quint in-out'),
  o('sineOut', 'Sine out'), o('sineInOut', 'Sine in-out'), o('circOut', 'Circ out'), o('circInOut', 'Circ in-out'), o('expoOut', 'Expo out'), o('expoInOut', 'Expo in-out'),
  o('backOut', 'Back out (overshoot)'), o('backInOut', 'Back in-out'), o('elasticOut', 'Elastic out'), o('bounceOut', 'Bounce out'),
  o('spring', 'Spring (custom damping)'), o('under', 'Spring · underdamped'), o('critical', 'Spring · critical'), o('over', 'Spring · overdamped'), o('inertia', 'Inertia'), o('bezier', 'Cubic bezier'),
  o('quadIn', 'Quad in'), o('cubicIn', 'Cubic in'), o('quartIn', 'Quart in'), o('quintIn', 'Quint in'), o('sineIn', 'Sine in'), o('circIn', 'Circ in'), o('expoIn', 'Expo in'), o('backIn', 'Back in'),
  o('elasticIn', 'Elastic in'), o('elasticInOut', 'Elastic in-out'), o('bounceIn', 'Bounce in'), o('bounceInOut', 'Bounce in-out'),
];
const BEZIERS: { label: string; b: number[] }[] = [
  { label: 'Soft out', b: [0.22, 0.75, 0.25, 1] }, { label: 'Snappy', b: [0.16, 1, 0.3, 1] }, { label: 'Gentle', b: [0.4, 0, 0.2, 1] }, { label: 'Anticipate', b: [0.6, -0.28, 0.735, 0.045] }, { label: 'Overshoot', b: [0.34, 1.56, 0.64, 1] },
];
const easeControls = (base: string, label: string, show: Gate = () => true): Ctl[] => {
  const t = (p: Project) => String(getIn(p, `${base}.t`));
  const has = (...ids: string[]): Gate => (p) => show(p) && ids.some((i) => t(p).startsWith(i) || t(p) === i);
  return [
    S(`${base}.t`, label, EASE_OPTS, { show }),
    R(`${base}.os`, 'Overshoot', 0, 4, { step: 0.05, fmt: times, show: has('back') }),
    R(`${base}.amp`, 'Elastic amplitude', 1, 4, { step: 0.05, fmt: times, show: has('elastic') }),
    R(`${base}.per`, 'Elastic period', 0.1, 1.5, { step: 0.05, show: has('elastic') }),
    R(`${base}.z`, 'Damping ratio', 0.05, 3, { step: 0.05, show: (p) => show(p) && t(p) === 'spring', hint: '< 1 bounces · 1 critical · > 1 creeps in.' }),
    R(`${base}.z`, 'Bounce damping', 0.1, 0.8, { step: 0.05, show: (p) => show(p) && t(p) === 'under' }),
    R(`${base}.z`, 'Creep damping', 1.3, 3, { step: 0.05, show: (p) => show(p) && t(p) === 'over' }),
    A('Cubic-bezier curves', BEZIERS.map((c) => ({ label: c.label, apply: (p: Project) => patchMotion(p, setBase(base, { t: 'bezier', b: c.b })) })), (p) => show(p) && t(p) === 'bezier'),
  ];
};
const getIn = (p: Project, path: string): unknown => path.split('.').reduce<unknown>((a, k) => (a == null ? undefined : (a as Record<string, unknown>)[k]), p);
/** `mo.time.e` → { time: { e: v } } so a deep-merge patch lands on the right node. */
const setBase = (base: string, v: Record<string, unknown>): Record<string, unknown> => {
  const parts = base.replace(/^mo\./, '').split('.');
  return parts.reduceRight<Record<string, unknown>>((acc, k) => ({ [k]: acc }), v);
};

// ---------- transform roles (incoming / outgoing) ----------
const REVEAL_OPTS: Opt[] = [o('none', 'None'), o('wipe', 'Wipe'), o('circle', 'Iris'), o('blinds', 'Blinds'), o('wave', 'Liquid wave')];
const GROUPS: { id: string; label: string }[] = [{ id: 'move', label: 'Move' }, { id: 'depth', label: 'Depth' }, { id: 'rot', label: 'Rotate' }, { id: 'scale', label: 'Scale' }, { id: 'fade', label: 'Fade' }, { id: 'blur', label: 'Blur' }, { id: 'reveal', label: 'Reveal' }];
const roleControls = (r: 'enter' | 'exit'): Ctl[] => {
  const k = (f: string) => `mo.${r}.${f}`, rv = (p: Project) => mo(p)[r].rv.t;
  return [
    N('Transitions apply to Standard, Hero and Vertical. Other layouts use Card roles (below) on top of their own geometry.', (p) => !pagedEngine(p)),
    R(k('dist'), 'Travel', -400, 400, { unit: '%', hint: 'Along the travel direction. Mirrors with the side the card is on.' }),
    R(k('x'), 'Shift X', -300, 300, { unit: '%' }), R(k('y'), 'Shift Y', -300, 300, { unit: '%' }), R(k('z'), 'Depth', -1500, 1500, { step: 10, unit: 'px' }),
    R(k('rx'), 'Rotate X', -720, 720, { unit: '°' }), R(k('ry'), 'Rotate Y', -720, 720, { unit: '°' }), R(k('rz'), 'Rotate Z', -720, 720, { unit: '°' }),
    R(k('rt'), 'Turn along travel', -720, 720, { unit: '°', hint: 'Flips about the axis perpendicular to the travel direction.' }),
    R(k('s'), 'Scale', 0.05, 4, { step: 0.01, fmt: times }), R(k('sx'), 'Scale X', 0.05, 4, { step: 0.01, fmt: times }), R(k('sy'), 'Scale Y', 0.05, 4, { step: 0.01, fmt: times }),
    R(k('o'), 'Opacity', 0, 1, { step: 0.01, fmt: pct }), R(k('bl'), 'Blur', 0, 40, { unit: 'px' }),
    R(k('pe'), 'Card perspective', 0, 4000, { step: 50, fmt: (v) => (v === 0 ? 'Off' : `${v}px`) }),
    R(k('kx'), 'Skew X', -80, 80, { unit: '°' }), R(k('ky'), 'Skew Y', -80, 80, { unit: '°' }),
    G(k('org'), 'Origin', ['center', 'top', 'bottom', 'left', 'right'].map((v) => o(v, v[0].toUpperCase() + v.slice(1)))),
    S(k('rv.t'), 'Reveal mask', REVEAL_OPTS),
    R(k('rv.ang'), 'Mask angle', -180, 180, { unit: '°', show: (p) => rv(p) === 'wipe' || rv(p) === 'wave' }),
    R(k('rv.amp'), 'Wave depth', 0, 300, { unit: '%', show: (p) => rv(p) === 'wave' }), R(k('rv.sl'), 'Slats', 2, 24, { show: (p) => rv(p) === 'blinds' }),
    R(k('bg'), 'Image parallax', -200, 200, { unit: '%', hint: 'Background offset as a share of the card’s travel.' }), R(k('bgs'), 'Image zoom', 1, 2, { step: 0.01, fmt: times }), R(k('cp'), 'Text parallax', -200, 200, { unit: '%' }),
    G(k('zi'), 'Stacking', [o('auto', 'Auto'), o('top', 'On top'), o('base', 'Beneath')]),
  ];
};
const sequenceControls: Ctl[] = [
  N('Each property group moves inside its own window of the transition. Delay + length decide when it starts and ends; the curve shapes it. Defaults: everything together, linear.'),
  ...(['enter', 'exit'] as const).flatMap((r): Ctl[] => [
    G(`mo.${r}.play`, r === 'enter' ? 'Incoming · order' : 'Outgoing · order', [o('f', 'Forward'), o('r', 'Reversed'), o('y', 'Mirrored')], { hint: 'Reversed plays the sequence back to front. Mirrored reverses only the outgoing slide.' }),
    R(`mo.${r}.hold`, r === 'enter' ? 'Incoming · hold' : 'Outgoing · hold', 0, 90, { unit: '%', hint: 'Finish early and hold the end state.' }),
    R(`mo.${r}.rep`, r === 'enter' ? 'Incoming · repeats' : 'Outgoing · repeats', 1, 8, { hint: 'Repeats each group’s progress inside its window (a stutter), landing on the end state.' }),
    S(`mo.${r}.e.t`, r === 'enter' ? 'Incoming · overall curve' : 'Outgoing · overall curve', EASE_OPTS),
    ...GROUPS.flatMap((g): Ctl[] => {
      const pre = `mo.${r}.tm.${g.id}`, tag = `${r === 'enter' ? 'In' : 'Out'} · ${g.label}`;
      return [R(`${pre}.dl`, `${tag} delay`, 0, 95, { unit: '%' }), R(`${pre}.du`, `${tag} length`, 5, 100, { unit: '%' }), S(`${pre}.e.t`, `${tag} curve`, EASE_OPTS)];
    }),
  ]),
];

// ---------- card roles (non-paged formations) ----------
const ROLE_NAMES: { id: string; label: string }[] = [{ id: 'act', label: 'Active' }, { id: 'prev', label: 'Previous' }, { id: 'next', label: 'Next' }, { id: 'bg', label: 'Background' }, { id: 'far', label: 'Far' }];
const roleLayerControls: Ctl[] = [
  N('Layers add to any layout’s own geometry: Active at the centre, Previous / Next one step away, Background two steps, Far beyond. Weights blend smoothly while moving.'),
  ...ROLE_NAMES.flatMap((r): Ctl[] => {
    const k = (f: string) => `mo.roles.${r.id}.${f}`;
    return [
      R(k('dist'), `${r.label} · travel`, -300, 300, { unit: '%' }), R(k('y'), `${r.label} · shift Y`, -300, 300, { unit: '%' }), R(k('z'), `${r.label} · depth`, -1500, 1500, { step: 10, unit: 'px' }),
      R(k('ry'), `${r.label} · turn`, -360, 360, { unit: '°' }), R(k('rz'), `${r.label} · roll`, -360, 360, { unit: '°' }),
      R(k('s'), `${r.label} · scale`, 0.05, 4, { step: 0.01, fmt: times }), R(k('o'), `${r.label} · opacity`, 0, 1, { step: 0.01, fmt: pct }), R(k('bl'), `${r.label} · blur`, 0, 40, { unit: 'px' }),
    ];
  }),
];

// ---------- physics ----------
const PHYS_LABEL: Record<string, string> = { soft: 'Soft', smooth: 'Smooth', heavy: 'Heavy', snappy: 'Snappy', bouncy: 'Bouncy', elastic: 'Elastic', fluid: 'Fluid', mechanical: 'Mechanical', cinematic: 'Cinematic' };
const physProfiles = (): { label: string; apply: (p: Project) => Project }[] => {
  const prof = motionKit().PHYS_PROFILES as Record<string, { k: number; c: number; m: number }>;
  return Object.keys(prof).map((id) => ({ label: PHYS_LABEL[id] ?? id, apply: patch({ phys: { prof: id, ...prof[id] } }) }));
};
const dampingRatio = (p: Project) => { const x = mo(p).phys; return x.c / (2 * Math.sqrt(x.k * x.m)); };

// ---------- the Motion tab ----------
const E_SPRING: Gate = (p) => mo(p).time.m === 'spring';
const E_TWEEN: Gate = (p) => mo(p).time.m === 'tween';
const dirSrc: Gate = (p) => mo(p).dir.src !== 'none';
const pathOn: Gate = (p) => mo(p).path.on;
const pt = (...t: string[]): Gate => (p) => pathOn(p) && t.includes(mo(p).path.t);
const secOn: Gate = (p) => mo(p).sec.on;
const camOn: Gate = (p) => mo(p).cam.on;
const stMode = (...m: string[]): Gate => (p) => m.includes(mo(p).st.m);

const ENGINE_SUBS: XSub[] = [
  { id: 'engine', label: 'Engine', custom: 'motion', summary: (p) => (p.mo ? p.mo.label || 'Motion engine' : 'Classic'), controls: [
    N('Classic motion is on. Turn the engine on to unlock composable transitions, physics, stagger, paths, secondary motion and a camera. Your current look carries over.', (p) => !p.mo),
    A('Motion engine', [{ label: 'Turn on (keep current look)', apply: (p) => patchMotion(p, {}) }], (p) => !p.mo),
    A('Motion engine', [{ label: 'Back to classic motion', apply: clearMotion }], engine),
    R('mo.I', 'Master intensity', 0, 200, { unit: '%', show: engine, hint: 'Not a blind multiplier: travel scales linearly, rotation sub-linearly, depth is capped to the lens, overshoot is softened, blur is capped.' }),
    G('mo.rm', 'Reduced motion', [o('jump', 'Instant'), o('fade', 'Crossfade')], { show: engine, hint: 'What people who ask their device for less motion get.' }),
  ] },
  { id: 'mdir', label: 'Direction', show: engine, controls: [
    S('mo.dir.p', 'Direction', [o('angle', 'Free angle'), o('left', 'Left'), o('right', 'Right'), o('up', 'Up'), o('down', 'Down'), o('tl', 'Up-left'), o('tr', 'Up-right'), o('bl', 'Down-left'), o('br', 'Down-right'), o('fwd', 'Forward (depth)'), o('back', 'Backward (depth)'), o('cw', 'Clockwise'), o('ccw', 'Counter-clockwise')]),
    { kind: 'direction', key: 'mo.dir.a', label: 'Travel angle', show: (p) => mo(p).dir.p === 'angle' },
    R('mo.dir.st', 'Strength', 0, 300, { unit: '%' }), T('mo.dir.inv', 'Invert'),
    G('mo.dir.nav', 'Back / forward', [o('mirror', 'Mirror'), o('same', 'Same way'), o('split', 'Own angle')], { hint: 'Mirror: going back reverses the motion. Same way: always travels one way. Own angle: going back uses its own angle.' }),
    { kind: 'direction', key: 'mo.dir.ab', label: 'Going-back angle', show: (p) => mo(p).dir.nav === 'split' },
    S('mo.dir.src', 'Dynamic direction', [o('none', 'Off'), o('pointer', 'Follow pointer'), o('velocity', 'Follow flick'), o('card', 'Away from centre'), o('formation', 'Follow formation')], { hint: 'Blends the direction toward a live source.' }),
    R('mo.dir.amt', 'Dynamic amount', 0, 100, { unit: '%', show: dirSrc }),
  ] },
  { id: 'min', label: 'Incoming', show: engine, nested: true, summary: (p) => `${Math.round(mo(p).enter.dist)}% travel`, controls: roleControls('enter') },
  { id: 'mout', label: 'Outgoing', show: engine, nested: true, summary: (p) => `${Math.round(mo(p).exit.dist)}% travel`, controls: roleControls('exit') },
  { id: 'mseq', label: 'Sequence', show: engine, nested: true, summary: () => '7 groups', controls: sequenceControls },
  { id: 'mtime', label: 'Timing', show: engine, controls: [
    G('mo.time.m', 'Driven by', [o('tween', 'Timed curve'), o('spring', 'Spring physics')]),
    R('mo.time.dur', 'Duration', 20, 400, { unit: '%', show: E_TWEEN, hint: (p) => `${Math.round((p.duration * mo(p).time.dur) / 100)} ms (project duration × this).` }),
    R('duration', 'Base duration', 250, 2400, { step: 50, unit: 'ms', show: E_TWEEN }),
    R('mo.time.dl', 'Start delay', 0, 2000, { step: 20, unit: 'ms' }),
    R('mo.time.de', 'Long-jump scaling', 0, 100, { unit: '%', hint: 'Jumping several slides takes a little longer (and the spring a little softer) instead of racing.' }),
  ] },
  { id: 'mease', label: 'Easing', show: engine, nested: true, summary: (p) => mo(p).time.e.t, controls: [
    N('Spring physics sets its own pace — tune it in Physics.', E_SPRING),
    ...easeControls('mo.time.e', 'Curve', E_TWEEN),
  ] },
  { id: 'mphys', label: 'Physics', show: engine, controls: [
    N('Physics drives the motion when "Driven by" is Spring physics (Timing). Drag release and momentum use the same constants.', (p) => !E_SPRING(p)),
    A('Feel', physProfiles()),
    R('mo.phys.k', 'Stiffness', 10, 1500, { step: 5 }), R('mo.phys.c', 'Damping', 0.5, 200, { step: 0.5, hint: (p) => `Damping ratio ${dampingRatio(p).toFixed(2)} — below 1 overshoots, above 1 creeps.` }),
    R('mo.phys.m', 'Mass', 0.2, 6, { step: 0.1 }), R('mo.phys.rest', 'Rest threshold', 10, 1000, { unit: '%', hint: 'How close to the target counts as arrived (measured in pixels, not slides).' }),
  ] },
  { id: 'mdrag', label: 'Momentum', show: engine, controls: [
    R('mo.drag.inertia', 'Inertia', 0, 150, { unit: '%' }), R('mo.drag.fr', 'Friction', 0.5, 12, { step: 0.1, hint: 'Higher stops sooner after a flick.' }),
    R('mo.drag.max', 'Max flick distance', 1, 99, { unit: ' slides', hint: 'Paged layouts always move one slide per flick.' }),
    R('mo.drag.edge', 'Edge resistance', 5, 100, { unit: '%', hint: 'How much of a pull past the first / last slide gets through.' }), R('mo.drag.ov', 'Overscroll limit', 0, 200, { unit: '%' }),
    R('mo.drag.snap', 'Snap threshold', 2, 50, { unit: '%', hint: 'How far a slow drag must travel to turn the page.' }), R('mo.drag.str', 'Snap strength', 25, 300, { unit: '%', hint: 'How firmly release pulls to the slide.' }),
    R('mo.drag.sm', 'Velocity smoothing', 0, 100, { unit: '%' }), R('mo.drag.imp', 'Release impulse', 0, 250, { unit: '%' }), T('mo.drag.aw', 'Direction-aware snap', { hint: 'Easier to continue the way you were moving than to reverse.' }),
  ] },
  { id: 'mstag', label: 'Stagger', show: engine, controls: [
    S('mo.st.m', 'Order', [o('dist', 'Distance from active'), o('dir', 'Direction of travel'), o('index', 'Slide index'), o('center', 'Centre out'), o('edge', 'Edges in'), o('ltr', 'Left to right'), o('rtl', 'Right to left'), o('ttb', 'Top to bottom'), o('btt', 'Bottom to top'), o('depth', 'Front to back'), o('radial', 'Radial'), o('spiral', 'Spiral'), o('rand', 'Random (seeded)'), o('seq', 'Custom sequence')]),
    R('mo.st.ms', 'Delay per step', 0, 400, { step: 5, unit: 'ms' }), R('mo.st.n', 'Span', 1, 8, { unit: ' steps', hint: 'Cards beyond this many steps share the last delay.' }),
    T('mo.st.rev', 'Reverse order'), R('mo.st.rnd', 'Randomness', 0, 100, { unit: '%' }), R('mo.st.seed', 'Random seed', 0, 9999, { show: stMode('rand') }),
    ...easeControls('mo.st.e', 'Delay curve'),
    N('Custom sequences are read from the project JSON (mo.st.seq: one delay rank per slide).', stMode('seq')),
  ] },
  { id: 'mpath', label: 'Path', show: engine, controls: [
    T('mo.path.on', 'Follow a motion path', { hint: 'Paged layouts: the transition travels along a curve instead of a straight line.' }),
    S('mo.path.t', 'Shape', [o('curve', 'Curve'), o('bezier', 'S-curve'), o('arc', 'Arc'), o('circle', 'Orbit loop'), o('spiral', 'Spiral in'), o('line', 'Straight line'), o('svg', 'SVG path')], { show: pathOn }),
    G('mo.path.mode', 'Mode', [o('add', 'Bend the travel'), o('replace', 'Replace the travel')], { show: pathOn, hint: 'Replace makes the path the whole route (its chord = the travel distance).' }),
    R('mo.path.amp', 'Bend', -200, 200, { unit: '%', show: pt('curve', 'bezier', 'arc') }), R('mo.path.amp2', 'Second bend', -200, 200, { unit: '%', show: pt('bezier') }),
    R('mo.path.turns', 'Turns', 0.25, 4, { step: 0.25, show: pt('circle', 'spiral') }),
    A('SVG path presets', [
      { label: 'Swoop', apply: patch({ path: { t: 'svg', svg: 'M0 0 C 20 -40 60 40 100 0' } }) }, { label: 'Hook', apply: patch({ path: { t: 'svg', svg: 'M0 0 C 40 -60 90 -40 100 0' } }) },
      { label: 'Zig-zag', apply: patch({ path: { t: 'svg', svg: 'M0 0 L 25 -20 L 50 20 L 75 -20 L 100 0' } }) }, { label: 'Loop', apply: patch({ path: { t: 'svg', svg: 'M0 0 C 30 -60 70 -60 60 -10 C 55 20 30 10 100 0' } }) },
    ], pt('svg')),
    N('Paste any SVG path data (M L H V C S Q T Z; arcs become straight lines) into mo.path.svg in the project JSON.', pt('svg')),
    R('mo.path.sc', 'Scale', 0, 300, { unit: '%', show: pathOn }), R('mo.path.rot', 'Rotate path', -180, 180, { unit: '°', show: pathOn }),
    R('mo.path.ox', 'Offset along', -200, 200, { unit: '%', show: pathOn }), R('mo.path.oy', 'Offset across', -200, 200, { unit: '%', show: pathOn }),
    R('mo.path.sp', 'Speed', 25, 400, { unit: '%', show: pathOn }), R('mo.path.pst', 'Start progress', 0, 90, { unit: '%', show: pathOn }),
    T('mo.path.rev', 'Flip across', { show: pathOn }), R('mo.path.ori', 'Turn along the path', 0, 100, { unit: '%', show: pathOn }), R('mo.path.tan', 'Tangent offset', -180, 180, { unit: '°', show: pathOn }),
  ] },
  { id: 'msec', label: 'Secondary', show: engine, controls: [
    T('mo.sec.on', 'Secondary motion', { hint: 'Follow-through, lean, wobble and trailing driven by how fast things move.' }),
    R('mo.sec.fl', 'Follow-through', 0, 200, { unit: '%', show: secOn }), R('mo.sec.lag', 'Follow lag', 20, 400, { unit: 'ms', show: secOn }),
    R('mo.sec.tilt', 'Velocity lean', 0, 200, { unit: '%', show: secOn }), R('mo.sec.tmax', 'Max lean', 2, 30, { unit: '°', show: secOn }),
    R('mo.sec.wob', 'Wobble', 0, 200, { unit: '%', show: secOn }), R('mo.sec.wf', 'Wobble speed', 0.5, 6, { step: 0.1, unit: ' Hz', show: secOn }), R('mo.sec.wz', 'Wobble damping', 0.1, 1, { step: 0.05, show: secOn }),
    R('mo.sec.trail', 'Trailing', 0, 200, { unit: '%', show: secOn }), R('mo.sec.sl', 'Scale squeeze', 0, 100, { unit: '%', show: secOn }),
  ] },
  { id: 'mcam', label: 'Camera', show: engine, controls: [
    T('mo.cam.on', 'Motion camera', { hint: 'Moves the whole stage, independent of the layout or 3D camera.' }),
    R('mo.cam.zoom', 'Zoom', 50, 200, { unit: '%', show: camOn }), R('mo.cam.dolly', 'Dolly', -600, 600, { step: 10, unit: 'px', show: camOn }),
    R('mo.cam.orbit', 'Orbit (yaw)', -60, 60, { unit: '°', show: camOn }), R('mo.cam.pitch', 'Pitch', -45, 45, { unit: '°', show: camOn }), R('mo.cam.roll', 'Roll', -30, 30, { unit: '°', show: camOn }),
    R('mo.cam.sx', 'Shift X', -30, 30, { unit: '%', show: camOn }), R('mo.cam.sy', 'Shift Y', -30, 30, { unit: '%', show: camOn }),
    R('mo.cam.ptr', 'Pointer follow', 0, 100, { unit: '%', show: camOn }), R('mo.cam.drift', 'Idle drift', 0, 100, { unit: '%', show: camOn, hint: 'A slow handheld sway. Off for reduced-motion visitors.' }),
    R('mo.cam.vz', 'Push with speed', 0, 100, { unit: '%', show: camOn }), R('mo.cam.punch', 'Transition punch', 0, 100, { unit: '%', show: camOn, hint: 'A short zoom / dolly pulse each time a slide passes.' }),
    R('mo.cam.persp', 'Lens (perspective)', 0, 3000, { step: 50, fmt: (v) => (v === 0 ? 'Auto' : `${v}px`), show: camOn }),
  ] },
  { id: 'mroles', label: 'Card roles', show: engine, nested: true, summary: () => 'Active → far', controls: roleLayerControls },
  { id: 'mresp', label: 'Responsive', show: engine, nested: true, summary: () => 'Small · medium · large', controls: [
    N('Multipliers by container width: small < 560 px, medium < 900 px, large ≥ 1600 px. Desktop widths use the defaults.'),
    ...(['small', 'medium', 'large'] as const).flatMap((b): Ctl[] => [
      R(`mo.resp.${b}.d`, `${b} · travel`, 30, 200, { unit: '%' }), R(`mo.resp.${b}.r`, `${b} · rotation`, 0, 200, { unit: '%' }), R(`mo.resp.${b}.s`, `${b} · scale`, 30, 200, { unit: '%' }),
      R(`mo.resp.${b}.p`, `${b} · lens`, 50, 200, { unit: '%' }), R(`mo.resp.${b}.fx`, `${b} · blur & secondary`, 0, 200, { unit: '%' }),
    ]),
  ] },
  { id: 'mweights', label: 'Weights', show: engine, controls: [
    N('Fine-tune how strongly the master intensity drives each family of motion.'),
    R('mo.w.tr', 'Travel', 0, 200, { unit: '%' }), R('mo.w.rot', 'Rotation', 0, 200, { unit: '%' }), R('mo.w.sc', 'Scale', 0, 200, { unit: '%' }), R('mo.w.dp', 'Depth', 0, 200, { unit: '%' }),
    R('mo.w.os', 'Overshoot', 0, 200, { unit: '%' }), R('mo.w.bl', 'Blur', 0, 200, { unit: '%' }), R('mo.w.sec', 'Secondary', 0, 200, { unit: '%' }),
  ] },
];

/** Classic sub-groups show only while the engine is off (the marquee's own speed control stays visible). */
const classicOnly: Gate = (p) => !p.mo;
const BASE_SUBS = (BASE_CATEGORIES.find((c) => c.id === 'motion')?.subs ?? []) as Sub[];
const classic: XSub[] = BASE_SUBS.map((s) => ({ ...s, show: s.id === 'direction' ? (p: Project) => !p.mo || p.layout === 'marquee' : classicOnly }));

export const CATEGORIES: XCat[] = BASE_CATEGORIES.map((c): XCat => (c.id === 'motion' ? { ...c, subs: [...ENGINE_SUBS, ...classic] } : { ...c, subs: c.subs as XSub[] }));
export const subVisible = (s: XSub, p: Project) => !s.show || s.show(p);
export type { Ctl, Opt };
