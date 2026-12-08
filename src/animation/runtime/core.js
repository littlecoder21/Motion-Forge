/*
 * MotionForge animation runtime: core
 * ------------------------------------------------------------------------------------------------
 * One runtime for the editor preview AND every export. Plain JavaScript, no dependencies.
 * The files in this folder are fragments: export/runtime-bundle.ts concatenates them inside one function scope,
 * so they share top-level names. Do not add imports/exports here.
 *
 * Contents: utilities, easing (bezier / steps / spring / bounce / elastic / inertia), colours, keyframe sampling,
 * timing maths, stagger ordering, channel registry, the property compositor and the DOM renderer.
 */

var DRIVERS = {};   // driver registry: name -> factory(ctx). raf.js and scroll.js register themselves; future drivers plug in here.
var CUSTOM_EASINGS = {};

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function isNum(v) { return typeof v === 'number' && isFinite(v); }
function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function num(v, d) { return isNum(v) ? v : d; }
function cssNum(v) { return String(Math.round(v * 10000) / 10000); }
function toArray(list) { return Array.prototype.slice.call(list || []); }
function mergeDeep(a, b) {
  if (!isObj(a) || !isObj(b)) return b === undefined ? a : b;
  var out = {}, k;
  for (k in a) out[k] = a[k];
  for (k in b) { if (b[k] === undefined) continue; out[k] = isObj(a[k]) && isObj(b[k]) ? mergeDeep(a[k], b[k]) : b[k]; }
  return out;
}
function seededRandom(seed) {
  var a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashString(str) {
  var h = 2166136261;
  for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/* ===================================================================== easing */

function easeLinear(t) { return t; }

function cubicBezier(x1, y1, x2, y2) {
  if (x1 === y1 && x2 === y2) return easeLinear;
  var cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  var cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  function sx(t) { return ((ax * t + bx) * t + cx) * t; }
  function sy(t) { return ((ay * t + by) * t + cy) * t; }
  function dx(t) { return (3 * ax * t + 2 * bx) * t + cx; }
  function solve(x) {
    var t = x, i, e, d;
    for (i = 0; i < 8; i++) { e = sx(t) - x; if (Math.abs(e) < 1e-6) return t; d = dx(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
    var lo = 0, hi = 1; t = x;
    for (i = 0; i < 40; i++) { e = sx(t); if (Math.abs(e - x) < 1e-6) return t; if (x > e) lo = t; else hi = t; t = (hi - lo) / 2 + lo; }
    return t;
  }
  return function (x) { return x <= 0 ? 0 : x >= 1 ? 1 : sy(solve(x)); };
}

function stepsEase(count, jump) {
  var n = Math.max(1, Math.round(count || 1));
  return function (t) {
    if (t <= 0) return 0; if (t >= 1) return 1;
    if (jump === 'start') return Math.min(1, Math.ceil(t * n) / n);
    if (jump === 'both') return Math.min(1, (Math.floor(t * n) + 1) / (n + 1));
    if (jump === 'none') return n === 1 ? 0 : Math.floor(t * n) / (n - 1);
    return Math.floor(t * n) / n;
  };
}

/** Damped spring, closed form, so it can be seeked and scrubbed. Time is normalised so t = 1 is the settling time. */
function springEase(o) {
  o = o || {};
  var k = Math.max(0.01, num(o.stiffness, 170)), c = Math.max(0, num(o.damping, 26)), m = Math.max(0.01, num(o.mass, 1)), v0 = num(o.velocity, 0);
  var w0 = Math.sqrt(k / m), zeta = c / (2 * Math.sqrt(k * m));
  function at(s) {
    if (zeta < 1 - 1e-6) {
      var wd = w0 * Math.sqrt(1 - zeta * zeta);
      return 1 - Math.exp(-zeta * w0 * s) * (Math.cos(wd * s) + ((zeta * w0 - v0) / wd) * Math.sin(wd * s));
    }
    if (zeta <= 1 + 1e-6) return 1 - Math.exp(-w0 * s) * (1 + (w0 - v0) * s);
    var r = w0 * Math.sqrt(zeta * zeta - 1), r1 = -zeta * w0 + r, r2 = -zeta * w0 - r;
    var c2 = (v0 + r1) / (r2 - r1), c1 = -1 - c2;
    return 1 + c1 * Math.exp(r1 * s) + c2 * Math.exp(r2 * s);
  }
  var settle = 0.05, step = 1 / 240, s;
  for (s = 0; s < 12; s += step) if (Math.abs(at(s) - 1) > 0.002) settle = s + step;
  settle = clamp(settle, 0.05, 12);
  var fn = function (t) { return t <= 0 ? 0 : t >= 1 ? 1 : at(t * settle); };
  fn.durationMs = Math.round(settle * 1000);
  return fn;
}

/** Bouncing ball: restitution below 1, first impact at the first bounce. */
function bounceEase(o) {
  o = o || {};
  var e = clamp(num(o.bounciness, 0.5), 0.05, 0.95), n = Math.max(1, Math.round(num(o.count, 3)));
  var segs = [{ d: 1, h: 0 }], total = 1, i;
  for (i = 1; i <= n; i++) { var d = 2 * Math.pow(e, i); segs.push({ d: d, h: Math.pow(e, 2 * i) }); total += d; }
  return function (t) {
    if (t <= 0) return 0; if (t >= 1) return 1;
    var x = t * total, acc = 0;
    for (var j = 0; j < segs.length; j++) {
      var sg = segs[j];
      if (x <= acc + sg.d || j === segs.length - 1) {
        var u = clamp((x - acc) / sg.d, 0, 1);
        return j === 0 ? u * u : 1 - sg.h * (1 - Math.pow(2 * u - 1, 2));
      }
      acc += sg.d;
    }
    return 1;
  };
}

function elasticEase(o) {
  o = o || {};
  var amp = Math.max(1, num(o.amplitude, 1)), per = Math.max(0.05, num(o.period, 0.3));
  var s = per / (2 * Math.PI) * Math.asin(1 / amp);
  return function (t) {
    if (t <= 0) return 0; if (t >= 1) return 1;
    return amp * Math.pow(2, -10 * t) * Math.sin((t - s) * (2 * Math.PI) / per) + 1;
  };
}

/** Exponential decay (friction): fast start that slides to a stop. */
function inertiaEase(o) {
  var f = Math.max(0.5, num(o && o.friction, 5)), end = 1 - Math.exp(-f);
  return function (t) { return t <= 0 ? 0 : t >= 1 ? 1 : (1 - Math.exp(-f * t)) / end; };
}

function powIn(n) { return function (t) { return Math.pow(t, n); }; }
function powOut(n) { return function (t) { return 1 - Math.pow(1 - t, n); }; }
function powInOut(n) { return function (t) { return t < 0.5 ? Math.pow(2, n - 1) * Math.pow(t, n) : 1 - Math.pow(-2 * t + 2, n) / 2; }; }
function bounceOutFn(t) {
  var n1 = 7.5625, d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
  if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
  return n1 * (t -= 2.625 / d1) * t + 0.984375;
}
var C1 = 1.70158, C2 = C1 * 1.525, C3 = C1 + 1, C4 = (2 * Math.PI) / 3, C5 = (2 * Math.PI) / 4.5;

var EASE_PRESETS = {
  linear: easeLinear,
  ease: cubicBezier(0.25, 0.1, 0.25, 1), easeIn: cubicBezier(0.42, 0, 1, 1), easeOut: cubicBezier(0, 0, 0.58, 1), easeInOut: cubicBezier(0.42, 0, 0.58, 1),
  smooth: cubicBezier(0.4, 0, 0.2, 1), snappy: cubicBezier(0.2, 0.9, 0.1, 1), emphasized: cubicBezier(0.2, 0, 0, 1), anticipate: cubicBezier(0.5, -0.4, 0.5, 1.4),
  sineIn: function (t) { return 1 - Math.cos(t * Math.PI / 2); }, sineOut: function (t) { return Math.sin(t * Math.PI / 2); }, sineInOut: function (t) { return -(Math.cos(Math.PI * t) - 1) / 2; },
  quadIn: powIn(2), quadOut: powOut(2), quadInOut: powInOut(2),
  cubicIn: powIn(3), cubicOut: powOut(3), cubicInOut: powInOut(3),
  quartIn: powIn(4), quartOut: powOut(4), quartInOut: powInOut(4),
  quintIn: powIn(5), quintOut: powOut(5), quintInOut: powInOut(5),
  expoIn: function (t) { return t === 0 ? 0 : Math.pow(2, 10 * t - 10); },
  expoOut: function (t) { return t === 1 ? 1 : 1 - Math.pow(2, -10 * t); },
  expoInOut: function (t) { return t === 0 ? 0 : t === 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2; },
  circIn: function (t) { return 1 - Math.sqrt(1 - t * t); }, circOut: function (t) { return Math.sqrt(1 - Math.pow(t - 1, 2)); },
  circInOut: function (t) { return t < 0.5 ? (1 - Math.sqrt(1 - Math.pow(2 * t, 2))) / 2 : (Math.sqrt(1 - Math.pow(-2 * t + 2, 2)) + 1) / 2; },
  backIn: function (t) { return C3 * t * t * t - C1 * t * t; }, backOut: function (t) { return 1 + C3 * Math.pow(t - 1, 3) + C1 * Math.pow(t - 1, 2); },
  backInOut: function (t) { return t < 0.5 ? (Math.pow(2 * t, 2) * ((C2 + 1) * 2 * t - C2)) / 2 : (Math.pow(2 * t - 2, 2) * ((C2 + 1) * (t * 2 - 2) + C2) + 2) / 2; },
  elasticIn: function (t) { return t === 0 ? 0 : t === 1 ? 1 : -Math.pow(2, 10 * t - 10) * Math.sin((t * 10 - 10.75) * C4); },
  elasticOut: function (t) { return t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * C4) + 1; },
  elasticInOut: function (t) { return t === 0 ? 0 : t === 1 ? 1 : t < 0.5 ? -(Math.pow(2, 20 * t - 10) * Math.sin((20 * t - 11.125) * C5)) / 2 : (Math.pow(2, -20 * t + 10) * Math.sin((20 * t - 11.125) * C5)) / 2 + 1; },
  bounceOut: bounceOutFn, bounceIn: function (t) { return 1 - bounceOutFn(1 - t); },
  bounceInOut: function (t) { return t < 0.5 ? (1 - bounceOutFn(1 - 2 * t)) / 2 : (1 + bounceOutFn(2 * t - 1)) / 2; },
  inertia: inertiaEase({ friction: 5 }),
  spring: springEase({ stiffness: 170, damping: 26, mass: 1 }),
  springSoft: springEase({ stiffness: 90, damping: 18, mass: 1 }),
  springBouncy: springEase({ stiffness: 220, damping: 12, mass: 1 }),
  springSnappy: springEase({ stiffness: 400, damping: 30, mass: 1 })
};

var easeCache = {};
/**
 * Easing spec -> function(t). Accepts a preset name, 'cubic-bezier(a,b,c,d)', 'steps(n,jump)', 'spring(k,c,m)',
 * a registered custom name, a function, or an object: { type: 'bezier'|'steps'|'spring'|'bounce'|'elastic'|'inertia'|'custom', ... }.
 */
function resolveEasing(spec, warn) {
  if (typeof spec === 'function') return spec;
  if (spec === undefined || spec === null || spec === '') return easeLinear;
  var key = typeof spec === 'string' ? spec : JSON.stringify(spec);
  if (easeCache[key]) return easeCache[key];
  var fn = null, m, p;
  if (typeof spec === 'string') {
    if (EASE_PRESETS[spec]) fn = EASE_PRESETS[spec];
    else if (CUSTOM_EASINGS[spec]) fn = CUSTOM_EASINGS[spec];
    else if ((m = /^cubic-bezier\(\s*([^)]+)\)$/.exec(spec)) && (p = m[1].split(',').map(parseFloat)).length === 4 && p.every(isNum)) fn = cubicBezier(clamp(p[0], 0, 1), p[1], clamp(p[2], 0, 1), p[3]);
    else if ((m = /^steps\(\s*(\d+)\s*(?:,\s*(start|end|both|none)\s*)?\)$/.exec(spec))) fn = stepsEase(+m[1], m[2] || 'end');
    else if ((m = /^spring\(\s*([^)]*)\)$/.exec(spec))) { p = m[1].split(',').map(parseFloat); fn = springEase({ stiffness: p[0], damping: p[1], mass: p[2], velocity: p[3] }); }
  } else if (isObj(spec)) {
    switch (spec.type) {
      case 'bezier': p = spec.points || spec.p || [0.25, 0.1, 0.25, 1]; fn = cubicBezier(clamp(num(p[0], 0), 0, 1), num(p[1], 0), clamp(num(p[2], 1), 0, 1), num(p[3], 1)); break;
      case 'steps': fn = stepsEase(spec.count, spec.jump); break;
      case 'spring': fn = springEase(spec); break;
      case 'bounce': fn = bounceEase(spec); break;
      case 'elastic': fn = elasticEase(spec); break;
      case 'inertia': fn = inertiaEase(spec); break;
      case 'custom': fn = CUSTOM_EASINGS[spec.name] || null; break;
      case 'preset': fn = EASE_PRESETS[spec.name] || null; break;
    }
  }
  if (!fn) { if (warn) warn('Unknown easing "' + key + '", using linear'); return easeLinear; }
  easeCache[key] = fn;
  return fn;
}
function registerEasing(name, fn) { if (typeof fn === 'function') { CUSTOM_EASINGS[name] = fn; easeCache = {}; } }

/* ===================================================================== colours */

var NAMED = { transparent: [0, 0, 0, 0], black: [0, 0, 0, 1], white: [255, 255, 255, 1], red: [255, 0, 0, 1], green: [0, 128, 0, 1], blue: [0, 0, 255, 1], yellow: [255, 255, 0, 1], orange: [255, 165, 0, 1], purple: [128, 0, 128, 1], gray: [128, 128, 128, 1], grey: [128, 128, 128, 1] };
function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360; s = clamp(s, 0, 1); l = clamp(l, 0, 1);
  if (s === 0) return [l * 255, l * 255, l * 255];
  var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  function f(t) { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}
/** '#rgb', '#rrggbb', '#rrggbbaa', rgb()/rgba(), hsl()/hsla(), a few names -> [r, g, b, a] or null. */
function parseColor(s) {
  if (typeof s !== 'string') return null;
  s = s.trim().toLowerCase();
  if (NAMED[s]) return NAMED[s].slice();
  var m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    var h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split('').map(function (c) { return c + c; }).join('');
    if (h.length === 6 || h.length === 8) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
    return null;
  }
  m = /^(rgba?|hsla?)\(\s*([^)]+)\)$/.exec(s);
  if (!m) return null;
  var parts = m[2].replace(/[\/,]/g, ' ').trim().split(/\s+/);
  if (parts.length < 3) return null;
  var a = parts.length > 3 ? (/%$/.test(parts[3]) ? parseFloat(parts[3]) / 100 : parseFloat(parts[3])) : 1;
  var v = parts.slice(0, 3).map(parseFloat);
  if (v.some(function (x) { return !isNum(x); }) || !isNum(a)) return null;
  if (m[1].charAt(0) === 'h') { var rgb = hslToRgb(v[0], v[1] / 100, v[2] / 100); return [rgb[0], rgb[1], rgb[2], a]; }
  return [v[0], v[1], v[2], a];
}
function formatColor(c) {
  var r = Math.round(clamp(c[0], 0, 255)), g = Math.round(clamp(c[1], 0, 255)), b = Math.round(clamp(c[2], 0, 255)), a = Math.round(clamp(c[3], 0, 1) * 1000) / 1000;
  return a >= 1 ? 'rgb(' + r + ', ' + g + ', ' + b + ')' : 'rgba(' + r + ', ' + g + ', ' + b + ', ' + a + ')';
}
function mixColor(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]; }

/* ===================================================================== channels */

/**
 * Every animatable property is a channel with a default. Drivers never write CSS; they contribute values to channels
 * and the compositor + renderer produce the one final style per element.
 */
var CHANNELS = {
  translateX: { def: 0, unit: 'px', kind: 'transform' }, translateY: { def: 0, unit: 'px', kind: 'transform' }, translateZ: { def: 0, unit: 'px', kind: 'transform' },
  scale: { def: 1, unit: '', kind: 'transform' }, scaleX: { def: 1, unit: '', kind: 'transform' }, scaleY: { def: 1, unit: '', kind: 'transform' }, scaleZ: { def: 1, unit: '', kind: 'transform' },
  rotateX: { def: 0, unit: 'deg', kind: 'transform' }, rotateY: { def: 0, unit: 'deg', kind: 'transform' }, rotateZ: { def: 0, unit: 'deg', kind: 'transform' },
  skewX: { def: 0, unit: 'deg', kind: 'transform' }, skewY: { def: 0, unit: 'deg', kind: 'transform' },
  perspective: { def: 0, unit: 'px', kind: 'transform' },
  originX: { def: 50, unit: '%', kind: 'origin' }, originY: { def: 50, unit: '%', kind: 'origin' },
  opacity: { def: 1, unit: '', kind: 'style', min: 0, max: 1 },
  blur: { def: 0, unit: 'px', kind: 'filter' }, brightness: { def: 1, unit: '', kind: 'filter' }, contrast: { def: 1, unit: '', kind: 'filter' },
  saturate: { def: 1, unit: '', kind: 'filter' }, grayscale: { def: 0, unit: '', kind: 'filter' }, hueRotate: { def: 0, unit: 'deg', kind: 'filter' },
  sepia: { def: 0, unit: '', kind: 'filter' }, invert: { def: 0, unit: '', kind: 'filter' },
  clipTop: { def: 0, unit: '%', kind: 'clip' }, clipRight: { def: 0, unit: '%', kind: 'clip' }, clipBottom: { def: 0, unit: '%', kind: 'clip' }, clipLeft: { def: 0, unit: '%', kind: 'clip' },
  clipRadius: { def: 0, unit: 'px', kind: 'clip' },
  clipCircle: { def: 150, unit: '%', kind: 'clip' }, clipX: { def: 50, unit: '%', kind: 'clip' }, clipY: { def: 50, unit: '%', kind: 'clip' },
  width: { def: null, unit: 'px', kind: 'style', min: 0 }, height: { def: null, unit: 'px', kind: 'style', min: 0 },
  borderRadius: { def: 0, unit: 'px', kind: 'style' },
  backgroundColor: { def: null, unit: '', kind: 'style', color: true }, color: { def: null, unit: '', kind: 'style', color: true }
};
/** 'var:--name' channels animate a custom CSS property. */
function channelInfo(id) {
  if (CHANNELS[id]) return CHANNELS[id];
  if (typeof id === 'string' && id.indexOf('var:--') === 0) return { def: 0, unit: '', kind: 'var' };
  return null;
}
var MOTION_KINDS = { transform: 1, origin: 1 };
function isMotionChannel(id) { var i = channelInfo(id); return !!i && !!MOTION_KINDS[i.kind]; }

/* ===================================================================== keyframes */

/** Value of one track at progress p (0..1, may overshoot when an easing overshoots). Keyframes are sorted by t. */
function sampleTrack(track, p, defaultEase, warn) {
  var k = track.keyframes;
  if (!k || !k.length) return undefined;
  var n = k.length;
  if (n === 1 || p <= k[0].t) return k[0].v;
  if (p >= k[n - 1].t) return k[n - 1].v;
  var i = 0;
  while (i < n - 2 && p >= k[i + 1].t) i++;
  var a = k[i], b = k[i + 1], span = b.t - a.t;
  if (a.hold || span <= 0) return a.v;
  var local = (p - a.t) / span;
  var e = a.e !== undefined && a.e !== null ? a.e : track.e !== undefined ? track.e : defaultEase;
  local = resolveEasing(e, warn)(local);
  return mixValue(a.v, b.v, local);
}
function mixValue(a, b, t) {
  if (isNum(a) && isNum(b)) return lerp(a, b, t);
  var ca = parseColor(a), cb = parseColor(b);
  if (ca && cb) return formatColor(mixColor(ca, cb, clamp(t, 0, 1)));
  return t >= 1 ? b : a;
}

/* ===================================================================== timing */

/**
 * Pure timing maths. `t` is milliseconds on the animation's own clock, 0 = the moment it was placed on its timeline.
 * Returns { phase: 'before'|'active'|'after', progress: 0..1, iteration }.
 * fill: 'none' | 'backwards' | 'forwards' | 'both' decides whether before/after still produce a progress (null = no contribution).
 */
function timingState(timing, t) {
  var delay = num(timing.delay, 0), dur = Math.max(0, num(timing.duration, 1000)), rep = timing.repeat === -1 || timing.repeat === Infinity ? Infinity : Math.max(0, Math.floor(num(timing.repeat, 0)));
  var dir = timing.direction || 'normal', alt = !!timing.yoyo || dir === 'alternate' || dir === 'alternate-reverse', rev0 = dir === 'reverse' || dir === 'alternate-reverse', flip = !!timing.reverse;
  var fill = timing.fill || 'both';
  function prog(x, iter) { var r = rev0; if (alt && iter % 2 === 1) r = !r; if (flip) r = !r; return r ? 1 - x : x; }
  var local = t - delay;
  if (local < 0) return { phase: 'before', progress: fill === 'backwards' || fill === 'both' ? prog(0, 0) : null, iteration: 0 };
  if (dur === 0) return { phase: 'after', progress: fill === 'forwards' || fill === 'both' ? prog(1, 0) : null, iteration: 0 };
  var total = dur * (rep + 1);
  if (local >= total) {
    var last = rep === Infinity ? 0 : rep;
    return { phase: 'after', progress: fill === 'forwards' || fill === 'both' ? prog(1, last) : null, iteration: last };
  }
  var iter = Math.floor(local / dur);
  return { phase: 'active', progress: prog((local - iter * dur) / dur, iter), iteration: iter };
}
/** Total active length in ms (Infinity for endless loops). */
function activeDuration(timing) {
  var rep = timing.repeat === -1 || timing.repeat === Infinity ? Infinity : Math.max(0, Math.floor(num(timing.repeat, 0)));
  return num(timing.delay, 0) + Math.max(0, num(timing.duration, 1000)) * (rep + 1);
}

/* ===================================================================== stagger */

/**
 * Normalised order values (0 = first to move, 1 = last) for n items.
 * cfg: { from: 'start'|'end'|'center'|'edges'|'random'|'custom'|<index>, direction: 'forward'|'reverse', grid: { cols, rows }, order: [..], seed, ease }
 */
function staggerOrder(n, cfg) {
  cfg = cfg || {};
  if (n <= 1) return n === 1 ? [0] : [];
  var from = cfg.from === undefined ? 'start' : cfg.from, out = [], i, d, max;
  var grid = cfg.grid && cfg.grid.cols > 0 ? cfg.grid : null;
  if (from === 'custom' && cfg.order && cfg.order.length) {
    max = 0; for (i = 0; i < n; i++) max = Math.max(max, num(cfg.order[i], i));
    for (i = 0; i < n; i++) out.push(max > 0 ? num(cfg.order[i], i) / max : 0);
  } else if (from === 'random') {
    var rnd = seededRandom(num(cfg.seed, 1)), idx = [];
    for (i = 0; i < n; i++) idx.push(i);
    for (i = n - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), tmp = idx[i]; idx[i] = idx[j]; idx[j] = tmp; }
    for (i = 0; i < n; i++) out[idx[i]] = i / (n - 1);
  } else if (grid) {
    var cols = Math.max(1, Math.floor(grid.cols)), rows = Math.max(1, Math.ceil(grid.rows > 0 ? grid.rows : n / cols));
    var ox, oy, edges = from === 'edges';
    if (from === 'end') { ox = cols - 1; oy = rows - 1; } else if (from === 'center' || edges) { ox = (cols - 1) / 2; oy = (rows - 1) / 2; }
    else if (isNum(from)) { ox = from % cols; oy = Math.floor(from / cols); } else { ox = 0; oy = 0; }
    max = 0;
    for (i = 0; i < n; i++) { d = Math.sqrt(Math.pow(i % cols - ox, 2) + Math.pow(Math.floor(i / cols) - oy, 2)); out.push(d); if (d > max) max = d; }
    for (i = 0; i < n; i++) { out[i] = max > 0 ? out[i] / max : 0; if (edges) out[i] = 1 - out[i]; }
  } else {
    var mid = (n - 1) / 2;
    for (i = 0; i < n; i++) {
      if (from === 'end') d = (n - 1 - i) / (n - 1);
      else if (from === 'center') d = Math.abs(i - mid) / mid;
      else if (from === 'edges') d = 1 - Math.abs(i - mid) / mid;
      else if (isNum(from)) { var f = clamp(Math.round(from), 0, n - 1); d = Math.abs(i - f) / Math.max(f, n - 1 - f, 1); }
      else d = i / (n - 1);
      out.push(d);
    }
  }
  if (cfg.direction === 'reverse') for (i = 0; i < n; i++) out[i] = 1 - out[i];
  if (cfg.ease) { var ef = resolveEasing(cfg.ease); for (i = 0; i < n; i++) out[i] = clamp(ef(clamp(out[i], 0, 1)), 0, 1); }
  return out;
}

/* ===================================================================== compositor */

function foldChannel(channel, list, warn) {
  var info = channelInfo(channel) || { def: 0, kind: 'var' };
  list.sort(function (a, b) { return a.priority - b.priority || a.order - b.order; });
  // The unit is the one of the winning replace contribution (the base); add / multiply / blend must agree with it.
  var unit, owner = null, i, c;
  for (i = 0; i < list.length; i++) if (list[i].mode === 'replace' || unit === undefined) unit = list[i].unit;
  if (info.color) {
    var accC = null;
    for (i = 0; i < list.length; i++) {
      c = list[i]; var col = parseColor(c.value);
      if (!col) continue;
      if (c.mode === 'blend' && accC) accC = mixColor(accC, col, clamp(c.weight, 0, 1)); else { accC = col; owner = c.owner; }
    }
    return accC ? { v: formatColor(accC), unit: '', owner: owner } : null;
  }
  var acc = info.def === null ? 0 : info.def, def = acc;
  for (i = 0; i < list.length; i++) {
    c = list[i];
    if (!isNum(c.value)) continue;
    if (c.unit !== unit && c.mode !== 'replace') { if (warn) warn('Channel "' + channel + '": ignored a contribution in "' + c.unit + '" because the winning one uses "' + unit + '"'); continue; }
    if (c.mode === 'add') acc = acc + (c.value - def);
    else if (c.mode === 'multiply') acc = acc * c.value;
    else if (c.mode === 'blend') acc = acc + (c.value - acc) * clamp(c.weight, 0, 1);
    else { acc = c.value; owner = c.owner; }
  }
  if (isNum(info.min)) acc = Math.max(info.min, acc);
  if (isNum(info.max)) acc = Math.min(info.max, acc);
  return { v: acc, unit: unit, owner: owner };
}

/**
 * Collects per-owner contributions per element and channel, resolves them (priority, then declaration order) and hands
 * the result to the renderer. Nothing else in the runtime writes element styles.
 *   replace   - the contribution wins (highest priority wins ties by order)
 *   add       - adds the offset from the channel default
 *   multiply  - multiplies the running value
 *   blend     - moves the running value toward the contribution by `weight`
 */
function createCompositor(renderer, warn) {
  var els = new Map(), dirty = new Set();
  function state(el) { var s = els.get(el); if (!s) { s = { ch: {} }; els.set(el, s); } return s; }
  function set(el, channel, owner, value, o) {
    var s = state(el), m = s.ch[channel];
    if (!m) m = s.ch[channel] = new Map();
    var mode = o.mode || 'replace', pri = num(o.priority, 0), w = num(o.weight, 1), ord = num(o.order, 0), unit = o.unit === undefined ? '' : o.unit;
    var prev = m.get(owner);
    if (prev && prev.value === value && prev.mode === mode && prev.priority === pri && prev.weight === w && prev.unit === unit && prev.order === ord) return;
    m.set(owner, { owner: owner, value: value, mode: mode, priority: pri, weight: w, order: ord, unit: unit });
    dirty.add(el);
  }
  function clear(el, channel, owner) {
    var s = els.get(el); if (!s || !s.ch[channel]) return;
    if (s.ch[channel].delete(owner)) { if (!s.ch[channel].size) delete s.ch[channel]; dirty.add(el); }
  }
  function clearOwner(owner) {
    els.forEach(function (s, el) {
      for (var ch in s.ch) if (s.ch[ch].delete(owner)) { if (!s.ch[ch].size) delete s.ch[ch]; dirty.add(el); }
    });
  }
  function resolveEl(s) {
    var res = {};
    for (var ch in s.ch) { var r = foldChannel(ch, Array.from(s.ch[ch].values()), warn); if (r) res[ch] = r; }
    return res;
  }
  function flush() {
    dirty.forEach(function (el) {
      var s = els.get(el); if (!s) return;
      var res = resolveEl(s);
      renderer.write(el, res);
      if (!Object.keys(s.ch).length) els.delete(el);
    });
    dirty.clear();
  }
  function markAllDirty() { els.forEach(function (s, el) { dirty.add(el); }); }
  return {
    set: set, clear: clear, clearOwner: clearOwner, flush: flush, markAllDirty: markAllDirty,
    /** Final value of a channel on an element (undefined when nothing animates it). */
    resolve: function (el, channel) { var s = els.get(el); if (!s || !s.ch[channel]) return undefined; var r = foldChannel(channel, Array.from(s.ch[channel].values()), warn); return r ? r.v : undefined; },
    /** Animation id that currently owns a channel through a replace contribution, or null. */
    owner: function (el, channel) { var s = els.get(el); if (!s || !s.ch[channel]) return null; var r = foldChannel(channel, Array.from(s.ch[channel].values()), warn); return r ? r.owner : null; },
    has: function (el) { return els.has(el); },
    size: function () { return els.size; }
  };
}

/* ===================================================================== renderer */

function composeTransform(r) {
  var parts = [];
  function v(c, d) { return r[c] ? r[c].v : d; }
  function len(c) { return r[c] ? cssNum(r[c].v) + (r[c].unit || 'px') : '0px'; }
  if (r.perspective && r.perspective.v > 0) parts.push('perspective(' + cssNum(r.perspective.v) + 'px)');
  if (r.translateX || r.translateY || r.translateZ) parts.push(r.translateZ ? 'translate3d(' + len('translateX') + ', ' + len('translateY') + ', ' + len('translateZ') + ')' : 'translate(' + len('translateX') + ', ' + len('translateY') + ')');
  if (r.rotateX) parts.push('rotateX(' + cssNum(r.rotateX.v) + 'deg)');
  if (r.rotateY) parts.push('rotateY(' + cssNum(r.rotateY.v) + 'deg)');
  if (r.rotateZ) parts.push('rotate(' + cssNum(r.rotateZ.v) + 'deg)');
  if (r.skewX || r.skewY) parts.push('skew(' + cssNum(v('skewX', 0)) + 'deg, ' + cssNum(v('skewY', 0)) + 'deg)');
  if (r.scale || r.scaleX || r.scaleY || r.scaleZ) {
    var s = v('scale', 1), sx = v('scaleX', 1) * s, sy = v('scaleY', 1) * s;
    parts.push(r.scaleZ ? 'scale3d(' + cssNum(sx) + ', ' + cssNum(sy) + ', ' + cssNum(r.scaleZ.v) + ')' : 'scale(' + cssNum(sx) + ', ' + cssNum(sy) + ')');
  }
  return parts.join(' ');
}
var FILTERS = [['blur', 'px'], ['brightness', ''], ['contrast', ''], ['saturate', ''], ['grayscale', ''], ['hueRotate', 'deg'], ['sepia', ''], ['invert', '']];
var FILTER_FN = { blur: 'blur', brightness: 'brightness', contrast: 'contrast', saturate: 'saturate', grayscale: 'grayscale', hueRotate: 'hue-rotate', sepia: 'sepia', invert: 'invert' };

/** Resolved channels -> { cssProperty: value }. `base` carries the element's own transform/filter so author styles survive. */
function composeStyle(r, base) {
  var css = {}, t = composeTransform(r);
  if (t) css['transform'] = (base && base.transform ? base.transform + ' ' : '') + t;
  if (r.originX || r.originY) css['transform-origin'] = cssNum(r.originX ? r.originX.v : 50) + '% ' + cssNum(r.originY ? r.originY.v : 50) + '%';
  if (r.opacity) css['opacity'] = cssNum(r.opacity.v);
  var f = [], i;
  for (i = 0; i < FILTERS.length; i++) { var fc = FILTERS[i][0]; if (r[fc]) f.push(FILTER_FN[fc] + '(' + cssNum(r[fc].v) + FILTERS[i][1] + ')'); }
  if (f.length) css['filter'] = (base && base.filter ? base.filter + ' ' : '') + f.join(' ');
  if (r.clipCircle || r.clipX || r.clipY) css['clip-path'] = 'circle(' + cssNum(r.clipCircle ? r.clipCircle.v : 150) + '% at ' + cssNum(r.clipX ? r.clipX.v : 50) + '% ' + cssNum(r.clipY ? r.clipY.v : 50) + '%)';
  else if (r.clipTop || r.clipRight || r.clipBottom || r.clipLeft || r.clipRadius) {
    var g = function (c) { return cssNum(r[c] ? r[c].v : 0) + '%'; };
    css['clip-path'] = 'inset(' + g('clipTop') + ' ' + g('clipRight') + ' ' + g('clipBottom') + ' ' + g('clipLeft') + (r.clipRadius ? ' round ' + cssNum(r.clipRadius.v) + 'px' : '') + ')';
  }
  if (r.borderRadius) css['border-radius'] = cssNum(r.borderRadius.v) + 'px';
  if (r.width) css['width'] = cssNum(r.width.v) + (r.width.unit || 'px');
  if (r.height) css['height'] = cssNum(r.height.v) + (r.height.unit || 'px');
  if (r.backgroundColor) css['background-color'] = r.backgroundColor.v;
  if (r.color) css['color'] = r.color.v;
  if (css['transform'] || css['opacity'] || css['filter']) css['will-change'] = [css['transform'] ? 'transform' : '', css['opacity'] ? 'opacity' : '', css['filter'] ? 'filter' : ''].filter(Boolean).join(', ');
  for (var ch in r) if (ch.indexOf('var:--') === 0) css[ch.slice(4)] = cssNum(r[ch].v) + (r[ch].unit || '');
  return css;
}

/** The only code that writes element styles. Remembers what was there before so everything can be put back. */
function createRenderer(win) {
  var store = new WeakMap(), touched = new Set();
  function readBase(el) {
    var b = { transform: '', filter: '' };
    try {
      var cs = win && win.getComputedStyle ? win.getComputedStyle(el) : null;
      if (cs) { if (cs.transform && cs.transform !== 'none') b.transform = cs.transform; if (cs.filter && cs.filter !== 'none') b.filter = cs.filter; }
    } catch (e) { /* detached or unsupported: no base */ }
    return b;
  }
  function restoreProp(el, s, p) {
    var o = s.orig[p];
    if (o) el.style.setProperty(p, o); else el.style.removeProperty(p);
    delete s.applied[p]; delete s.orig[p];
  }
  function write(el, res) {
    var s = store.get(el);
    if (!s) { s = { applied: {}, orig: {}, base: readBase(el) }; store.set(el, s); }
    var css = composeStyle(res, s.base), p;
    for (p in css) {
      if (s.applied[p] === css[p]) continue;
      if (!(p in s.orig)) s.orig[p] = el.style.getPropertyValue(p);
      el.style.setProperty(p, css[p]); s.applied[p] = css[p];
    }
    for (p in s.applied) if (!(p in css)) restoreProp(el, s, p);
    if (Object.keys(s.applied).length) touched.add(el); else touched.delete(el);
  }
  /**
   * Take our inline styles off every animated element and re-read the author's own transform/filter. Call before measuring
   * layout (an element that is mid-transform would report a shifted position); re-apply with compositor.markAllDirty() + flush().
   */
  function rebase() {
    touched.forEach(function (el) {
      var s = store.get(el); if (!s) return;
      for (var p in s.applied) { var o = s.orig[p]; if (o) el.style.setProperty(p, o); else el.style.removeProperty(p); }
      s.applied = {};
      s.base = readBase(el);
    });
  }
  function release() {
    touched.forEach(function (el) { var s = store.get(el); if (s) for (var p in s.applied) restoreProp(el, s, p); });
    touched.clear();
  }
  return { write: write, rebase: rebase, release: release, touched: function () { return touched; } };
}
