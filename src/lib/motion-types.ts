/**
 * Motion Engine profile (`project.mo`). Presence of this object switches a project from the legacy motion code to the
 * composable engine. Absent = legacy, untouched. All percentages are plain numbers (100 = 100 %). See docs/MOTION_ARCHITECTURE.md.
 */
export type EaseType =
  | 'linear' | 'ease' | 'easeIn' | 'easeOut' | 'easeInOut'
  | 'quadIn' | 'quadOut' | 'quadInOut' | 'cubicIn' | 'cubicOut' | 'cubicInOut' | 'quartIn' | 'quartOut' | 'quartInOut' | 'quintIn' | 'quintOut' | 'quintInOut'
  | 'circIn' | 'circOut' | 'circInOut' | 'expoIn' | 'expoOut' | 'expoInOut' | 'sineIn' | 'sineOut' | 'sineInOut'
  | 'backIn' | 'backOut' | 'backInOut' | 'elasticIn' | 'elasticOut' | 'elasticInOut' | 'bounceIn' | 'bounceOut' | 'bounceInOut'
  | 'bezier' | 'curve' | 'spring' | 'critical' | 'under' | 'over' | 'inertia';

export type MoEase = {
  t: EaseType;
  /** Back overshoot multiplier (0-4). */ os: number;
  /** Elastic amplitude (1-4). */ amp: number;
  /** Elastic period (0.1-1.5). */ per: number;
  /** Spring damping ratio (0.05-3): <1 bounces, 1 critical, >1 overdamped. */ z: number;
  /** Cubic-bezier control values. */ b: [number, number, number, number];
  /** Custom curve control points, flat [x0,y0,x1,y1,...]. */ pts: number[];
};
export type MoGroup = 'move' | 'depth' | 'rot' | 'scale' | 'fade' | 'blur' | 'reveal';
export type MoWindow = { dl: number; du: number; e: MoEase };
export type MoReveal = { t: 'none' | 'wipe' | 'circle' | 'blinds' | 'wave'; ang: number; amp: number; sl: number };
export type MoOrigin = 'center' | 'top' | 'bottom' | 'left' | 'right';

/** A transition role: how a card looks at its "away" state, and when each property group moves on the way there. */
export type MoRole = {
  /** Travel along the direction, % of the card span (odd: mirrors with the side the card is on). */ dist: number;
  /** Extra offset, % of width / height (even: not mirrored). */ x: number; y: number;
  /** Depth, px (even). */ z: number;
  /** Rotation about screen axes, deg (odd). */ rx: number; ry: number; rz: number;
  /** Turn about the axis perpendicular to travel, deg (odd). */ rt: number;
  /** Scale at the away state (1 = none). */ s: number; sx: number; sy: number;
  /** Opacity at the away state. */ o: number;
  /** Blur, px. */ bl: number;
  /** Per-card perspective distance, px (0 = off). */ pe: number;
  /** Skew, deg (odd). */ kx: number; ky: number;
  org: MoOrigin;
  rv: MoReveal;
  /** Inner parallax: background / copy offset as % of the card's travel. */ bg: number; bgs: number; cp: number;
  zi: 'auto' | 'top' | 'base';
  /** Shapes the card's own progress before the group windows apply. */ e: MoEase;
  hold: number; rep: number; play: 'f' | 'r' | 'y';
  tm: Record<MoGroup, MoWindow>;
};
/** A card-role layer, added on top of any layout's geometry. Values are the contribution at full weight. */
export type MoLayer = { dist: number; x: number; y: number; z: number; rx: number; ry: number; rz: number; s: number; sx: number; sy: number; o: number; bl: number; kx: number; ky: number; e: MoEase };
export type MoLayerId = 'act' | 'prev' | 'next' | 'bg' | 'far';
export type MoDirPreset = 'angle' | 'left' | 'right' | 'up' | 'down' | 'tl' | 'tr' | 'bl' | 'br' | 'fwd' | 'back' | 'cw' | 'ccw';
export type MoStaggerMode = 'dist' | 'index' | 'dir' | 'rand' | 'seq' | 'center' | 'edge' | 'ltr' | 'rtl' | 'ttb' | 'btt' | 'depth' | 'radial' | 'spiral';
export type MoPathType = 'line' | 'curve' | 'bezier' | 'arc' | 'circle' | 'spiral' | 'svg';
export type MoBand = { d: number; r: number; s: number; p: number; fx: number };

export type MotionProfile = {
  v: 2;
  label: string;
  /** Master intensity %. Not a blind multiplier: see compile() in the runtime. */ I: number;
  w: { tr: number; rot: number; sc: number; dp: number; os: number; bl: number; sec: number };
  dir: { p: MoDirPreset; a: number; st: number; inv: boolean; nav: 'mirror' | 'same' | 'split'; ab: number; src: 'none' | 'pointer' | 'card' | 'velocity' | 'formation'; amt: number };
  time: { m: 'tween' | 'spring'; dur: number; dl: number; de: number; e: MoEase };
  phys: { prof: string; k: number; c: number; m: number; rest: number };
  drag: { inertia: number; fr: number; max: number; edge: number; snap: number; str: number; sm: number; imp: number; aw: boolean; ov: number };
  enter: MoRole; exit: MoRole;
  roles: Record<MoLayerId, MoLayer>;
  st: { m: MoStaggerMode; ms: number; n: number; rev: boolean; e: MoEase; rnd: number; seed: number; seq: number[] };
  path: { on: boolean; t: MoPathType; mode: 'add' | 'replace'; amp: number; amp2: number; turns: number; sc: number; rot: number; ox: number; oy: number; sp: number; pst: number; rev: boolean; ori: number; tan: number; svg: string };
  sec: { on: boolean; fl: number; lag: number; tilt: number; tmax: number; wob: number; wf: number; wz: number; trail: number; sl: number };
  cam: { on: boolean; zoom: number; dolly: number; orbit: number; pitch: number; roll: number; sx: number; sy: number; ptr: number; drift: number; vz: number; punch: number; persp: number };
  resp: { small: MoBand; medium: MoBand; large: MoBand };
  rm: 'jump' | 'fade';
};
/** A partial profile, deep-merged over the defaults (presets and editor patches). */
export type MotionPatch = { [K in keyof MotionProfile]?: MotionProfile[K] extends object ? Partial<MotionProfile[K]> | Record<string, unknown> : MotionProfile[K] };
