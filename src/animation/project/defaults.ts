import type { Animation, ContainerTransitionConfig, ScrollConfig, Timing, Timeline, Track, Keyframe, DriverId, ProjectSettings } from './types';
import { channelMeta } from './channels';

let counter = 0;
/** Short unique ids. Stable inside a project, collision-resistant across imports. */
export function uid(prefix: string): string {
  counter = (counter + 1) % 1679616;
  return `${prefix}_${Date.now().toString(36).slice(-4)}${Math.floor(Math.random() * 46656).toString(36).padStart(3, '0')}${counter.toString(36)}`;
}

export const defaultTiming = (driver: DriverId): Timing => ({ duration: 1000, delay: 0, easing: driver === 'scroll' ? 'linear' : 'easeOut', repeat: 0, yoyo: false, reverse: false, direction: 'normal', fill: 'both' });

export const defaultScroll = (mode: ScrollConfig['mode'] = 'scrub'): ScrollConfig => ({
  mode, axis: 'y', trigger: null, container: '',
  start: { trigger: 0, viewport: 1, offset: 0 },
  end: { mode: 'position', trigger: 1, viewport: 0, offset: 0, distance: 100, unit: 'vh' },
  span: [0, 1], direction: 'both', smooth: 0,
  actions: { enter: 'play', leave: 'none', enterBack: 'none', leaveBack: 'reverse' },
  pin: { enabled: mode === 'pin' || mode === 'horizontal', target: null, spacing: 'margin', type: 'auto' },
  sticky: { top: 0 }, horizontal: { extra: 0 },
  refresh: { resize: true, fonts: true, images: true, mutations: false },
});

/** Scroll modes that normally pin: their range is a distance, not a pair of positions. */
export function scrollDefaultsFor(mode: ScrollConfig['mode']): ScrollConfig {
  const s = defaultScroll(mode);
  if (mode === 'pin' || mode === 'horizontal') { s.start = { trigger: 0, viewport: 0, offset: 0 }; s.end = { ...s.end, mode: 'distance', distance: 100, unit: 'vh' }; }
  if (mode === 'trigger') { s.start = { trigger: 0, viewport: 0.85, offset: 0 }; s.end = { ...s.end, mode: 'position', trigger: 1, viewport: 0.15 }; }
  return s;
}

export const defaultContainerTransition = (): ContainerTransitionConfig => ({
  enabled: true,
  strategy: 'flip',
  source: { container: null, alignment: 'center', offsetX: 0, offsetY: 0, width: null, height: null },
  destination: { container: null, alignment: 'center', offsetX: 0, offsetY: 0, width: null, height: null },
  startTransform: { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotateZ: 0, opacity: 1 },
  endTransform: { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotateZ: 0, opacity: 1 },
  preserveAspectRatio: true,
  autoRange: true,
});

export const defaultSettings = (): ProjectSettings => ({ breakpoints: { tablet: 1024, mobile: 640 }, reducedMotion: 'disable' });
export const defaultTimeline = (): Timeline => ({ id: 'main', name: 'Main timeline', parentId: null, offset: 0, speed: 1, loop: 0, yoyo: false, autoplay: true });

export const newKeyframe = (t: number, v: number | string): Keyframe => ({ id: uid('kf'), t, v });
export function newTrack(property: string, from?: number | string, to?: number | string): Track {
  const meta = channelMeta(property);
  const d = meta ? (meta.def ?? (meta.color ? 'rgb(0, 0, 0)' : 0)) : 0;
  const unit = meta?.unit ?? '';
  return { id: uid('trk'), property, unit, keyframes: [newKeyframe(0, from ?? d), newKeyframe(1, to ?? from ?? d)] };
}

export function newAnimation(targetId: string, driver: DriverId, over: Partial<Animation> = {}): Animation {
  const a: Animation = {
    id: uid('anim'), name: driver === 'scroll' ? 'Scroll animation' : 'Animation', targetId, driver, enabled: true, timelineId: 'main',
    tracks: [], timing: defaultTiming(driver), stagger: null, text: null,
    priority: 0, composition: 'replace', weight: 1, reducedMotion: '', responsive: {},
    ...over,
  };
  if (driver === 'scroll') a.scroll = { ...defaultScroll(a.scroll?.mode ?? 'scrub'), ...a.scroll };
  return a;
}
