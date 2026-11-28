import { motionKit, type Project } from './model';
import type { MotionProfile } from './motion-types';

/**
 * Motion presets. Every preset is plain data: a partial Motion Engine profile that is normalised over the defaults.
 * There are no preset-specific code paths — each one is built from the same primitives (direction, transform roles with
 * per-group timing windows, card-role layers, easing, physics, stagger, path, secondary motion, camera).
 */
export type MotionPreset = { id: string; name: string; cat: string; note: string; patch: Record<string, unknown> };

export const MOTION_PRESET_CATEGORIES = ['Cinematic', 'Smooth', 'Elastic', 'Precise', '3D & depth', 'Editorial', 'Experimental'] as const;

const FADE_IN = { dist: 0, o: 0, zi: 'top' };
const UNDER = { dist: 0, zi: 'base' };
/** Gentle card-role layers so presets also shape the non-paged layouts (coverflow, stack, spatial …). */
const SOFT_ROLES = { near: { s: 0.95, o: 0.85 }, bg: { s: 0.9, o: 0.55, bl: 2 }, far: { o: 0.2, bl: 4 } };
const rolesFor = (r: { near?: object; bg?: object; far?: object; act?: object }) => ({ act: r.act ?? {}, prev: r.near ?? {}, next: r.near ?? {}, bg: r.bg ?? {}, far: r.far ?? {} });

export const MOTION_PRESETS: MotionPreset[] = [
  // ───────────────────────────── Cinematic
  { id: 'dolly-reveal', name: 'Dolly Reveal', cat: 'Cinematic', note: 'The next shot pushes in from soft focus while the old one drifts past.', patch: {
    label: 'Dolly Reveal', rm: 'fade', time: { dur: 125, de: 40, e: { t: 'expoOut' } }, phys: { prof: 'cinematic', k: 45, c: 13 },
    enter: { dist: 0, s: 0.88, o: 0, bl: 10, zi: 'top', tm: { fade: { du: 70 }, blur: { du: 85 } } }, exit: { dist: 0, s: 1.1, o: 0, zi: 'base', tm: { fade: { du: 60 } } },
    cam: { on: true, punch: 45, drift: 12 }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'slow-crossfade', name: 'Slow Crossfade', cat: 'Cinematic', note: 'A long, dim dissolve with a barely-there handheld drift.', patch: {
    label: 'Slow Crossfade', rm: 'fade', time: { dur: 170, e: { t: 'sineInOut' } }, enter: { ...FADE_IN, s: 1.03 }, exit: { dist: 0, o: 0.35, zi: 'base', s: 0.99 },
    cam: { on: true, drift: 22 }, drag: { inertia: 30 }, roles: rolesFor({ near: { o: 0.7 }, bg: { o: 0.4 }, far: { o: 0.15 } }) } },
  { id: 'parallax-drift', name: 'Parallax Drift', cat: 'Cinematic', note: 'Image, copy and card travel at three different speeds, with a pointer-led camera.', patch: {
    label: 'Parallax Drift', rm: 'fade', time: { dur: 115, de: 30, e: { t: 'quartOut' } },
    enter: { dist: 100, bg: -45, bgs: 1.2, cp: 14 }, exit: { dist: 100, bg: -45, bgs: 1.2, cp: 14 }, cam: { on: true, ptr: 35, drift: 10 }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'rack-focus', name: 'Rack Focus', cat: 'Cinematic', note: 'Both slides pull in and out of focus as they trade places.', patch: {
    label: 'Rack Focus', rm: 'fade', time: { dur: 120, e: { t: 'cubicInOut' } }, enter: { dist: 0, bl: 18, o: 0, s: 1.05, zi: 'top', tm: { fade: { dl: 20, du: 80 } } },
    exit: { dist: 0, bl: 14, o: 0, s: 0.97, zi: 'base', tm: { fade: { du: 70 } } }, roles: rolesFor({ near: { bl: 3, o: 0.8 }, bg: { bl: 6, o: 0.5 }, far: { bl: 10, o: 0.2 } }) } },
  { id: 'camera-push', name: 'Camera Push', cat: 'Cinematic', note: 'Dolly forward through the first slide into the next, with a lens punch.', patch: {
    label: 'Camera Push', rm: 'fade', time: { dur: 135, de: 40, e: { t: 'quartInOut' } }, enter: { dist: 0, z: -420, o: 0, zi: 'base', tm: { fade: { dl: 10, du: 70 } } },
    exit: { dist: 0, z: 260, o: 0, zi: 'top', tm: { fade: { du: 60 } } }, cam: { on: true, vz: 55, punch: 35 }, roles: rolesFor({ near: { z: -60, o: 0.8 }, bg: { z: -140, o: 0.5 }, far: { o: 0.2 } }) } },
  { id: 'iris-open', name: 'Iris Open', cat: 'Cinematic', note: 'A circular iris opens on the incoming slide.', patch: {
    label: 'Iris Open', rm: 'fade', time: { dur: 115, e: { t: 'cubicInOut' } }, enter: { dist: 0, zi: 'top', rv: { t: 'circle' } }, exit: { dist: 0, zi: 'base', s: 1.04, tm: { scale: { du: 100 } } },
    cam: { on: true, punch: 25 }, roles: rolesFor(SOFT_ROLES) } },

  // ───────────────────────────── Smooth
  { id: 'silk-glide', name: 'Silk Glide', cat: 'Smooth', note: 'Soft spring physics with a whisper of follow-through.', patch: {
    label: 'Silk Glide', rm: 'fade', time: { m: 'spring', de: 35 }, phys: { prof: 'soft', k: 90, c: 13, m: 1 }, enter: { dist: 100 }, exit: { dist: 100 },
    sec: { on: true, fl: 40, lag: 110 }, drag: { inertia: 55, snap: 10 }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'soft-slide-fade', name: 'Soft Slide + Fade', cat: 'Smooth', note: 'A short travel while each slide dissolves.', patch: {
    label: 'Soft Slide + Fade', rm: 'fade', time: { dur: 105, e: { t: 'quintOut' } }, enter: { dist: 40, o: 0, tm: { fade: { du: 75 } } }, exit: { dist: 40, o: 0, tm: { fade: { dl: 10, du: 70 } } }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'cloud-lift', name: 'Cloud Lift', cat: 'Smooth', note: 'Slides rise a few pixels into place.', patch: {
    label: 'Cloud Lift', rm: 'fade', time: { dur: 110, e: { t: 'cubicOut' } }, enter: { dist: 0, y: 12, s: 0.97, o: 0, zi: 'top' }, exit: { dist: 0, y: -6, s: 1.01, o: 0, zi: 'base' }, roles: rolesFor({ near: { y: 3, o: 0.85 }, bg: { y: 6, o: 0.5 }, far: { o: 0.2 } }) } },
  { id: 'breathing-zoom', name: 'Breathing Zoom', cat: 'Smooth', note: 'The old slide swells away, the new one settles in.', patch: {
    label: 'Breathing Zoom', rm: 'fade', time: { dur: 125, e: { t: 'sineInOut' } }, enter: { dist: 0, s: 0.94, o: 0, zi: 'top' }, exit: { dist: 0, s: 1.06, o: 0, zi: 'base' },
    sec: { on: true, sl: 25, fl: 15 }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'feather-blur', name: 'Feather Blur', cat: 'Smooth', note: 'A short drift through a soft blur.', patch: {
    label: 'Feather Blur', rm: 'fade', time: { dur: 110, e: { t: 'quartOut' } }, enter: { dist: 30, bl: 10, o: 0, tm: { blur: { du: 90 } } }, exit: { dist: 30, bl: 10, o: 0 }, roles: rolesFor({ near: { bl: 2 }, bg: { bl: 5, o: 0.5 }, far: { bl: 8, o: 0.2 } }) } },

  // ───────────────────────────── Elastic
  { id: 'rubber-band', name: 'Rubber Band', cat: 'Elastic', note: 'Loose, springy travel that wobbles as it lands.', patch: {
    label: 'Rubber Band', rm: 'fade', time: { m: 'spring', de: 30 }, phys: { prof: 'elastic', k: 160, c: 7, m: 1 }, enter: { dist: 100 }, exit: { dist: 100 },
    sec: { on: true, fl: 60, wob: 40, lag: 100 }, drag: { edge: 55, inertia: 60 }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'bouncy-pop', name: 'Bouncy Pop', cat: 'Elastic', note: 'Slides pop in from small with a confident overshoot.', patch: {
    label: 'Bouncy Pop', rm: 'fade', time: { dur: 115, e: { t: 'backOut', os: 1.6 } }, enter: { dist: 0, s: 0.6, o: 0, zi: 'top', tm: { fade: { du: 55 } } }, exit: { dist: 0, s: 0.9, o: 0, zi: 'base', tm: { fade: { du: 60 } } }, roles: rolesFor({ act: { s: 1.04 }, near: { s: 0.92 }, bg: { s: 0.85, o: 0.55 }, far: { o: 0.2 } }) } },
  { id: 'jelly-slide', name: 'Jelly Slide', cat: 'Elastic', note: 'Bouncy spring with a wobble and a lean into the motion.', patch: {
    label: 'Jelly Slide', rm: 'fade', time: { m: 'spring' }, phys: { prof: 'bouncy', k: 220, c: 12, m: 1 }, enter: { dist: 100 }, exit: { dist: 100 },
    sec: { on: true, wob: 80, wf: 2.6, wz: 0.25, tilt: 30, sl: 40 }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'overshoot-slide', name: 'Overshoot Slide', cat: 'Elastic', note: 'A confident slide that slips past its mark and settles back.', patch: {
    label: 'Overshoot Slide', rm: 'fade', time: { dur: 120, e: { t: 'backOut', os: 1.2 } }, enter: { dist: 100 }, exit: { dist: 100 }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'elastic-snap', name: 'Elastic Snap', cat: 'Elastic', note: 'A timed slide that rings like a plucked string.', patch: {
    label: 'Elastic Snap', rm: 'fade', time: { dur: 140, e: { t: 'elasticOut', amp: 1, per: 0.35 } }, enter: { dist: 100 }, exit: { dist: 100 }, roles: rolesFor(SOFT_ROLES) } },

  // ───────────────────────────── Precise
  { id: 'swiss-cut', name: 'Swiss Cut', cat: 'Precise', note: 'Fast, exact, no flourish.', patch: {
    label: 'Swiss Cut', rm: 'fade', time: { dur: 80, de: 0, e: { t: 'expoInOut' } }, phys: { prof: 'mechanical', k: 420, c: 52, m: 1 }, enter: { dist: 100 }, exit: { dist: 100 },
    drag: { snap: 8, str: 160, inertia: 30 }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'shutter', name: 'Shutter', cat: 'Precise', note: 'Slatted blinds open over the next slide.', patch: {
    label: 'Shutter', rm: 'fade', time: { dur: 105, e: { t: 'quartInOut' } }, enter: { dist: 0, zi: 'top', rv: { t: 'blinds', sl: 8 } }, exit: { dist: 0, zi: 'base' }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'clean-wipe', name: 'Clean Wipe', cat: 'Precise', note: 'A straight edge reveals the next slide along the travel direction.', patch: {
    label: 'Clean Wipe', rm: 'fade', time: { dur: 100, e: { t: 'cubicInOut' } }, enter: { dist: 0, zi: 'top', rv: { t: 'wipe' } }, exit: { dist: 0, zi: 'base' }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'diagonal-sweep', name: 'Diagonal Sweep', cat: 'Precise', note: 'The wipe edge cuts across at 45°.', patch: {
    label: 'Diagonal Sweep', rm: 'fade', time: { dur: 105, e: { t: 'cubicInOut' } }, enter: { dist: 0, zi: 'top', rv: { t: 'wipe', ang: 45 } }, exit: { dist: 0, zi: 'base' }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'slot-roll', name: 'Slot Roll', cat: 'Precise', note: 'Vertical roll with a little trailing motion, like a mechanical counter.', patch: {
    label: 'Slot Roll', rm: 'fade', dir: { p: 'up' }, time: { dur: 95, e: { t: 'quintOut' } }, enter: { dist: 100 }, exit: { dist: 100 }, sec: { on: true, trail: 60, tilt: 20 }, roles: rolesFor(SOFT_ROLES) } },

  // ───────────────────────────── 3D & depth
  { id: 'card-flip', name: 'Card Flip', cat: '3D & depth', note: 'The outgoing card turns away, the incoming one turns in.', patch: {
    label: 'Card Flip', rm: 'fade', time: { dur: 120, e: { t: 'cubicInOut' } }, enter: { dist: 0, rt: 180, tm: { rot: { dl: 0, du: 100 } } }, exit: { dist: 0, rt: 180 }, roles: rolesFor({ near: { ry: 18, s: 0.94, o: 0.85 }, bg: { ry: 26, s: 0.88, o: 0.5 }, far: { o: 0.2 } }) } },
  { id: 'cube-turn', name: 'Cube Turn', cat: '3D & depth', note: 'Slides turn a quarter-turn as they travel, like faces of a cube.', patch: {
    label: 'Cube Turn', rm: 'fade', time: { dur: 125, e: { t: 'quartInOut' } }, enter: { dist: 100, rt: 90 }, exit: { dist: 100, rt: 90 }, cam: { on: true, persp: 1500 }, roles: rolesFor({ near: { ry: 30, o: 0.85 }, bg: { ry: 40, o: 0.5 }, far: { o: 0.2 } }) } },
  { id: 'tilt-slide', name: 'Tilt & Slide', cat: '3D & depth', note: 'A slide with a banked turn and a leaning feel.', patch: {
    label: 'Tilt & Slide', rm: 'fade', time: { dur: 110, e: { t: 'expoOut' } }, enter: { dist: 100, rz: 6, rt: 24 }, exit: { dist: 100, rz: 6, rt: 24 }, sec: { on: true, tilt: 50 }, roles: rolesFor({ near: { rz: 3, ry: 12 }, bg: { rz: 5, ry: 18, o: 0.5 }, far: { o: 0.2 } }) } },
  { id: 'depth-drop', name: 'Depth Drop', cat: '3D & depth', note: 'The new slide rises from far behind while the old one falls toward you.', patch: {
    label: 'Depth Drop', rm: 'fade', time: { dur: 125, de: 40, e: { t: 'expoOut' } }, enter: { dist: 0, z: -600, o: 0, zi: 'base', tm: { fade: { du: 65 } } },
    exit: { dist: 0, z: 400, o: 0, zi: 'top', tm: { fade: { du: 60 } } }, cam: { on: true, persp: 1500 }, roles: rolesFor({ near: { z: -90, o: 0.8 }, bg: { z: -200, o: 0.5 }, far: { z: -320, o: 0.2 } }) } },
  { id: 'orbit-camera', name: 'Orbit Camera', cat: '3D & depth', note: 'A pointer-led camera orbit with neighbours angled toward the centre.', patch: {
    label: 'Orbit Camera', rm: 'fade', time: { dur: 120, e: { t: 'quartOut' } }, enter: { dist: 100, ry: 14 }, exit: { dist: 100, ry: 14 },
    cam: { on: true, orbit: 6, ptr: 60, drift: 25, persp: 1400 }, roles: rolesFor({ act: { s: 1.04 }, near: { ry: 22, z: -120, s: 0.92 }, bg: { ry: 28, z: -240, s: 0.84, o: 0.55 }, far: { o: 0.2 } }) } },
  { id: 'focus-stack', name: 'Focus Stack', cat: '3D & depth', note: 'The active card pops; every card behind it sinks, dims and softens.', patch: {
    label: 'Focus Stack', rm: 'fade', time: { dur: 115, e: { t: 'quartOut' } }, enter: { dist: 60, o: 0, tm: { fade: { du: 80 } } }, exit: { dist: 60, o: 0 },
    roles: { act: { s: 1.06, z: 40 }, prev: { s: 0.9, o: 0.75, bl: 3, z: -80 }, next: { s: 0.9, o: 0.75, bl: 3, z: -80 }, bg: { s: 0.8, o: 0.45, bl: 6, z: -160 }, far: { o: 0.15, bl: 10, z: -260 } } } },

  // ───────────────────────────── Editorial
  { id: 'editorial-slide', name: 'Editorial Slide', cat: 'Editorial', note: 'Image, headline and card move at slightly different speeds.', patch: {
    label: 'Editorial Slide', rm: 'fade', time: { dur: 100, e: { t: 'quartOut' } }, enter: { dist: 100, bg: -20, cp: 8 }, exit: { dist: 100, bg: -20, cp: 8 }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'quiet-fade', name: 'Quiet Fade', cat: 'Editorial', note: 'No travel, no tricks: a calm dissolve.', patch: {
    label: 'Quiet Fade', rm: 'fade', time: { dur: 90, e: { t: 'sineInOut' } }, enter: FADE_IN, exit: UNDER, drag: { inertia: 30 }, roles: rolesFor({ near: { o: 0.8 }, bg: { o: 0.5 }, far: { o: 0.2 } }) } },
  { id: 'staggered-rise', name: 'Staggered Rise', cat: 'Editorial', note: 'Cards rise into place one after the other.', patch: {
    label: 'Staggered Rise', rm: 'fade', time: { dur: 110, e: { t: 'cubicOut' } }, enter: { dist: 0, y: 10, o: 0, zi: 'top' }, exit: { dist: 0, y: -4, zi: 'base' },
    st: { m: 'dist', ms: 60, n: 5, e: { t: 'easeOut' } }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'wave-stagger', name: 'Wave Stagger', cat: 'Editorial', note: 'Left-to-right ripple across the visible cards.', patch: {
    label: 'Wave Stagger', rm: 'fade', time: { dur: 110, e: { t: 'quartOut' } }, enter: { dist: 30, o: 0 }, exit: { dist: 30, o: 0 }, st: { m: 'ltr', ms: 45, n: 5 }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'center-out', name: 'Center Out', cat: 'Editorial', note: 'Motion spreads outward from the active card.', patch: {
    label: 'Center Out', rm: 'fade', time: { dur: 110, e: { t: 'cubicOut' } }, enter: { dist: 0, s: 0.96, o: 0, zi: 'top' }, exit: { dist: 0, zi: 'base' }, st: { m: 'center', ms: 70, n: 4 }, roles: rolesFor(SOFT_ROLES) } },

  // ───────────────────────────── Experimental
  { id: 'spiral-entry', name: 'Spiral Entry', cat: 'Experimental', note: 'The new slide loops in on a shrinking spiral.', patch: {
    label: 'Spiral Entry', rm: 'fade', time: { dur: 140, e: { t: 'cubicOut' } }, enter: { dist: 100, s: 0.9, o: 0 }, exit: { dist: 100, o: 0.4 },
    path: { on: true, t: 'spiral', turns: 1, mode: 'add', sc: 60, ori: 30 }, roles: rolesFor(SOFT_ROLES) } },
  { id: 's-curve-glide', name: 'S-Curve Glide', cat: 'Experimental', note: 'Slides follow a gentle S-shaped path and lean along it.', patch: {
    label: 'S-Curve Glide', rm: 'fade', time: { dur: 125, e: { t: 'quartInOut' } }, enter: { dist: 100 }, exit: { dist: 100 },
    path: { on: true, t: 'bezier', amp: 40, amp2: -40, sc: 70, ori: 40, mode: 'add' }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'arc-swoop', name: 'Arc Swoop', cat: 'Experimental', note: 'A sweeping arc with the card banking through the curve.', patch: {
    label: 'Arc Swoop', rm: 'fade', time: { dur: 130, e: { t: 'expoOut' } }, enter: { dist: 100, rz: 4 }, exit: { dist: 100, rz: 4 },
    path: { on: true, t: 'arc', amp: 35, sc: 90, ori: 60, mode: 'add' }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'magnetic-pointer', name: 'Magnetic Pointer', cat: 'Experimental', note: 'The incoming direction leans toward your pointer.', patch: {
    label: 'Magnetic Pointer', rm: 'fade', dir: { src: 'pointer', amt: 65 }, time: { dur: 110, e: { t: 'quartOut' } }, enter: { dist: 80 }, exit: { dist: 80 }, cam: { on: true, ptr: 50 }, sec: { on: true, fl: 30 }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'flick-direction', name: 'Flick Direction', cat: 'Experimental', note: 'Fling a card and the next one arrives from where the flick came from.', patch: {
    label: 'Flick Direction', rm: 'fade', dir: { src: 'velocity', amt: 70 }, time: { dur: 105, e: { t: 'quartOut' } }, enter: { dist: 100 }, exit: { dist: 100 },
    drag: { imp: 140, inertia: 70, max: 3, fr: 2.4 }, roles: rolesFor(SOFT_ROLES) } },
  { id: 'glass-drift', name: 'Glass Drift', cat: 'Experimental', note: 'Everything lags, leans and sways like it is floating in water.', patch: {
    label: 'Glass Drift', rm: 'fade', time: { m: 'spring', de: 30 }, phys: { prof: 'fluid', k: 110, c: 16, m: 1 }, enter: { dist: 100, o: 0.4 }, exit: { dist: 100, o: 0.4 },
    sec: { on: true, fl: 60, lag: 140, tilt: 40, wob: 30, trail: 40 }, cam: { on: true, drift: 35, ptr: 25 }, roles: rolesFor(SOFT_ROLES) } },
];

/** Complete, normalised profile for a preset. */
export const presetProfile = (preset: MotionPreset): MotionProfile => motionKit().normalize(preset.patch) as MotionProfile;
/** Apply a preset: replaces the project's motion profile (layout, slides and look are untouched). */
export const applyMotionPreset = (p: Project, preset: MotionPreset): Project => ({ ...p, mo: presetProfile(preset) });
/** Patch the current profile (deep merge, then normalise). Starts from the project's legacy settings when the engine is not on yet. */
export const patchMotion = (p: Project, patch: Record<string, unknown>): Project => {
  const kit = motionKit();
  const base = p.mo ?? kit.fromLegacy(p);
  return { ...p, mo: kit.normalize(kit.merge(base, patch)) as MotionProfile };
};
export const clearMotion = (p: Project): Project => { const { mo: _mo, ...rest } = p; return rest as Project; };
