// Inspector metadata for animatable properties. The runtime owns the defaults and units; tests assert both lists agree.
export type ChannelGroup = 'transform' | 'visual' | 'clip' | 'style';
export type ChannelMeta = {
  id: string; label: string; group: ChannelGroup; def: number | null; unit: string; units?: string[];
  min?: number; max?: number; step: number; color?: boolean;
};
const px = ['px', '%', 'vw', 'vh', 'em', 'rem'];
export const CHANNELS: ChannelMeta[] = [
  { id: 'translateX', label: 'Translate X', group: 'transform', def: 0, unit: 'px', units: px, step: 1 },
  { id: 'translateY', label: 'Translate Y', group: 'transform', def: 0, unit: 'px', units: px, step: 1 },
  { id: 'translateZ', label: 'Translate Z', group: 'transform', def: 0, unit: 'px', step: 1 },
  { id: 'scale', label: 'Scale', group: 'transform', def: 1, unit: '', step: 0.01 },
  { id: 'scaleX', label: 'Scale X', group: 'transform', def: 1, unit: '', step: 0.01 },
  { id: 'scaleY', label: 'Scale Y', group: 'transform', def: 1, unit: '', step: 0.01 },
  { id: 'scaleZ', label: 'Scale Z', group: 'transform', def: 1, unit: '', step: 0.01 },
  { id: 'rotateX', label: 'Rotate X', group: 'transform', def: 0, unit: 'deg', step: 1 },
  { id: 'rotateY', label: 'Rotate Y', group: 'transform', def: 0, unit: 'deg', step: 1 },
  { id: 'rotateZ', label: 'Rotate Z', group: 'transform', def: 0, unit: 'deg', step: 1 },
  { id: 'skewX', label: 'Skew X', group: 'transform', def: 0, unit: 'deg', step: 1 },
  { id: 'skewY', label: 'Skew Y', group: 'transform', def: 0, unit: 'deg', step: 1 },
  { id: 'perspective', label: 'Perspective', group: 'transform', def: 0, unit: 'px', min: 0, step: 10 },
  { id: 'originX', label: 'Origin X', group: 'transform', def: 50, unit: '%', step: 1 },
  { id: 'originY', label: 'Origin Y', group: 'transform', def: 50, unit: '%', step: 1 },
  { id: 'opacity', label: 'Opacity', group: 'visual', def: 1, unit: '', min: 0, max: 1, step: 0.01 },
  { id: 'blur', label: 'Blur', group: 'visual', def: 0, unit: 'px', min: 0, step: 0.5 },
  { id: 'brightness', label: 'Brightness', group: 'visual', def: 1, unit: '', min: 0, step: 0.01 },
  { id: 'contrast', label: 'Contrast', group: 'visual', def: 1, unit: '', min: 0, step: 0.01 },
  { id: 'saturate', label: 'Saturation', group: 'visual', def: 1, unit: '', min: 0, step: 0.01 },
  { id: 'grayscale', label: 'Grayscale', group: 'visual', def: 0, unit: '', min: 0, max: 1, step: 0.01 },
  { id: 'hueRotate', label: 'Hue rotate', group: 'visual', def: 0, unit: 'deg', step: 1 },
  { id: 'sepia', label: 'Sepia', group: 'visual', def: 0, unit: '', min: 0, max: 1, step: 0.01 },
  { id: 'invert', label: 'Invert', group: 'visual', def: 0, unit: '', min: 0, max: 1, step: 0.01 },
  { id: 'clipTop', label: 'Clip top', group: 'clip', def: 0, unit: '%', min: 0, max: 100, step: 1 },
  { id: 'clipRight', label: 'Clip right', group: 'clip', def: 0, unit: '%', min: 0, max: 100, step: 1 },
  { id: 'clipBottom', label: 'Clip bottom', group: 'clip', def: 0, unit: '%', min: 0, max: 100, step: 1 },
  { id: 'clipLeft', label: 'Clip left', group: 'clip', def: 0, unit: '%', min: 0, max: 100, step: 1 },
  { id: 'clipRadius', label: 'Clip radius', group: 'clip', def: 0, unit: 'px', min: 0, step: 1 },
  { id: 'clipCircle', label: 'Circle reveal', group: 'clip', def: 150, unit: '%', min: 0, max: 200, step: 1 },
  { id: 'clipX', label: 'Circle X', group: 'clip', def: 50, unit: '%', step: 1 },
  { id: 'clipY', label: 'Circle Y', group: 'clip', def: 50, unit: '%', step: 1 },
  { id: 'width', label: 'Width', group: 'style', def: null, unit: 'px', min: 0, step: 1 },
  { id: 'height', label: 'Height', group: 'style', def: null, unit: 'px', min: 0, step: 1 },
  { id: 'borderRadius', label: 'Border radius', group: 'style', def: 0, unit: 'px', min: 0, step: 1 },
  { id: 'backgroundColor', label: 'Background', group: 'style', def: null, unit: '', step: 1, color: true },
  { id: 'color', label: 'Text color', group: 'style', def: null, unit: '', step: 1, color: true },
];
export const CHANNEL_BY_ID: Record<string, ChannelMeta> = Object.fromEntries(CHANNELS.map((c) => [c.id, c]));
export const GROUP_LABEL: Record<ChannelGroup, string> = { transform: 'Transform', visual: 'Visual', clip: 'Clip-path', style: 'Style' };

/** 'var:--name' animates a custom CSS property. */
export const isVarChannel = (id: string) => /^var:--[\w-]+$/.test(id);
export function channelMeta(id: string): ChannelMeta | null {
  if (CHANNEL_BY_ID[id]) return CHANNEL_BY_ID[id];
  if (isVarChannel(id)) return { id, label: id.slice(4), group: 'style', def: 0, unit: '', step: 0.01 };
  return null;
}
/** Motion channels are the ones dropped by the reduced-motion "simplify" mode. */
export const isMotionChannel = (id: string) => CHANNEL_BY_ID[id]?.group === 'transform';

export const EASING_PRESETS = [
  'linear', 'ease', 'easeIn', 'easeOut', 'easeInOut', 'smooth', 'snappy', 'emphasized', 'anticipate',
  'sineIn', 'sineOut', 'sineInOut', 'quadIn', 'quadOut', 'quadInOut', 'cubicIn', 'cubicOut', 'cubicInOut', 'quartIn', 'quartOut', 'quartInOut', 'quintIn', 'quintOut', 'quintInOut',
  'expoIn', 'expoOut', 'expoInOut', 'circIn', 'circOut', 'circInOut', 'backIn', 'backOut', 'backInOut', 'elasticIn', 'elasticOut', 'elasticInOut', 'bounceIn', 'bounceOut', 'bounceInOut',
  'inertia', 'spring', 'springSoft', 'springBouncy', 'springSnappy',
] as const;
