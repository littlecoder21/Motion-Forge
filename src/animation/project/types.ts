// The shared animation data model. Both drivers (scroll, raf) and every future driver use these same shapes: an animation is
// "tracks of keyframes on a target, played by a driver". The editor only edits this JSON; the runtime only reads it.

export const SCHEMA_ID = 'motionforge.animation';
export const SCHEMA_VERSION = 1;

export type DriverId = 'scroll' | 'raf';
export type Composition = 'replace' | 'add' | 'multiply' | 'blend';
export type Breakpoint = 'desktop' | 'tablet' | 'mobile';
export type FillMode = 'none' | 'forwards' | 'backwards' | 'both';
export type Direction = 'normal' | 'reverse' | 'alternate' | 'alternate-reverse';
export type ReducedMotionMode = '' | 'disable' | 'instant' | 'simplify' | 'ignore';

export type EasingSpec =
  | string
  | { type: 'bezier'; points: [number, number, number, number] }
  | { type: 'steps'; count: number; jump?: 'start' | 'end' | 'both' | 'none' }
  | { type: 'spring'; stiffness: number; damping: number; mass: number; velocity?: number }
  | { type: 'bounce'; bounciness: number; count: number }
  | { type: 'elastic'; amplitude: number; period: number }
  | { type: 'inertia'; friction: number }
  | { type: 'custom'; name: string };

/** t is the position along the animation (0..1): a fraction of its duration for time-based animations, a fraction of the scroll range for scroll ones. */
export type Keyframe = { id: string; t: number; v: number | string; e?: EasingSpec; hold?: boolean };
/** Every keyframe of a track shares the track's unit (interpolating px into % is undefined). */
export type Track = { id: string; property: string; unit?: string; keyframes: Keyframe[]; e?: EasingSpec; mode?: Composition };

export type Timing = {
  duration: number; delay: number; easing: EasingSpec;
  /** Extra plays after the first. -1 loops forever. */
  repeat: number; yoyo: boolean; reverse: boolean; direction: Direction; fill: FillMode;
};

export type ScrollMode = 'trigger' | 'scrub' | 'progress' | 'sticky' | 'pin' | 'horizontal';
export type ToggleAction = 'none' | 'play' | 'pause' | 'resume' | 'reverse' | 'restart' | 'reset' | 'complete';
/** Where a position sits: `trigger` is a fraction of the trigger element, `viewport` a fraction of the viewport. The animation point is where they meet. */
export type ScrollAnchor = { trigger: number; viewport: number; offset: number };
export type ScrollEnd = ScrollAnchor & { mode: 'position' | 'distance'; distance: number; unit: 'px' | 'vh' | '%' };
export type ScrollConfig = {
  mode: ScrollMode; axis: 'x' | 'y';
  trigger: string | null; container: string;
  start: ScrollAnchor; end: ScrollEnd;
  /** Which part of the scroll range this animation occupies; several animations on one range make a sequence. */
  span: [number, number];
  direction: 'both' | 'down' | 'up';
  /** Smoothing in seconds for scrubbed modes; 0 locks the animation to the scrollbar. */
  smooth: number;
  actions: { enter: ToggleAction; leave: ToggleAction; enterBack: ToggleAction; leaveBack: ToggleAction };
  pin: { enabled: boolean; target: string | null; spacing: 'margin' | 'padding' | 'none'; type: 'auto' | 'fixed' | 'transform' };
  sticky: { top: number };
  horizontal: { extra: number };
  refresh: { resize: boolean; fonts: boolean; images: boolean; mutations: boolean };
};

export type AnimationMethod = 'keyframes' | 'container';
export type ContainerAlignment = 'start' | 'center' | 'end';
/**
 * How the element travels between containers.
 * - `auto`: in place (flip) when nothing can clip or cover it, otherwise through the overlay.
 * - `flip`: the real element moves in place. An ancestor with overflow:hidden or a stacking context would hide it, so the runtime
 *   falls back to the overlay in that case.
 * - `overlay`: a snapshot travels in a layer above the page; the real element never leaves its place.
 * - `reparent`: like overlay, and the real element is moved into the destination container when the journey ends.
 */
export type ContainerStrategy = 'auto' | 'flip' | 'overlay' | 'reparent';
export type ContainerTransitionConfig = {
  enabled: boolean;
  strategy: ContainerStrategy;
  source: {
    container: string | null; alignment: ContainerAlignment; offsetX: number; offsetY: number;
    width: number | null; height: number | null;
  };
  destination: {
    container: string | null; alignment: ContainerAlignment; offsetX: number; offsetY: number;
    width: number | null; height: number | null;
  };
  startTransform: { translateX: number; translateY: number; scaleX: number; scaleY: number; rotateZ: number; opacity: number };
  endTransform: { translateX: number; translateY: number; scaleX: number; scaleY: number; rotateZ: number; opacity: number };
  preserveAspectRatio: boolean;
  autoRange: boolean;
};

export type StaggerFrom = 'start' | 'end' | 'center' | 'edges' | 'random' | 'custom' | number;
/** `each` is milliseconds between neighbours for time-based animations and a fraction of the scroll range for scroll ones. */
export type Stagger = { each: number; amount?: number; from: StaggerFrom; direction: 'forward' | 'reverse'; grid?: { cols: number; rows: number } | null; order?: number[]; seed?: number; ease?: EasingSpec };
export type TextSplit = { split: 'none' | 'words' | 'chars' | 'lines'; mask: boolean };

export type ResponsiveOverride = {
  disabled?: boolean;
  timing?: Partial<Timing>;
  scroll?: DeepPartial<ScrollConfig>;
  stagger?: Partial<Stagger>;
  /** Replaces the tracks entirely at this breakpoint. */
  tracks?: Track[];
};
export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

export type AnimationUi = { locked?: boolean; hidden?: boolean; collapsed?: boolean; color?: string };
export type Animation = {
  id: string; name: string; targetId: string; driver: DriverId; enabled: boolean;
  timelineId: string;
  tracks: Track[]; timing: Timing; scroll?: ScrollConfig;
  method?: AnimationMethod;
  containerTransition?: ContainerTransitionConfig;
  stagger: Stagger | null; text: TextSplit | null;
  priority: number; composition: Composition; weight: number;
  reducedMotion: ReducedMotionMode;
  responsive: { tablet?: ResponsiveOverride; mobile?: ResponsiveOverride };
  /** Editor-only state. Stripped from exports. */
  ui?: AnimationUi;
};

export type TargetKind = 'page' | 'section' | 'element' | 'group' | 'selector' | 'children' | 'component';
export type Target = {
  id: string; name: string; kind: TargetKind;
  selector?: string; members?: string[];
  parentId: string | null;
  /** Editor only: hide mutes a target in the preview, lock stops accidental edits. */
  hidden?: boolean; locked?: boolean;
};

/** A timeline plays its animations and child timelines. Nested timelines are placed at an offset inside their parent. */
export type Timeline = { id: string; name: string; parentId: string | null; offset: number; speed: number; loop: number; yoyo: boolean; autoplay: boolean };

/** A reusable animation: apply it to any target to get an independent copy. */
export type AnimationComponent = { id: string; name: string; animation: Omit<Animation, 'id' | 'targetId' | 'ui'> };

export type ProjectSettings = {
  breakpoints: { tablet: number; mobile: number };
  reducedMotion: Exclude<ReducedMotionMode, ''>;
  /** Preview-only: how tall the scroll simulator feels. */
  previewHeight?: number;
};
export type Page = { kind: 'sample' | 'custom'; html: string; baseUrl?: string };

export type Project = {
  schema: typeof SCHEMA_ID; version: number;
  id: string; name: string;
  page: Page;
  targets: Target[]; animations: Animation[]; timelines: Timeline[]; components: AnimationComponent[];
  settings: ProjectSettings;
};
