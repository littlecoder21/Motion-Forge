// @ts-nocheck
/* eslint-disable */
/**
 * MotionForge carousel runtime.
 *
 * Two motion paths share one engine:
 *  - Projects WITHOUT a `mo` profile run the original (legacy) motion code, unchanged.
 *  - Projects WITH a `mo` profile run the composable Motion Engine (see makeKit below and docs/MOTION_ARCHITECTURE.md).
 *
 * One continuous-position engine ("pos" = fractional slide index) drives every layout, transition and 3D formation.
 * The live preview and all exports run THIS function, so what you see is what you ship.
 *
 * Everything lives inside createCarousel on purpose: exporters embed `createCarousel.toString()`, which only works
 * when the function has no references to outside scope. Do not hoist helpers out of it.
 */
export function createCarousel(root: HTMLElement, initial: any, hooks?: any): any {
  hooks = hooks || {};
  if (hooks.__kit) return makeKit(); // test / editor access to the pure motion kit — no DOM is touched
  const KIT = makeKit();
  // ======================================================================================================
  // MOTION ENGINE KIT
  // Pure, DOM-free and deterministic: easing, direction, transform composition, timing windows, stagger,
  // motion paths, velocity sampling, secondary motion, normalisation and legacy migration.
  // It lives INSIDE createCarousel on purpose (exporters embed createCarousel.toString()), and is reachable
  // for tests and the editor through createCarousel(null, null, { __kit: true }).
  // ======================================================================================================
  function makeKit() {
    const PI = Math.PI, RAD = PI / 180;
    const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
    const mix = (a, b, t) => a + (b - a) * t;
    const fin = (v) => typeof v === 'number' && v - v === 0;
    const num = (v, d, lo, hi) => (fin(v) ? clamp(v, lo, hi) : d);
    const flag = (v, d) => (typeof v === 'boolean' ? v : d);
    const pick = (v, list, d) => (list.indexOf(v) >= 0 ? v : d);
    const isO = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
    const r2 = (v) => Math.round(v * 100) / 100;

    // ---------------------------------------------------------------- easing
    const bez = (x1, y1, x2, y2) => {
      const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
      const sx = (t) => ((ax * t + bx) * t + cx) * t, sy = (t) => ((ay * t + by) * t + cy) * t, dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
      return (x) => {
        if (x <= 0) return 0; if (x >= 1) return 1;
        let t = x;
        for (let i = 0; i < 8; i++) { const e = sx(t) - x; if (Math.abs(e) < 1e-5) return sy(t); const d = dx(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
        let lo = 0, hi = 1; t = x;
        for (let i = 0; i < 24; i++) { const e = sx(t); if (Math.abs(e - x) < 1e-5) break; if (x > e) lo = t; else hi = t; t = (lo + hi) / 2; }
        return sy(t);
      };
    };
    const inOut = (fi, fo) => (t) => (t < 0.5 ? fi(2 * t) / 2 : 0.5 + fo(2 * t - 1) / 2);
    const powIn = (n) => (t) => Math.pow(t, n), powOut = (n) => (t) => 1 - Math.pow(1 - t, n);
    const bounceOut = (t) => {
      const n1 = 7.5625, d1 = 2.75;
      if (t < 1 / d1) return n1 * t * t;
      if (t < 2 / d1) { t -= 1.5 / d1; return n1 * t * t + 0.75; }
      if (t < 2.5 / d1) { t -= 2.25 / d1; return n1 * t * t + 0.9375; }
      t -= 2.625 / d1; return n1 * t * t + 0.984375;
    };
    const bounceIn = (t) => 1 - bounceOut(1 - t);
    // Back is a DEDICATED overshoot curve (never shared with spring): s = 1.70158 * overshoot.
    const backIn = (s) => (t) => t * t * ((s + 1) * t - s);
    const backOut = (s) => (t) => { t -= 1; return 1 + t * t * ((s + 1) * t + s); };
    const elasticOut = (a, p) => { const s = (p / (2 * PI)) * Math.asin(1 / a), k = (2 * PI) / p; return (t) => (t <= 0 ? 0 : t >= 1 ? 1 : a * Math.pow(2, -10 * t) * Math.sin((t - s) * k) + 1); };
    const elasticIn = (a, p) => { const s = (p / (2 * PI)) * Math.asin(1 / a), k = (2 * PI) / p; return (t) => (t <= 0 ? 0 : t >= 1 ? 1 : -a * Math.pow(2, 10 * (t - 1)) * Math.sin((t - 1 - s) * k)); };
    // Spring is a PHYSICAL damped-spring step response, time-normalised so it has settled (within 0.5%) at t = 1.
    // zeta < 1 underdamped (bounces), zeta = 1 critical, zeta > 1 overdamped (creeps).
    const springStep = (zeta) => {
      const z = clamp(zeta, 0.05, 3);
      let f;
      if (Math.abs(z - 1) < 1e-3) f = (t) => 1 - Math.exp(-t) * (1 + t);
      else if (z < 1) { const wd = Math.sqrt(1 - z * z); f = (t) => 1 - Math.exp(-z * t) * (Math.cos(wd * t) + (z / wd) * Math.sin(wd * t)); }
      else { const s = Math.sqrt(z * z - 1), a = z - s, b = z + s; f = (t) => 1 - (b * Math.exp(-a * t) - a * Math.exp(-b * t)) / (b - a); }
      let T = 1; for (let tau = 0.05; tau < 400; tau += 0.05) if (Math.abs(f(tau) - 1) > 0.005) T = tau;
      T += 0.05;
      const end = f(T);
      return (x) => (x <= 0 ? 0 : x >= 1 ? 1 : f(x * T) + (1 - end) * x * x * (3 - 2 * x));
    };
    // Custom curve: monotone cubic (Fritsch-Carlson) through user control points, pinned to (0,0) and (1,1).
    const curveEase = (flat) => {
      const pts = [[0, 0]];
      for (let i = 0; i + 1 < flat.length; i += 2) if (flat[i] > 0.001 && flat[i] < 0.999) pts.push([flat[i], flat[i + 1]]);
      pts.push([1, 1]);
      pts.sort((a, b) => a[0] - b[0]);
      const xs = [], ys = [];
      pts.forEach((p) => { if (xs.length && p[0] - xs[xs.length - 1] < 1e-3) ys[ys.length - 1] = p[1]; else { xs.push(p[0]); ys.push(p[1]); } });
      const n = xs.length; if (n < 2) return (t) => t;
      const dx = [], sl = [], m = [];
      for (let i = 0; i < n - 1; i++) { dx[i] = xs[i + 1] - xs[i]; sl[i] = (ys[i + 1] - ys[i]) / dx[i]; }
      m[0] = sl[0]; m[n - 1] = sl[n - 2];
      for (let i = 1; i < n - 1; i++) m[i] = sl[i - 1] * sl[i] <= 0 ? 0 : (sl[i - 1] + sl[i]) / 2;
      for (let i = 0; i < n - 1; i++) {
        if (sl[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
        const a = m[i] / sl[i], b = m[i + 1] / sl[i], h = a * a + b * b;
        if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * sl[i]; m[i + 1] = t * b * sl[i]; }
      }
      return (x) => {
        let i = n - 2; for (let j = 0; j < n - 1; j++) if (x <= xs[j + 1]) { i = j; break; }
        const h = dx[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
      };
    };
    const EASE_IDS = ['linear', 'ease', 'easeIn', 'easeOut', 'easeInOut', 'quadIn', 'quadOut', 'quadInOut', 'cubicIn', 'cubicOut', 'cubicInOut', 'quartIn', 'quartOut', 'quartInOut', 'quintIn', 'quintOut', 'quintInOut', 'circIn', 'circOut', 'circInOut', 'expoIn', 'expoOut', 'expoInOut', 'sineIn', 'sineOut', 'sineInOut', 'backIn', 'backOut', 'backInOut', 'elasticIn', 'elasticOut', 'elasticInOut', 'bounceIn', 'bounceOut', 'bounceInOut', 'bezier', 'curve', 'spring', 'critical', 'under', 'over', 'inertia'];
    const buildEase = (e) => {
      const t = e.t, s = 1.70158 * e.os;
      switch (t) {
        case 'ease': return bez(0.25, 0.1, 0.25, 1);
        case 'easeIn': return bez(0.42, 0, 1, 1);
        case 'easeOut': return bez(0, 0, 0.58, 1);
        case 'easeInOut': return bez(0.42, 0, 0.58, 1);
        case 'bezier': return bez(e.b[0], e.b[1], e.b[2], e.b[3]);
        case 'curve': return curveEase(e.pts || []);
        case 'spring': return springStep(e.z);
        case 'critical': return springStep(1);
        case 'under': return springStep(Math.min(e.z, 0.8));
        case 'over': return springStep(Math.max(e.z, 1.3));
        case 'inertia': return (x) => (1 - Math.exp(-5 * x)) / (1 - Math.exp(-5));
        case 'backIn': return backIn(s);
        case 'backOut': return backOut(s);
        case 'backInOut': return inOut(backIn(s), backOut(s));
        case 'elasticIn': return elasticIn(e.amp, e.per);
        case 'elasticOut': return elasticOut(e.amp, e.per);
        case 'elasticInOut': return inOut(elasticIn(e.amp, e.per), elasticOut(e.amp, e.per));
        case 'bounceIn': return bounceIn;
        case 'bounceOut': return bounceOut;
        case 'bounceInOut': return inOut(bounceIn, bounceOut);
        case 'circIn': return (x) => 1 - Math.sqrt(1 - x * x);
        case 'circOut': return (x) => Math.sqrt(1 - (x - 1) * (x - 1));
        case 'circInOut': return inOut((x) => 1 - Math.sqrt(1 - x * x), (x) => Math.sqrt(1 - (x - 1) * (x - 1)));
        case 'expoIn': return (x) => (x === 0 ? 0 : Math.pow(2, 10 * x - 10));
        case 'expoOut': return (x) => (x === 1 ? 1 : 1 - Math.pow(2, -10 * x));
        case 'expoInOut': return inOut((x) => (x === 0 ? 0 : Math.pow(2, 10 * x - 10)), (x) => (x === 1 ? 1 : 1 - Math.pow(2, -10 * x)));
        case 'sineIn': return (x) => 1 - Math.cos((x * PI) / 2);
        case 'sineOut': return (x) => Math.sin((x * PI) / 2);
        case 'sineInOut': return (x) => -(Math.cos(PI * x) - 1) / 2;
        default: {
          const m = /^(quad|cubic|quart|quint)(In|Out|InOut)$/.exec(t);
          if (m) { const n = { quad: 2, cubic: 3, quart: 4, quint: 5 }[m[1]]; return m[2] === 'In' ? powIn(n) : m[2] === 'Out' ? powOut(n) : inOut(powIn(n), powOut(n)); }
          return (x) => x;
        }
      }
    };
    const easeCache = {};
    let easeCount = 0;
    /** Compiled easing. Inside [0,1] it follows the curve exactly; outside it passes the value through, so physics overshoot is never clipped. */
    const makeEase = (e) => {
      e = e || { t: 'linear', os: 1, amp: 1, per: 0.3, z: 0.55, b: [0.22, 0.75, 0.25, 1], pts: [] };
      const key = e.t + '|' + e.os + '|' + e.amp + '|' + e.per + '|' + e.z + '|' + (e.b ? e.b.join(',') : '') + '|' + (e.pts ? e.pts.join(',') : '');
      let f = easeCache[key]; if (f) return f;
      const base = buildEase(e);
      f = (x) => (x <= 0 || x >= 1 ? x : base(x));
      if (easeCount > 120) { for (const k in easeCache) delete easeCache[k]; easeCount = 0; }
      easeCache[key] = f; easeCount++;
      return f;
    };

    // ---------------------------------------------------------------- vocabulary
    const GROUPS = ['move', 'depth', 'rot', 'scale', 'fade', 'blur', 'reveal'];
    const DIRS = ['angle', 'left', 'right', 'up', 'down', 'tl', 'tr', 'bl', 'br', 'fwd', 'back', 'cw', 'ccw'];
    const DIR_ANGLE = { left: 0, up: 90, right: 180, down: 270, tl: 45, tr: 135, bl: 315, br: 225 };
    const ORG = ['center', 'top', 'bottom', 'left', 'right'];
    const ORG_CSS = { center: '', top: '50% 0%', bottom: '50% 100%', left: '0% 50%', right: '100% 50%' };
    const REVEALS = ['none', 'wipe', 'circle', 'blinds', 'wave'];
    const STAG_MODES = ['dist', 'index', 'dir', 'rand', 'seq', 'center', 'edge', 'ltr', 'rtl', 'ttb', 'btt', 'depth', 'radial', 'spiral'];
    const PATHS = ['line', 'curve', 'bezier', 'arc', 'circle', 'spiral', 'svg'];
    const PHYS_PROFILES = {
      soft: { k: 90, c: 13, m: 1 }, smooth: { k: 150, c: 20, m: 1 }, heavy: { k: 70, c: 24, m: 1.8 }, snappy: { k: 320, c: 30, m: 1 }, bouncy: { k: 220, c: 12, m: 1 },
      elastic: { k: 160, c: 7, m: 1 }, fluid: { k: 110, c: 16, m: 1 }, mechanical: { k: 420, c: 52, m: 1 }, cinematic: { k: 45, c: 13, m: 1 },
    };
    const PROFILE_IDS = Object.keys(PHYS_PROFILES).concat(['custom']);

    // ---------------------------------------------------------------- defaults + normalisation
    const E0 = (t) => ({ t, os: 1, amp: 1, per: 0.3, z: 0.55, b: [0.22, 0.75, 0.25, 1], pts: [] });
    const tm0 = () => { const o = {}; GROUPS.forEach((g) => { o[g] = { dl: 0, du: 100, e: E0('linear') }; }); return o; };
    const role0 = () => ({
      dist: 100, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, rt: 0, s: 1, sx: 1, sy: 1, o: 1, bl: 0, pe: 0, kx: 0, ky: 0, org: 'center',
      rv: { t: 'none', ang: 0, amp: 100, sl: 8 }, bg: 0, bgs: 1, cp: 0, zi: 'auto', e: E0('linear'), hold: 0, rep: 1, play: 'f', tm: tm0(),
    });
    const layer0 = () => ({ dist: 0, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1, sx: 1, sy: 1, o: 1, bl: 0, kx: 0, ky: 0, e: E0('linear') });
    const LAYERS = ['act', 'prev', 'next', 'bg', 'far'];
    const defaults = () => {
      const lay = {}; LAYERS.forEach((k) => { lay[k] = layer0(); });
      return {
        v: 2, label: '', I: 100, w: { tr: 100, rot: 100, sc: 100, dp: 100, os: 100, bl: 100, sec: 100 },
        dir: { p: 'angle', a: 0, st: 100, inv: false, nav: 'mirror', ab: 180, src: 'none', amt: 0 },
        time: { m: 'tween', dur: 100, dl: 0, de: 35, e: { ...E0('bezier'), b: [0.22, 0.75, 0.25, 1] } },
        phys: { prof: 'smooth', k: 150, c: 20, m: 1, rest: 100 },
        drag: { inertia: 50, fr: 3.2, max: 4, edge: 35, snap: 12, str: 100, sm: 40, imp: 100, aw: true, ov: 100 },
        enter: role0(), exit: role0(), roles: lay,
        st: { m: 'dist', ms: 0, n: 4, rev: false, e: E0('linear'), rnd: 0, seed: 1, seq: [] },
        path: { on: false, t: 'curve', mode: 'add', amp: 30, amp2: -30, turns: 1, sc: 100, rot: 0, ox: 0, oy: 0, sp: 100, pst: 0, rev: false, ori: 0, tan: 0, svg: '' },
        sec: { on: false, fl: 0, lag: 90, tilt: 0, tmax: 12, wob: 0, wf: 2.2, wz: 0.35, trail: 0, sl: 0 },
        cam: { on: false, zoom: 100, dolly: 0, orbit: 0, pitch: 0, roll: 0, sx: 0, sy: 0, ptr: 0, drift: 0, vz: 0, punch: 0, persp: 0 },
        resp: { small: { d: 92, r: 90, s: 92, p: 100, fx: 80 }, medium: { d: 96, r: 95, s: 96, p: 100, fx: 90 }, large: { d: 100, r: 100, s: 100, p: 100, fx: 100 } },
        rm: 'jump',
      };
    };
    const cleanPts = (a) => { const o = []; for (let i = 0; i + 1 < a.length && o.length < 24; i += 2) if (fin(a[i]) && fin(a[i + 1])) o.push(clamp(a[i], 0, 1), clamp(a[i + 1], -1, 2)); return o; };
    const normEase = (r, d) => {
      r = isO(r) ? r : {};
      const b = Array.isArray(r.b) && r.b.length === 4 ? r.b : d.b;
      return { t: pick(r.t, EASE_IDS, d.t), os: num(r.os, d.os, 0, 4), amp: num(r.amp, d.amp, 1, 4), per: num(r.per, d.per, 0.1, 1.5), z: num(r.z, d.z, 0.05, 3), b: [num(b[0], d.b[0], 0, 1), num(b[1], d.b[1], -1, 2), num(b[2], d.b[2], 0, 1), num(b[3], d.b[3], -1, 2)], pts: Array.isArray(r.pts) ? cleanPts(r.pts) : d.pts };
    };
    const normRole = (r, d) => {
      r = isO(r) ? r : {};
      const rv = isO(r.rv) ? r.rv : {}, tr = isO(r.tm) ? r.tm : {}, tm = {};
      GROUPS.forEach((g) => { const t = isO(tr[g]) ? tr[g] : {}, dt = d.tm[g]; tm[g] = { dl: num(t.dl, dt.dl, 0, 95), du: num(t.du, dt.du, 5, 100), e: normEase(t.e, dt.e) }; });
      return {
        dist: num(r.dist, d.dist, -400, 400), x: num(r.x, d.x, -300, 300), y: num(r.y, d.y, -300, 300), z: num(r.z, d.z, -1500, 1500),
        rx: num(r.rx, d.rx, -720, 720), ry: num(r.ry, d.ry, -720, 720), rz: num(r.rz, d.rz, -720, 720), rt: num(r.rt, d.rt, -720, 720),
        s: num(r.s, d.s, 0.05, 4), sx: num(r.sx, d.sx, 0.05, 4), sy: num(r.sy, d.sy, 0.05, 4), o: num(r.o, d.o, 0, 1), bl: num(r.bl, d.bl, 0, 40), pe: num(r.pe, d.pe, 0, 4000),
        kx: num(r.kx, d.kx, -80, 80), ky: num(r.ky, d.ky, -80, 80), org: pick(r.org, ORG, d.org),
        rv: { t: pick(rv.t, REVEALS, d.rv.t), ang: num(rv.ang, d.rv.ang, -180, 180), amp: num(rv.amp, d.rv.amp, 0, 300), sl: Math.round(num(rv.sl, d.rv.sl, 2, 24)) },
        bg: num(r.bg, d.bg, -200, 200), bgs: num(r.bgs, d.bgs, 1, 2), cp: num(r.cp, d.cp, -200, 200), zi: pick(r.zi, ['auto', 'top', 'base'], d.zi),
        e: normEase(r.e, d.e), hold: num(r.hold, d.hold, 0, 90), rep: Math.round(num(r.rep, d.rep, 1, 8)), play: pick(r.play, ['f', 'r', 'y'], d.play), tm,
      };
    };
    const normLayer = (r, d) => {
      r = isO(r) ? r : {};
      return {
        dist: num(r.dist, d.dist, -300, 300), x: num(r.x, d.x, -300, 300), y: num(r.y, d.y, -300, 300), z: num(r.z, d.z, -1500, 1500),
        rx: num(r.rx, d.rx, -360, 360), ry: num(r.ry, d.ry, -360, 360), rz: num(r.rz, d.rz, -360, 360),
        s: num(r.s, d.s, 0.05, 4), sx: num(r.sx, d.sx, 0.05, 4), sy: num(r.sy, d.sy, 0.05, 4), o: num(r.o, d.o, 0, 1), bl: num(r.bl, d.bl, 0, 40),
        kx: num(r.kx, d.kx, -80, 80), ky: num(r.ky, d.ky, -80, 80), e: normEase(r.e, d.e),
      };
    };
    /** Tolerant: any partial / hand-written / old object becomes a complete, in-range profile. Returns null for non-objects (= legacy engine). */
    const normalize = (raw) => {
      if (!isO(raw)) return null;
      const d = defaults(), g = (k) => (isO(raw[k]) ? raw[k] : {});
      const dir = g('dir'), tm = g('time'), ph = g('phys'), dr = g('drag'), st = g('st'), pa = g('path'), sc = g('sec'), cm = g('cam'), rs = g('resp'), rl = g('roles'), w = g('w');
      const prof = pick(ph.prof, PROFILE_IDS, d.phys.prof);
      const band = (k) => { const r = isO(rs[k]) ? rs[k] : {}, b = d.resp[k]; return { d: num(r.d, b.d, 30, 200), r: num(r.r, b.r, 0, 200), s: num(r.s, b.s, 30, 200), p: num(r.p, b.p, 50, 200), fx: num(r.fx, b.fx, 0, 200) }; };
      const roles = {}; LAYERS.forEach((k) => { roles[k] = normLayer(rl[k], d.roles[k]); });
      return {
        v: 2, label: typeof raw.label === 'string' ? raw.label.slice(0, 60) : '', I: num(raw.I, d.I, 0, 200),
        w: { tr: num(w.tr, 100, 0, 200), rot: num(w.rot, 100, 0, 200), sc: num(w.sc, 100, 0, 200), dp: num(w.dp, 100, 0, 200), os: num(w.os, 100, 0, 200), bl: num(w.bl, 100, 0, 200), sec: num(w.sec, 100, 0, 200) },
        dir: { p: pick(dir.p, DIRS, d.dir.p), a: num(dir.a, d.dir.a, -360, 360), st: num(dir.st, d.dir.st, 0, 300), inv: flag(dir.inv, false), nav: pick(dir.nav, ['mirror', 'same', 'split'], 'mirror'), ab: num(dir.ab, d.dir.ab, -360, 360), src: pick(dir.src, ['none', 'pointer', 'card', 'velocity', 'formation'], 'none'), amt: num(dir.amt, 0, 0, 100) },
        time: { m: pick(tm.m, ['tween', 'spring'], d.time.m), dur: num(tm.dur, d.time.dur, 20, 400), dl: num(tm.dl, d.time.dl, 0, 2000), de: num(tm.de, d.time.de, 0, 100), e: normEase(tm.e, d.time.e) },
        phys: { prof, k: num(ph.k, d.phys.k, 10, 1500), c: num(ph.c, d.phys.c, 0.5, 200), m: num(ph.m, d.phys.m, 0.2, 6), rest: num(ph.rest, d.phys.rest, 10, 1000) },
        drag: { inertia: num(dr.inertia, d.drag.inertia, 0, 150), fr: num(dr.fr, d.drag.fr, 0.5, 12), max: num(dr.max, d.drag.max, 1, 99), edge: num(dr.edge, d.drag.edge, 5, 100), snap: num(dr.snap, d.drag.snap, 2, 50), str: num(dr.str, d.drag.str, 25, 300), sm: num(dr.sm, d.drag.sm, 0, 100), imp: num(dr.imp, d.drag.imp, 0, 250), aw: flag(dr.aw, true), ov: num(dr.ov, d.drag.ov, 0, 200) },
        enter: normRole(raw.enter, d.enter), exit: normRole(raw.exit, d.exit), roles,
        st: { m: pick(st.m, STAG_MODES, d.st.m), ms: num(st.ms, d.st.ms, 0, 400), n: num(st.n, d.st.n, 1, 8), rev: flag(st.rev, false), e: normEase(st.e, d.st.e), rnd: num(st.rnd, 0, 0, 100), seed: Math.round(num(st.seed, 1, 0, 9999)), seq: Array.isArray(st.seq) ? st.seq.filter(fin).slice(0, 64).map((v) => clamp(v, 0, 16)) : [] },
        path: { on: flag(pa.on, false), t: pick(pa.t, PATHS, d.path.t), mode: pick(pa.mode, ['add', 'replace'], 'add'), amp: num(pa.amp, d.path.amp, -200, 200), amp2: num(pa.amp2, d.path.amp2, -200, 200), turns: num(pa.turns, 1, 0.25, 4), sc: num(pa.sc, 100, 0, 300), rot: num(pa.rot, 0, -180, 180), ox: num(pa.ox, 0, -200, 200), oy: num(pa.oy, 0, -200, 200), sp: num(pa.sp, 100, 25, 400), pst: num(pa.pst, 0, 0, 90), rev: flag(pa.rev, false), ori: num(pa.ori, 0, 0, 100), tan: num(pa.tan, 0, -180, 180), svg: typeof pa.svg === 'string' ? pa.svg.replace(/[^MmLlHhVvCcSsQqTtZzAa0-9eE.,\s+-]/g, '').slice(0, 2000) : '' },
        sec: { on: flag(sc.on, false), fl: num(sc.fl, 0, 0, 200), lag: num(sc.lag, d.sec.lag, 20, 400), tilt: num(sc.tilt, 0, 0, 200), tmax: num(sc.tmax, d.sec.tmax, 2, 30), wob: num(sc.wob, 0, 0, 200), wf: num(sc.wf, d.sec.wf, 0.5, 6), wz: num(sc.wz, d.sec.wz, 0.1, 1), trail: num(sc.trail, 0, 0, 200), sl: num(sc.sl, 0, 0, 100) },
        cam: { on: flag(cm.on, false), zoom: num(cm.zoom, 100, 50, 200), dolly: num(cm.dolly, 0, -600, 600), orbit: num(cm.orbit, 0, -60, 60), pitch: num(cm.pitch, 0, -45, 45), roll: num(cm.roll, 0, -30, 30), sx: num(cm.sx, 0, -30, 30), sy: num(cm.sy, 0, -30, 30), ptr: num(cm.ptr, 0, 0, 100), drift: num(cm.drift, 0, 0, 100), vz: num(cm.vz, 0, 0, 100), punch: num(cm.punch, 0, 0, 100), persp: cm.persp === 0 || !fin(cm.persp) ? 0 : num(cm.persp, 0, 300, 3000) },
        resp: { small: band('small'), medium: band('medium'), large: band('large') },
        rm: pick(raw.rm, ['jump', 'fade'], 'jump'),
      };
    };
    /** Deep merge for presets and editor patches (arrays are replaced, objects merged). */
    const merge = (a, b) => {
      if (!isO(b)) return b === undefined ? a : b;
      const out = isO(a) ? Object.assign({}, a) : {};
      for (const k in b) out[k] = isO(b[k]) && isO(out[k]) ? merge(out[k], b[k]) : b[k];
      return out;
    };

    // ---------------------------------------------------------------- legacy migration (project without `mo` -> equivalent profile)
    const legacyEase = (name, ov, bz) => {
      if (name === 'Linear') return E0('linear');
      if (name === 'Ease in out') return { ...E0('bezier'), b: [0.4, 0, 0.2, 1] };
      if (name === 'Expo out') return { ...E0('bezier'), b: [0.16, 1, 0.3, 1] };
      if (name === 'Quart in out') return { ...E0('bezier'), b: [0.76, 0, 0.24, 1] };
      if (name === 'Circ out') return { ...E0('bezier'), b: [0, 0.55, 0.45, 1] };
      if (name === 'Custom') return { ...E0('bezier'), b: bz && bz.length === 4 ? bz.slice() : [0.22, 0.75, 0.25, 1] };
      if (name === 'Back') return { ...E0('backOut'), os: clamp(ov / 60, 0, 3) };
      if (name === 'Spring') return { ...E0('under'), z: clamp(0.62 - 0.0035 * ov, 0.3, 0.8) };
      return { ...E0('bezier'), b: [0.22, 0.75, 0.25, 1] };
    };
    /** The legacy motion `m` as a transition role. `out` = leaving slide. I/D/B = legacy intensity, depth and blur. Values are baked, so mo.I stays 100. */
    const legacyRole = (m, out, I, D, B) => {
      const r = { dist: 100 };
      switch (m) {
        case 'fade': r.dist = 0; if (out) { r.zi = 'base'; } else { r.o = 0; r.zi = 'top'; } break;
        case 'zoom': r.dist = 0; r.s = 1 - 0.12 * I; r.o = 0; break;
        case 'lift': r.dist = 0; r.y = 14 * I; r.o = 0; break;
        case 'zoomthrough': r.dist = 0; r.o = 0; if (out) { r.s = 1 + 0.8 * I; r.zi = 'top'; } else { r.s = 1 - 0.45 * I; r.zi = 'base'; } break;
        case 'flip': r.dist = 0; r.rt = 180; break;
        case 'tilt': r.rz = 8 * I; r.rt = 28 * I; break;
        case 'depthpush': r.dist = 0; r.o = 0; if (out) { r.z = 350 * D; r.zi = 'top'; } else { r.z = -500 * D; r.zi = 'base'; } break;
        case 'wipe': case 'diagonal': case 'wave': case 'circle': case 'blinds':
          r.dist = 0; r.zi = out ? 'base' : 'top';
          if (!out) r.rv = { t: m === 'diagonal' ? 'wipe' : m, ang: m === 'diagonal' ? 45 : 0, amp: m === 'wave' ? 100 * I : 100, sl: 8 };
          break;
        case 'blur': r.dist = 0; r.bl = B * I; r.o = 0; r.s = 1.04; break;
        case 'parallax': r.bg = -38 * I; r.bgs = 1.18; r.cp = 12 * I; break;
        default: break; // slide + elastic
      }
      return r;
    };
    const fromLegacy = (cfg) => {
      const fx = cfg.fx || {}, I = (fx.intensity == null ? 100 : fx.intensity) / 100, D = (fx.depth == null ? 100 : fx.depth) / 100, B = fx.blur == null ? 12 : fx.blur;
      const m = cfg.motion || 'slide', mo = cfg.motionOut || m, org = pick(fx.origin, ORG, 'center');
      const paged = cfg.layout === 'standard' || cfg.layout === 'hero' || cfg.layout === 'vertical';
      const spring = !!fx.spring || (paged && m === 'elastic');
      const en = legacyRole(m, false, I, D, B), ex = legacyRole(mo, true, I, D, B); en.org = org; ex.org = org;
      return normalize({
        v: 2, label: 'Migrated from legacy settings', I: 100,
        dir: { p: 'angle', a: cfg.angle || 0, st: 100, nav: 'mirror' },
        time: { m: spring ? 'spring' : 'tween', dur: 100, dl: fx.delay || 0, de: 0, e: legacyEase(cfg.easing, fx.overshoot == null ? 60 : fx.overshoot, cfg.bezier) },
        phys: { prof: 'custom', k: fx.stiffness == null ? 170 : fx.stiffness, c: fx.damping == null ? 18 : fx.damping, m: 1, rest: 100 },
        drag: { inertia: fx.momentum === false ? 0 : (fx.inertia == null ? 50 : fx.inertia), fr: 3.2, max: 99, edge: 35, snap: 12, str: 100, sm: 40, imp: 100, aw: false, ov: 100 },
        enter: en, exit: ex, st: { m: 'dist', ms: fx.stagger || 0, n: 4 },
        resp: { small: { d: 100, r: 100, s: 100, p: 100, fx: 100 }, medium: { d: 100, r: 100, s: 100, p: 100, fx: 100 }, large: { d: 100, r: 100, s: 100, p: 100, fx: 100 } },
      });
    };

    // ---------------------------------------------------------------- motion paths
    const cubicPts = (o, x0, y0, x1, y1, x2, y2, x3, y3) => { for (let i = 1; i <= 14; i++) { const t = i / 14, u = 1 - t; o.push([u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3]); } };
    const quadPts = (o, x0, y0, x1, y1, x2, y2) => { for (let i = 1; i <= 14; i++) { const t = i / 14, u = 1 - t; o.push([u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2]); } };
    /** SVG path data -> polyline. Supports M L H V C S Q T Z (absolute + relative). Arc commands (A) are flattened to a straight line to their end point. */
    const parseSvg = (d) => {
      const tk = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [];
      const pts = []; let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, cx2 = 0, cy2 = 0, pc = '';
      const rd = () => { const v = parseFloat(tk[i++]); return v === v ? v : 0; };
      while (i < tk.length && pts.length < 4000) {
        if (/[a-zA-Z]/.test(tk[i])) cmd = tk[i++]; else if (!cmd) break;
        const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
        if (C === 'Z') { pts.push([sx, sy]); x = sx; y = sy; cmd = ''; pc = ''; continue; }
        if (C === 'M') { x = rd() + ox; y = rd() + oy; sx = x; sy = y; pts.push([x, y]); cmd = rel ? 'l' : 'L'; pc = ''; }
        else if (C === 'L') { x = rd() + ox; y = rd() + oy; pts.push([x, y]); pc = ''; }
        else if (C === 'H') { x = rd() + ox; pts.push([x, y]); pc = ''; }
        else if (C === 'V') { y = rd() + oy; pts.push([x, y]); pc = ''; }
        else if (C === 'C') { const a = rd() + ox, b = rd() + oy, c = rd() + ox, e = rd() + oy, f = rd() + ox, g = rd() + oy; cubicPts(pts, x, y, a, b, c, e, f, g); cx2 = c; cy2 = e; x = f; y = g; pc = 'C'; }
        else if (C === 'S') { const a = pc === 'C' ? 2 * x - cx2 : x, b = pc === 'C' ? 2 * y - cy2 : y, c = rd() + ox, e = rd() + oy, f = rd() + ox, g = rd() + oy; cubicPts(pts, x, y, a, b, c, e, f, g); cx2 = c; cy2 = e; x = f; y = g; pc = 'C'; }
        else if (C === 'Q') { const a = rd() + ox, b = rd() + oy, f = rd() + ox, g = rd() + oy; quadPts(pts, x, y, a, b, f, g); cx2 = a; cy2 = b; x = f; y = g; pc = 'Q'; }
        else if (C === 'T') { const a = pc === 'Q' ? 2 * x - cx2 : x, b = pc === 'Q' ? 2 * y - cy2 : y, f = rd() + ox, g = rd() + oy; quadPts(pts, x, y, a, b, f, g); cx2 = a; cy2 = b; x = f; y = g; pc = 'Q'; }
        else if (C === 'A') { rd(); rd(); rd(); rd(); rd(); x = rd() + ox; y = rd() + oy; pts.push([x, y]); pc = ''; }
        else { i++; }
      }
      return pts;
    };
    /** Builds an arc-length parameterised path, normalised so it runs from (0,0) to (1,0) (closed loops: scaled to their bounding box). */
    const buildPath = (c) => {
      const N = 72, raw = [];
      const A = c.amp / 100, A2 = c.amp2 / 100, T = c.turns;
      if (c.t === 'svg') { const p = parseSvg(c.svg || ''); if (p.length > 1) p.forEach((q) => raw.push(q)); }
      if (raw.length < 2) {
        for (let i = 0; i <= N; i++) {
          const t = i / N;
          switch (c.t) {
            case 'curve': raw.push([t, 2 * (1 - t) * t * A]); break;
            case 'bezier': raw.push([t, 3 * (1 - t) * (1 - t) * t * A * 1.33 + 3 * (1 - t) * t * t * A2 * 1.33]); break;
            case 'arc': {
              const s = Math.abs(A);
              if (s < 1e-3) { raw.push([t, 0]); break; }
              const R = (0.25 + s * s) / (2 * s), cy = s - R, phi = Math.atan2(-cy, 0.5), th = PI - phi + (2 * phi - PI) * t;
              raw.push([0.5 + R * Math.cos(th), (cy + R * Math.sin(th)) * (A < 0 ? -1 : 1)]); break;
            }
            case 'circle': raw.push([t + 0.25 * Math.sin(2 * PI * T * t), 0.25 * (1 - Math.cos(2 * PI * T * t))]); break;
            case 'spiral': raw.push([t + (1 - t) * 0.35 * Math.sin(2 * PI * T * t), (1 - t) * 0.35 * (1 - Math.cos(2 * PI * T * t))]); break;
            default: raw.push([t, 0]);
          }
        }
      }
      const p0 = raw[0], p1 = raw[raw.length - 1], cxv = p1[0] - p0[0], cyv = p1[1] - p0[1], L = Math.hypot(cxv, cyv);
      let ang = 0, sc = 1;
      if (L > 1e-6) { ang = Math.atan2(cyv, cxv); sc = 1 / L; } else { let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9; raw.forEach((q) => { mnx = Math.min(mnx, q[0]); mxx = Math.max(mxx, q[0]); mny = Math.min(mny, q[1]); mxy = Math.max(mxy, q[1]); }); sc = 1 / Math.max(1e-6, mxx - mnx, mxy - mny); }
      const ca = Math.cos(-ang), sa = Math.sin(-ang), n = raw.length, xs = new Float64Array(n), ys = new Float64Array(n), cl = new Float64Array(n);
      for (let i = 0; i < n; i++) { const dx = raw[i][0] - p0[0], dy = raw[i][1] - p0[1]; xs[i] = (dx * ca - dy * sa) * sc; ys[i] = (dx * sa + dy * ca) * sc; if (i) cl[i] = cl[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]); }
      const total = cl[n - 1] || 1;
      const at = (p, o) => {
        const s = clamp(p, 0, 1) * total; let lo = 0, hi = n - 1;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cl[mid] <= s) lo = mid; else hi = mid; }
        const seg = cl[hi] - cl[lo], f = seg > 1e-12 ? (s - cl[lo]) / seg : 0;
        o.x = xs[lo] + (xs[hi] - xs[lo]) * f; o.y = ys[lo] + (ys[hi] - ys[lo]) * f;
      };
      return { at, n, total, endX: xs[n - 1], endY: ys[n - 1] };
    };
    const PA = { x: 0, y: 0 }, PB = { x: 0, y: 0 }, PC = { x: 0, y: 0 };
    /** Off-ness w (1 = away, 0 = at rest) -> displacement in chord units: du (toward the away side), dv (perpendicular) and an orientation angle. Writes into `o`. */
    const pathEval = (P, w, o) => {
      const we = clamp(clamp(w, 0, 1) * P.sp, 0, 1), q = 1 - we * (1 - P.pst), flip = P.rev ? -1 : 1;
      P.shape.at(q, PA); P.shape.at(1, PB); P.shape.at(P.pst, PC);
      let dx = PA.x - PB.x, dy = PA.y - PB.y;
      if (P.mode === 'add') { dx -= (PC.x - PB.x) * we; dy -= (PC.y - PB.y) * we; }
      let u = -dx, v = dy * flip;
      const b = Math.sin(PI * clamp(w, 0, 1));
      u += P.ox * b; v += P.oy * b;
      const cr = Math.cos(P.rot), sr = Math.sin(P.rot), uu = u * cr - v * sr, vv = u * sr + v * cr;
      o.u = uu * P.sc; o.v = vv * P.sc;
      let rz = P.tan * we;
      if (P.ori > 0) { P.shape.at(clamp(q + 0.02, 0, 1), PB); o.rz = rz + P.ori * Math.atan2((PB.y - PA.y) * flip, PB.x - PA.x) / RAD; } else o.rz = rz;
    };
    const PO = { u: 0, v: 0, rz: 0 };

    // ---------------------------------------------------------------- reveal masks (clip-path / mask) — same maths the legacy wipe, iris, blinds and liquid transitions used
    const hpClip = (W, H, ux, uy, tau, amp, freq, ph) => {
      const vx = -uy, vy = ux, cx = W / 2, cy = H / 2, Q = Math.hypot(W, H), N = amp ? 28 : 1, pts = [];
      for (let i = 0; i <= N; i++) { const q = -Q + (2 * Q * i) / N; pts.push([tau + (amp ? amp * Math.sin(q * freq + ph) : 0), q]); }
      pts.push([Q * 2, Q], [Q * 2, -Q]);
      return 'polygon(' + pts.map((p) => r2(cx + p[0] * ux + p[1] * vx) + 'px ' + r2(cy + p[0] * uy + p[1] * vy) + 'px').join(',') + ')';
    };
    const revealApply = (rv, w, sg, vx, vy, S, W, H) => {
      if (rv.t === 'circle') { S.clip = 'circle(' + r2((1 - w) * Math.hypot(W, H) * 0.5) + 'px at 50% 50%)'; return; }
      if (Math.abs(vx) + Math.abs(vy) < 1e-6) { vx = 1; vy = 0; }
      if (rv.t === 'blinds') {
        const P = 100 / rv.sl, v = (1 - w) * P, dir = Math.abs(vx) >= Math.abs(vy) ? 'to right' : 'to bottom';
        S.mask = 'repeating-linear-gradient(' + dir + ',#000 0%,#000 ' + r2(v) + '%,transparent ' + r2(v) + '%,transparent ' + P + '%)'; return;
      }
      let ux = vx * sg, uy = vy * sg;
      if (rv.ang) { const c = Math.cos(rv.ang * RAD), s = Math.sin(rv.ang * RAD), nx = ux * c - uy * s, ny = ux * s + uy * c; ux = nx; uy = ny; }
      const hwd = (Math.abs(ux) * W + Math.abs(uy) * H) / 2, tau = hwd * (2 * w - 1);
      S.clip = rv.t === 'wave' ? hpClip(W, H, ux, uy, tau, 0.07 * Math.min(W, H) * rv.amp, (2 * PI) / (Math.min(W, H) * 0.55), w * 7) : hpClip(W, H, ux, uy, tau, 0, 0, 0);
    };

    // ---------------------------------------------------------------- per-group timing window  ->  shaped progress (0 = start state, 1 = end state)
    const grp = (R, i, gp) => {
      const T = R.tm[i]; let u = (gp - T.dl) / T.du;
      if (u < 0) u = 0;
      if (R.hold > 0) u = u / (1 - R.hold);
      if (u > 1 && !(T.pass && R.hold === 0)) u = 1;
      if (R.rep > 1 && u > 0 && u < 1) { const v = u * R.rep; u = v - Math.floor(v); }
      return T.f(u);
    };
    /** Composes one transition role onto S. g = this card's progress through the transition (0..1), sg = mirror sign, (vx,vy,vz,vr) = resolved direction. */
    const applyRole = (R, g, sg, vx, vy, vz, vr, S, W, H, zUnit, P) => {
      const gp = R.f(g), en = R.en;
      let h = grp(R, 0, gp), w = en ? 1 - h : h;
      let mx = vx * R.dist * W * w * sg, my = vy * R.dist * H * w * sg, prz = 0;
      if (P) {
        const L0 = Math.hypot(vx * W, vy * H), len = L0 || Math.min(W, H), tx = L0 ? (vx * W) / L0 : 1, ty = L0 ? (vy * H) / L0 : 0;
        pathEval(P, w, PO);
        const nx = -ty, ny = tx;
        if (P.mode === 'replace') { mx = (PO.u * tx + PO.v * nx) * len * R.dist * sg; my = (PO.u * ty + PO.v * ny) * len * R.dist * sg; }
        else { mx += (PO.u * tx + PO.v * nx) * len * sg; my += (PO.u * ty + PO.v * ny) * len * sg; }
        prz = PO.rz * sg;
      }
      S.x += mx + R.ex * W * w; S.y += my + R.ey * H * w;
      h = grp(R, 1, gp); w = en ? 1 - h : h;
      S.z += R.z * w + vz * R.dist * zUnit * w * sg;
      if (R.pe > 0 && w > 0.02) S.pf = R.pe / w;
      h = grp(R, 2, gp); w = en ? 1 - h : h;
      S.rz += (R.rz + vr * R.dist * 54) * w * sg + prz; S.ry += (R.ry - vx * R.rt) * w * sg; S.rx += (R.rx + vy * R.rt) * w * sg;
      S.kx += R.kx * w * sg; S.ky += R.ky * w * sg;
      h = grp(R, 3, gp); w = en ? 1 - h : h;
      if (R.s !== 1) S.s *= Math.max(0.02, 1 + (R.s - 1) * w);
      if (R.sx !== 1) S.sx *= Math.max(0.02, 1 + (R.sx - 1) * w);
      if (R.sy !== 1) S.sy *= Math.max(0.02, 1 + (R.sy - 1) * w);
      if (R.o !== 1) { h = grp(R, 4, gp); w = en ? 1 - h : h; S.o *= clamp(1 + (R.o - 1) * w, 0, 1); }
      if (R.bl > 0) { h = grp(R, 5, gp); w = en ? 1 - h : h; S.b += R.bl * Math.max(0, w); }
      if (R.rv.t !== 'none') { h = grp(R, 6, gp); w = clamp(en ? 1 - h : h, 0, 1); revealApply(R.rv, w, sg, vx, vy, S, W, H); }
      if (R.bg || R.cp || R.bgs !== 1) { S.bgx = R.bg * mx; S.bgy = R.bg * my; S.bgs = R.bgs; S.cpx = R.cp * mx; S.cpy = R.cp * my; }
      if (R.zi === 'top') S.zi = 30; else if (R.zi === 'base') S.zi = 20;
    };
    /** Adds one card-role layer (active / previous / next / background / far) on top of whatever geometry the layout already produced. */
    const applyLayer = (L, w, sg, vx, vy, vz, vr, S, W, H, pitch, zUnit) => {
      if (w <= 0.0005) return;
      w = L.f(w);
      S.x += (vx * L.dist * pitch * sg + L.ex * W) * w; S.y += (vy * L.dist * pitch * sg + L.ey * H) * w;
      S.z += (L.z + vz * L.dist * zUnit * sg) * w;
      S.rx += L.rx * w * sg; S.ry += L.ry * w * sg; S.rz += (L.rz + vr * L.dist * 54) * w * sg;
      S.kx += L.kx * w * sg; S.ky += L.ky * w * sg;
      if (L.s !== 1) S.s *= Math.max(0.02, 1 + (L.s - 1) * w);
      if (L.sx !== 1) S.sx *= Math.max(0.02, 1 + (L.sx - 1) * w);
      if (L.sy !== 1) S.sy *= Math.max(0.02, 1 + (L.sy - 1) * w);
      if (L.o !== 1) S.o *= clamp(1 + (L.o - 1) * w, 0, 1);
      S.b += L.bl * w;
    };

    // ---------------------------------------------------------------- direction
    const dirVec = (d, ang) => {
      const p = d.p;
      if (p === 'fwd') return [0, 0, 1, 0]; if (p === 'back') return [0, 0, -1, 0]; if (p === 'cw') return [0, 0, 0, 1]; if (p === 'ccw') return [0, 0, 0, -1];
      const a = (p === 'angle' ? ang : DIR_ANGLE[p]) * RAD;
      return [Math.cos(a), Math.sin(a), 0, 0];
    };

    // ---------------------------------------------------------------- stagger
    const hash = (seed, k) => { let h = (seed * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return ((h >>> 0) % 100000) / 100000; };
    const stagRank = (c, k, dT, bx, by, bz, moveDir) => {
      switch (c.m) {
        case 'index': return k;
        case 'dir': return dT * moveDir >= 0 ? Math.abs(dT) : Math.abs(dT) + 1;
        case 'rand': return hash(c.seed, k) * c.n;
        case 'seq': return c.seq.length ? c.seq[k % c.seq.length] : Math.abs(dT);
        case 'center': return Math.abs(dT);
        case 'edge': return c.n - Math.min(c.n, Math.abs(dT));
        case 'ltr': return bx; case 'rtl': return -bx; case 'ttb': return by; case 'btt': return -by;
        case 'depth': return -bz;
        case 'radial': return Math.hypot(bx, by);
        case 'spiral': { const a = Math.atan2(by, bx); return Math.hypot(bx, by) * 0.6 + ((((a % (2 * PI)) + 2 * PI) % (2 * PI)) / (2 * PI)) * 1.5; }
        default: return Math.abs(dT);
      }
    };
    /** Ranks -> delays in ms: rebase to the lowest rank, optional jitter, reverse, shaping curve, span. With the default settings this equals the legacy `stagger * min(4, distance)`. */
    const stagDelays = (c, ranks, n, out) => {
      let lo = Infinity; for (let i = 0; i < n; i++) if (ranks[i] < lo) lo = ranks[i];
      const f = makeEase(c.e), span = Math.max(1e-6, c.n);
      for (let i = 0; i < n; i++) {
        let r = ranks[i] - lo;
        if (c.rnd > 0) r += (hash(c.seed + 7, i) - 0.5) * (c.rnd / 100) * span;
        r = clamp(r, 0, span);
        let u = r / span; if (c.rev) u = 1 - u;
        out[i] = c.ms * span * f(u);
      }
    };

    // ---------------------------------------------------------------- velocity (weighted least-squares slope over the last ~170ms; recent samples weigh more)
    const velFit = (S, n, now, tau) => {
      let sw = 0, st = 0, sp = 0, stt = 0, stp = 0, c = 0;
      for (let i = 0; i < n; i++) {
        const age = now - S[i].t; if (age > 170) continue;
        const w = Math.exp(-age / tau), t = -age / 1000, p = S[i].p;
        sw += w; st += w * t; sp += w * p; stt += w * t * t; stp += w * t * p; c++;
      }
      if (c < 2) return 0;
      const den = sw * stt - st * st; if (Math.abs(den) < 1e-12) return 0;
      return (sw * stp - st * sp) / den;
    };

    // ---------------------------------------------------------------- secondary motion (follow-through, velocity tilt, wobble, trail)
    const secNew = () => ({ sv: 0, fol: NaN, lag: 0, th: 0, om: 0, pv: 0 });
    const secStep = (s, c, dt, pos, vInst) => {
      if (s.fol !== s.fol) s.fol = pos;
      s.sv += (vInst - s.sv) * (1 - Math.exp(-dt / 0.06));
      s.fol += (pos - s.fol) * (1 - Math.exp(-dt / (c.lag / 1000))); s.lag = s.fol - pos;
      const acc = dt > 0 ? (s.sv - s.pv) / dt : 0; s.pv = s.sv;
      const w0 = 2 * PI * c.wf; let rem = dt;
      while (rem > 1e-6) { const h = Math.min(rem, 1 / 240); s.om += (-acc * 50 - 2 * c.wz * w0 * s.om - w0 * w0 * s.th) * h; s.th += s.om * h; rem -= h; }
      s.th = clamp(s.th, -25, 25);
    };
    const secAlive = (s) => Math.abs(s.sv) > 0.01 || Math.abs(s.lag) > 5e-4 || Math.abs(s.th) > 0.02 || Math.abs(s.om) > 0.05;

    // ---------------------------------------------------------------- camera (applied to the stage, independent of the formation's own camera)
    const camString = (C, W, H, px, py, t, svN, bump) => {
      const dr = C.drift / 100, pf = C.ptr / 100;
      const dx = dr * (Math.sin(t * 0.00031) * 0.012 + Math.sin(t * 0.00077 + 1.3) * 0.006) * W, dy = dr * (Math.cos(t * 0.00027 + 0.7) * 0.012 + Math.sin(t * 0.00061) * 0.005) * H;
      const tx = (C.sx / 100) * W + dx + px * pf * 0.025 * W, ty = (C.sy / 100) * H + dy + py * pf * 0.025 * H;
      const tz = C.dolly + dr * Math.sin(t * 0.00019) * 24 + bump * (C.punch / 100) * 80;
      const ry = C.orbit + px * pf * 5 + dr * Math.sin(t * 0.00023) * 1.2, rx = C.pitch - py * pf * 3.5, rz = C.roll + dr * Math.sin(t * 0.00029) * 0.6;
      const sc = (C.zoom / 100) * (1 + (C.vz / 100) * 0.12 * clamp(Math.abs(svN) / 4, 0, 1) + (C.punch / 100) * 0.05 * bump);
      return 'translate3d(' + r2(tx) + 'px,' + r2(ty) + 'px,' + r2(tz) + 'px) rotateX(' + r2(rx) + 'deg) rotateY(' + r2(ry) + 'deg) rotateZ(' + r2(rz) + 'deg) scale(' + r2(sc * 1000) / 1000 + ')';
    };

    // ---------------------------------------------------------------- compile: profile + environment -> everything the render loop needs
    const bandOf = (W) => (W < 560 ? 'small' : W < 900 ? 'medium' : W >= 1600 ? 'large' : 'desktop');
    const NEUTRAL = { d: 100, r: 100, s: 100, p: 100, fx: 100 };
    const compile = (mo, env) => {
      const W = env.W || 0, H = env.H || 0, band = env.band || bandOf(W), reduce = !!env.reduce, paged = !!env.paged, nCards = Math.max(1, env.n || 1);
      const fade = reduce && mo.rm === 'fade' && paged;
      const rs = mo.resp[band] || NEUTRAL, I = mo.I / 100, wt = mo.w;
      // Intensity is NOT a blind multiplier: translation scales linearly, rotation sub-linearly, depth is clamped to the perspective,
      // overshoot is softened and capped, blur is capped (and reduced for crowded layouts), opacity changes with the square root.
      const K = {
        tr: (I * wt.tr / 100 * rs.d) / 100, rot: (Math.pow(I, 0.8) * wt.rot / 100 * rs.r) / 100, sc: (I * wt.sc / 100 * rs.s) / 100, dp: I * wt.dp / 100,
        os: clamp(0.4 + 0.6 * I, 0, 1.6) * wt.os / 100, bl: (I * wt.bl / 100 * rs.fx) / 100 * (paged ? 1 : clamp(24 / nCards, 0.25, 1)),
        sec: (Math.pow(I, 0.7) * wt.sec / 100 * rs.fx) / 100, op: Math.pow(I, 0.5), pe: rs.p / 100,
      };
      const camP = mo.cam.on && mo.cam.persp ? mo.cam.persp * K.pe : 0, zMax = Math.max(200, (camP || 1400) - 160);
      const ceo = (e) => ({ t: e.t, os: clamp(e.os * K.os, 0, 3), amp: 1 + (e.amp - 1) * Math.min(1.6, K.os), per: e.per, z: e.z, b: e.b, pts: e.pts });
      const cr = (R, enter) => {
        const tm = [];
        for (let i = 0; i < 7; i++) {
          const T = R.tm[GROUPS[i]]; let dl = T.dl / 100; const du = T.du / 100;
          if (R.play === 'r' || (R.play === 'y' && !enter)) dl = Math.max(0, 1 - dl - du);
          tm.push({ dl, du, f: makeEase(ceo(T.e)), pass: dl + du >= 0.999 });
        }
        return {
          en: enter, dist: (R.dist / 100) * K.tr, ex: (R.x / 100) * K.tr, ey: (R.y / 100) * K.tr, z: clamp(R.z * K.dp, -zMax, zMax),
          rx: R.rx * K.rot, ry: R.ry * K.rot, rz: R.rz * K.rot, rt: R.rt * K.rot, kx: R.kx * K.rot, ky: R.ky * K.rot,
          s: clamp(1 + (R.s - 1) * K.sc, 0.02, 6), sx: clamp(1 + (R.sx - 1) * K.sc, 0.02, 6), sy: clamp(1 + (R.sy - 1) * K.sc, 0.02, 6),
          o: clamp(1 - (1 - R.o) * K.op, 0, 1), bl: clamp(R.bl * K.bl, 0, 30), pe: R.pe * K.pe, org: ORG_CSS[R.org],
          rv: { t: R.rv.t, ang: R.rv.ang, amp: (R.rv.amp / 100) * K.tr, sl: R.rv.sl }, bg: (R.bg / 100) * K.tr, bgs: R.bgs, cp: (R.cp / 100) * K.tr, zi: R.zi,
          f: makeEase(ceo(R.e)), tm, hold: R.hold / 100, rep: R.rep,
        };
      };
      const cl = (L) => {
        const o = {
          dist: (L.dist / 100) * K.tr, ex: (L.x / 100) * K.tr, ey: (L.y / 100) * K.tr, z: clamp(L.z * K.dp, -zMax, zMax), rx: L.rx * K.rot, ry: L.ry * K.rot, rz: L.rz * K.rot, kx: L.kx * K.rot, ky: L.ky * K.rot,
          s: clamp(1 + (L.s - 1) * K.sc, 0.02, 6), sx: clamp(1 + (L.sx - 1) * K.sc, 0.02, 6), sy: clamp(1 + (L.sy - 1) * K.sc, 0.02, 6), o: clamp(1 - (1 - L.o) * K.op, 0, 1), bl: clamp(L.bl * K.bl, 0, 30), f: makeEase(ceo(L.e)),
        };
        o.on = !!(o.dist || o.ex || o.ey || o.z || o.rx || o.ry || o.rz || o.kx || o.ky || o.s !== 1 || o.sx !== 1 || o.sy !== 1 || o.o !== 1 || o.bl);
        return o;
      };
      const en = fade ? cr(normRole({ dist: 0, o: 0, zi: 'top' }, role0()), true) : cr(mo.enter, true);
      const ex = fade ? cr(normRole({ dist: 0, zi: 'base' }, role0()), false) : cr(mo.exit, false);
      const lay = {}; LAYERS.forEach((k) => { lay[k] = cl(mo.roles[k]); });
      const sg = (mo.dir.inv ? -1 : 1) * mo.dir.st / 100, sc4 = (v) => [v[0] * sg, v[1] * sg, v[2] * sg, v[3] * sg];
      const ph = mo.phys, sec = mo.sec, cam = mo.cam;
      // Physics guard rails: damping ratio never below 0.1, and the slowest decay rate is at least 1.8 /s so a spring always settles in a few seconds
      // (a very heavy, lightly damped or hugely overdamped spring would otherwise take minutes). Time is rescaled (m -> m/l^2, c -> c/l), which keeps the damping ratio.
      let pm = ph.m, pc = Math.max(ph.c, 0.2 * Math.sqrt(ph.k * ph.m));
      const disc = pc * pc - 4 * pm * ph.k, alpha = disc >= 0 ? (2 * ph.k) / (pc + Math.sqrt(disc)) : pc / (2 * pm);
      if (alpha < 1.8) { const lam = 1.8 / alpha; pm /= lam * lam; pc /= lam; }
      const path = mo.path.on && !fade ? { shape: buildPath(mo.path), mode: mo.path.mode, sc: mo.path.sc / 100, rot: mo.path.rot * RAD, ox: mo.path.ox / 100, oy: mo.path.oy / 100, sp: mo.path.sp / 100, pst: mo.path.pst / 100, rev: mo.path.rev, ori: mo.path.ori / 100, tan: mo.path.tan } : null;
      const off = reduce;
      return {
        src: mo, band, reduce, W, H, n: env.n, paged, I, K, fade, en, ex, lay, path,
        dir: { v0: sc4(dirVec(mo.dir, mo.dir.a)), v1: sc4(dirVec(mo.dir, mo.dir.ab)), nav: mo.dir.nav, src: mo.dir.src, amt: mo.dir.amt / 100 },
        spring: !fade && mo.time.m === 'spring', dur: fade ? 0 : mo.time.dur / 100, fixedDur: fade ? 220 : 0, dl: fade ? 0 : mo.time.dl, de: mo.time.de / 100, ease: makeEase(fade ? E0('linear') : ceo(mo.time.e)),
        phys: { k: ph.k, c: pc, m: pm, rest: ph.rest / 100 },
        drag: { inertia: mo.drag.inertia / 50, fr: mo.drag.fr, max: Math.round(mo.drag.max), edge: mo.drag.edge / 100, snap: mo.drag.snap / 100, str: mo.drag.str / 100, sm: mo.drag.sm / 100, imp: mo.drag.imp / 100, aw: mo.drag.aw, ov: mo.drag.ov / 100 },
        st: { m: mo.st.m, ms: mo.st.ms, n: mo.st.n, rev: mo.st.rev, e: mo.st.e, rnd: mo.st.rnd, seed: mo.st.seed, seq: mo.st.seq, on: mo.st.ms > 0 },
        sec: { on: !!sec.on && !off && (sec.fl > 0 || sec.tilt > 0 || sec.wob > 0 || sec.trail > 0 || sec.sl > 0), fl: (sec.fl / 100) * K.sec, lag: sec.lag, tilt: ((sec.tilt / 100) * 1.5) * K.sec, tmax: sec.tmax, wob: (sec.wob / 100) * K.sec, wf: sec.wf, wz: sec.wz, trail: (sec.trail / 100) * K.sec, sl: (sec.sl / 100) * K.sec },
        cam: { on: !!cam.on && !off, zoom: cam.zoom, dolly: cam.dolly * K.dp, orbit: cam.orbit * K.rot, pitch: cam.pitch * K.rot, roll: cam.roll * K.rot, sx: cam.sx, sy: cam.sy, ptr: cam.ptr, drift: cam.drift, vz: cam.vz, punch: cam.punch, persp: camP },
        needPtr: mo.dir.src === 'pointer' || mo.dir.src === 'velocity' || (!!cam.on && cam.ptr > 0 && !off),
      };
    };

    return {
      defaults, normalize, merge, fromLegacy, compile, bandOf, makeEase, bez, springStep, curveEase, buildPath, parseSvg, pathEval, applyRole, applyLayer, dirVec,
      stagRank, stagDelays, hash, velFit, secNew, secStep, secAlive, camString, hpClip, legacyEase,
      EASE_IDS, GROUPS, DIRS, STAG_MODES, PATHS, PHYS_PROFILES, PROFILE_IDS, LAYERS, REVEALS, ORG,
    };
  }

  const doc = root.ownerDocument, win = doc.defaultView || window;
  const PI = Math.PI, RAD = PI / 180;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mod = (v, m) => ((v % m) + m) % m;
  const r2 = (v) => Math.round(v * 100) / 100;
  const pad = (v) => (v < 10 ? '0' : '') + v;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const nowMs = () => (win.performance || performance).now();

  // ---------- easing ----------
  const bez = (x1, y1, x2, y2) => {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const sx = (t) => ((ax * t + bx) * t + cx) * t, sy = (t) => ((ay * t + by) * t + cy) * t, dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
    return (x) => {
      if (x <= 0) return 0; if (x >= 1) return 1;
      let t = x;
      for (let i = 0; i < 8; i++) { const e = sx(t) - x; if (Math.abs(e) < 1e-5) return sy(t); const d = dx(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
      let lo = 0, hi = 1; t = x;
      for (let i = 0; i < 24; i++) { const e = sx(t); if (Math.abs(e - x) < 1e-5) break; if (x > e) lo = t; else hi = t; t = (lo + hi) / 2; }
      return sy(t);
    };
  };
  const makeEase = (c) => {
    const e = c.easing, ov = (c.fx.overshoot == null ? 60 : c.fx.overshoot) / 60;
    if (e === 'Linear') return (t) => t;
    if (e === 'Ease in out') return bez(0.4, 0, 0.2, 1);
    if (e === 'Spring' || e === 'Back') return bez(0.34, 1 + 0.56 * ov, 0.64, 1);
    if (e === 'Expo out') return bez(0.16, 1, 0.3, 1);
    if (e === 'Quart in out') return bez(0.76, 0, 0.24, 1);
    if (e === 'Circ out') return bez(0, 0.55, 0.45, 1);
    if (e === 'Custom') { const b = c.bezier || [0.22, 0.75, 0.25, 1]; return bez(b[0], b[1], b[2], b[3]); }
    return bez(0.22, 0.75, 0.25, 1);
  };

  // ---------- GPU transitions (optional: active only when the project carries `tx` and the transition kit is present) ----------
  const TXK = hooks.tx || (typeof mfTx !== 'undefined' ? mfTx : null);
  let TXC = null, TXS = null;
  const txOn = () => !!(TXC && TXC.on() && isPaged());
  const txSetup = () => {
    if (!TXK) return;
    if (cfg.tx && cfg.tx.on) {
      if (!TXC) TXC = TXK.controller({ doc, win, count: () => n, slide: (k) => slides[k], card: (k) => (cards[k] ? cards[k].el : null), axis: () => eff.angle || 0, center: () => Math.round(pos), size: () => [W, H], wake: () => { dirty = true; wake(); } });
      TXC.configure(cfg.tx);
    } else if (TXC) { TXC.end(); TXC.configure(null); }
  };
  const txPaged = (k, d, S) => {
    const a = Math.abs(d); S.w = W; S.h = H; S.ox = originCss();
    if (TXS && TXS.live) { if (k === TXS.host) S.zi = 20; else if (k === TXS.other) S.zi = 30; else S.o = 0; return; }
    if (a >= 1) { S.o = 0; return; }
    const inn = d * moveDir >= 0; S.zi = inn ? 30 : 20; S.o = inn ? 1 - a : 1;
  };
  // ---------- state ----------
  let cfg = initial, eff = initial, slides = cfg.slides, n = slides.length, ease = makeEase(cfg);
  let W = 0, H = 0, destroyed = false, reduce = false, inView = true;
  let pos = clamp(cfg.active || 0, 0, Math.max(0, n - 1)), target = pos, vel = 0, moveDir = 1;
  let anim = null, springOn = false, springStart = 0, gliding = false;
  let playing = !!cfg.autoplay, autoT = 0, hovered = false, restUntil = 0, lastWheel = 0;
  let dragging = false, ptr = null, suppressClick = false;
  let scrubbing = false, wheelTimer = 0, wheelSamples = [], wheelStart = 0;
  let mx = 0, tiltX = 0, tiltY = 0, tiltTX = 0, tiltTY = 0;
  let cards = [], reps = 1, lastCur = -1, geo = { pitch: 300, u: 10 }, hist = [], settleUntil = 0, lastChange = 0;
  let applied = [], navRefs = { dots: [], frac: null, prev: null, next: null, play: null }, sig = '';
  let raf = 0, last = 0, running = false;
  // Motion Engine state (idle unless the project carries a `mo` profile)
  let M = null, moRaw = null, moNorm = null, secSt = KIT.secNew(), relStr = 1, springSF = 1, stagSig = '', stagRk = new Float64Array(0), stagMs = new Float64Array(0);
  let ptrNx = 0, ptrNy = 0, ptrSx = 0, ptrSy = 0, pvx = 0, pvy = 0, lastPX = 0, lastPY = 0, lastPT = 0;

  // ---------- DOM skeleton ----------
  root.classList.add('mf-root');
  root.textContent = '';
  root.tabIndex = 0;
  root.setAttribute('role', 'region');
  root.setAttribute('aria-roledescription', 'carousel');
  const viewport = el('div', 'mf-viewport'), stage = el('div', 'mf-stage');
  viewport.appendChild(stage); root.appendChild(viewport);
  const navEl = el('div', 'mf-nav'); navEl.setAttribute('role', 'group'); navEl.setAttribute('aria-label', 'Carousel controls'); root.appendChild(navEl);
  const progEl = el('div', 'mf-progress'); progEl.appendChild(el('i')); root.appendChild(progEl);
  const live = el('div', 'mf-live'); live.setAttribute('aria-live', 'polite'); live.setAttribute('aria-atomic', 'true'); root.appendChild(live);

  // ---------- helpers on config ----------
  const layoutOf = () => eff.layout;
  const isPaged = () => { const l = eff.layout; return l === 'standard' || l === 'hero' || l === 'vertical'; };
  const isCyc = () => eff.layout === 'spatial' || (cfg.loop && cfg.seamlessLoop && eff.layout !== 'accordion' && eff.layout !== 'marquee');
  const loopOK = () => eff.layout !== 'accordion' && eff.layout !== 'marquee' && (eff.layout === 'spatial' || cfg.loop);
  const angRad = () => (eff.angle || 0) * RAD;
  const wrapD = (d) => (isCyc() && n > 1 ? (eff.layout === 'deck' ? mod(d + 1.2, n) - 1.2 : eff.layout === 'spatial' && (eff.spatial.formation === 'vortex' || eff.spatial.formation === 'cascade') ? mod(d + 1.5, n) - 1.5 : mod(d + n / 2, n) - n / 2) : d);
  const cur = () => (n ? mod(Math.round(pos), n) : 0);
  const tIdx = () => (n ? mod(Math.round(target), n) : 0);
  const useSpring = () => !txOn() && (M ? M.spring : !!eff.fx.spring || (isPaged() && eff.motion === 'elastic'));
  // Input switches. Configs from before touch had its own switch fall back to the old single "drag" flag.
  const mouseOn = () => eff.nav.drag !== false;
  const touchOn = () => (eff.nav.touch == null ? eff.nav.drag !== false : eff.nav.touch !== false);
  const inputOn = () => mouseOn() || touchOn();

  const resolve = () => {
    let e = cfg; const r = cfg.responsive;
    if (r && r.on && W > 0 && W < (r.breakpoint || 560)) {
      const m = r.mobile || {};
      e = Object.assign({}, cfg, {
        layout: m.layout || cfg.layout, visible: m.visible || cfg.visible, gap: m.gap >= 0 ? m.gap : cfg.gap,
        fx: Object.assign({}, cfg.fx, { intensity: cfg.fx.intensity * (m.intensity == null ? 100 : m.intensity) / 100 }),
        nav: Object.assign({}, cfg.nav, { arrows: m.arrows === false ? false : cfg.nav.arrows }),
      });
    }
    eff = e;
  };

  // ---------- static look (classes + css variables) ----------
  const isLight = (hex) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return false;
    const v = parseInt(m[1], 16), rr = (v >> 16) & 255, gg = (v >> 8) & 255, bb = v & 255;
    return (0.299 * rr + 0.587 * gg + 0.114 * bb) / 255 > 0.62;
  };
  const applyStatic = () => {
    const L = eff.look, ly = eff.layers;
    applied.forEach((c) => root.classList.remove(c));
    applied = ['mf-f-' + (L.font || 'sans'), 'mf-cs-' + (L.cardStyle || 'classic')];
    if (L.sheen) applied.push('has-sheen'); if (L.border) applied.push('has-border');
    if (L.reflect > 0) applied.push('has-reflect');
    if (L.grain > 0) applied.push('has-grain');
    if (isLight(L.stage) || !isLight(L.text || '#f6f5ef')) applied.push('mf-light');
    if (eff.layout === 'spatial' && eff.spatial.backface) applied.push('bf-on');
    if (mouseOn()) applied.push('mf-drag');
    ['image', 'overlay', 'eyebrow', 'title', 'body', 'cta', 'index'].forEach((k) => { if (ly[k] === false) applied.push('no-' + k); });
    applied.push('mf-l-' + eff.layout);
    if ((H && H < 280) || (W && W < 340)) applied.push('mf-compact');
    applied.forEach((c) => root.classList.add(c));
    root.setAttribute('aria-label', cfg.name || 'Carousel');
    const s = L.shadow / 100, st = root.style;
    st.setProperty('--mf-r', L.radius + 'px');
    st.setProperty('--mf-shadow', s > 0 ? '0 ' + r2(18 * s) + 'px ' + r2(50 * s) + 'px rgba(0,0,0,' + r2(0.55 * s) + ')' : '0 0 0 0 transparent');
    st.setProperty('--mf-shadow-a', s > 0 ? '0 ' + r2(26 * s) + 'px ' + r2(70 * s) + 'px rgba(0,0,0,' + r2(0.7 * s) + ')' : '0 0 0 0 transparent');
    st.setProperty('--mf-ts', String(L.titleScale / 100));
    st.setProperty('--mf-stage', L.stage);
    st.setProperty('--mf-text', L.text || '#f6f5ef');
    st.setProperty('--mf-ov', String(L.overlay / 100));
    const tintMatch = /^#([0-9a-f]{6})$/i.exec(L.overlayTint || '#080d0f');
    const tint = parseInt(tintMatch ? tintMatch[1] : '080d0f', 16);
    const tintRgb = ((tint >> 16) & 255) + ',' + ((tint >> 8) & 255) + ',' + (tint & 255);
    st.setProperty('--mf-overlay', 'rgba(' + tintRgb + ',' + String(L.overlay / 100) + ')');
    st.setProperty('--mf-overlay-faint', 'rgba(' + tintRgb + ',.04)');
    st.setProperty('--mf-grain', String((L.grain || 0) / 100));
    st.setProperty('--mf-br', String(L.brightness / 100));
    st.setProperty('--mf-vig', String(r2((L.vignette / 100) * 0.75)));
    st.setProperty('--mf-frame', String(L.frame == null ? 3 : L.frame));
    st.setProperty('--mf-glow', String(r2((L.glow == null ? 55 : L.glow) / 100)));
    st.setProperty('--mf-refl', String(r2(((L.reflect || 0) / 100) * 0.62)));
    const ax = isPaged() ? Math.abs(Math.sin(angRad())) : 0;
    // Let the browser keep its own scrolling when touch swiping is switched off.
    st.touchAction = touchOn() ? (ax > 0.7 ? 'pan-x' : 'pan-y') : 'auto';
    ease = makeEase(cfg);
  };

  // ---------- cards ----------
  const slideBg = (s) => (s.image ? 'url(' + JSON.stringify(s.image) + ')' : 'radial-gradient(ellipse at 80% 12%,' + s.accent + '55,transparent 43%)');
  const mkCard = (k, rep) => {
    const s = slides[k], L = cfg.look;
    const e = el('article', 'mf-card');
    const card = { el: e, bg: null, copy: null, a: null, k, rep, st: {}, bst: {}, cst: {}, vis: undefined, img: false, act: false, hovered: false, focused: false, pressed: false, stateMix: [0, 0, 0] };
    e.setAttribute('role', 'group'); e.setAttribute('aria-roledescription', 'slide'); e.setAttribute('aria-label', (k + 1) + ' of ' + n);
    const bg = el('div', 'mf-bg'), shade = el('div', 'mf-shade'), copy = el('div', 'mf-copy');
    bg.style.backgroundColor = s.color; bg.style.backgroundPosition = s.focal || '50% 50%';
    if (!s.image) bg.style.backgroundImage = L.cardBackground || slideBg(s);
    const eb = el('div', 'mf-eyebrow'); eb.appendChild(el('i')); eb.appendChild(doc.createTextNode(s.eyebrow));
    const h = el('h2', '', s.title), p = el('p', '', s.body), a = el('a', 'mf-cta');
    a.textContent = s.cta + ' ↗'; a.href = s.href || '#';
    if (hooks.preview) a.addEventListener('click', (ev) => ev.preventDefault());
    copy.append(eb, h, p, a);
    const idx = el('span', 'mf-index', pad(k + 1)); idx.appendChild(el('i', '', ' / ' + pad(n)));
    e.append(bg, shade, copy, idx);
    e.dataset.a = s.align || L.align; e.dataset.v = s.valign || L.valign;
    if (s.image) e.dataset.img = '1';
    e.addEventListener('click', () => onCardClick(k));
    e.addEventListener('pointerenter', (ev) => { if (ev.pointerType === 'mouse') { card.hovered = true; wake(); } });
    e.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') { card.hovered = false; wake(); } });
    e.addEventListener('focusin', () => { card.focused = true; wake(); });
    e.addEventListener('focusout', () => { card.focused = false; wake(); });
    e.addEventListener('pointerdown', () => { card.pressed = true; wake(); });
    e.addEventListener('pointerup', () => { card.pressed = false; wake(); });
    e.addEventListener('pointercancel', () => { card.pressed = false; wake(); });
    stage.appendChild(e);
    card.bg = bg; card.copy = copy; card.a = a;
    return card;
  };
  const sameSlides = (a, b) => {
    if (a === b) return true; if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) { const x = a[i], y = b[i]; for (const k in x) if (x[k] !== y[k]) return false; for (const k in y) if (x[k] !== y[k]) return false; }
    return true;
  };
  const buildCards = () => {
    if (TXC) TXC.end(); stage.textContent = ''; cards = [];
    const total = eff.layout === 'marquee' ? reps : 1;
    for (let r = 0; r < total; r++) for (let k = 0; k < n; k++) cards.push(mkCard(k, r));
    lastCur = -1;
  };

  // ---------- navigation ui ----------
  const buildNav = () => {
    navEl.textContent = ''; navRefs = { dots: [], frac: null, prev: null, next: null, play: null };
    const nv = eff.nav;
    progEl.style.display = nv.progress && n > 1 ? '' : 'none';
    if (n < 2) return;
    const vertical = isPaged() && Math.abs(Math.sin(angRad())) > 0.7;
    navEl.dataset.pos = nv.position || 'bottom';
    navEl.dataset.arrowStyle = nv.arrowStyle || 'round';
    navEl.dataset.paginationStyle = nv.paginationStyle || 'bar';
    const bar = el('div', 'mf-bar'), left = el('div', 'mf-left'), right = el('div', 'mf-arrows');
    if (nv.thumbs) {
      const t = el('div', 'mf-thumbs');
      slides.forEach((s, i) => {
        const b = el('button', 'mf-thumb'); b.type = 'button'; b.setAttribute('aria-label', 'Go to slide ' + (i + 1));
        b.style.backgroundColor = s.color; b.style.backgroundImage = slideBg(s); b.style.backgroundSize = 'cover'; b.style.backgroundPosition = s.focal || '50% 50%';
        b.addEventListener('click', (ev) => { ev.stopPropagation(); goTo(i); }); t.appendChild(b); navRefs.dots.push(b);
      });
      left.appendChild(t);
    } else if (nv.pagination === 'dots') {
      const d = el('div', 'mf-dots');
      slides.forEach((s, i) => {
        const b = el('button', 'mf-dot'); b.type = 'button'; b.setAttribute('aria-label', 'Go to slide ' + (i + 1));
        b.addEventListener('click', (ev) => { ev.stopPropagation(); goTo(i); }); d.appendChild(b); navRefs.dots.push(b);
      });
      left.appendChild(d);
    } else if (nv.pagination === 'fraction') { navRefs.frac = el('span', 'mf-frac'); left.appendChild(navRefs.frac); }
    if (cfg.autoplay && eff.layout !== 'marquee') {
      const pb = el('button', 'mf-btn mf-play'); pb.type = 'button';
      pb.addEventListener('click', (ev) => { ev.stopPropagation(); setPlaying(!playing, true); });
      right.appendChild(pb); navRefs.play = pb;
    }
    if (nv.arrows && eff.layout !== 'marquee') {
      const pv = el('button', 'mf-btn mf-arrow'), nx = el('button', 'mf-btn mf-arrow');
      pv.type = nx.type = 'button'; pv.setAttribute('aria-label', 'Previous slide'); nx.setAttribute('aria-label', 'Next slide');
      pv.textContent = vertical ? '↑' : '←'; nx.textContent = vertical ? '↓' : '→';
      pv.addEventListener('click', (ev) => { ev.stopPropagation(); step(-1, 'user'); }); nx.addEventListener('click', (ev) => { ev.stopPropagation(); step(1, 'user'); });
      navRefs.prev = pv; navRefs.next = nx;
      if (nv.position === 'sides') { const sd = el('div', 'mf-arrows mf-sides'); sd.append(pv, nx); navEl.appendChild(sd); }
      else right.append(pv, nx);
    }
    bar.append(left, right); navEl.appendChild(bar);
    updateNav();
  };
  const updateNav = () => {
    const c = cur(), s = slides[c];
    if (s) root.style.setProperty('--mf-accent', s.accent || '#69daba');
    navRefs.dots.forEach((b, i) => b.setAttribute('aria-current', i === c ? 'true' : 'false'));
    if (navRefs.frac) navRefs.frac.textContent = pad(c + 1) + ' / ' + pad(n);
    const t = tIdx();
    if (navRefs.prev) { const dis = !loopOK() && t <= 0; navRefs.prev.disabled = dis; navRefs.next.disabled = !loopOK() && t >= n - 1; }
    if (navRefs.play) { navRefs.play.textContent = playing ? 'Pause' : 'Play'; navRefs.play.setAttribute('aria-label', playing ? 'Pause autoplay' : 'Start autoplay'); }
    live.setAttribute('aria-live', playing ? 'off' : 'polite');
    if (c !== lastCur) { if (lastCur !== -1) live.textContent = 'Slide ' + (c + 1) + ' of ' + n; lastCur = c; }
  };

  // ---------- geometry preparation ----------
  const prep = () => {
    if (!W || !H) return;
    const l = eff.layout, L = eff.look, gp = eff.gap, cwP = L.cardW / 100, f = clamp(W / 800, 0.55, 1.6);
    let u = W / 100, pitch = W;
    const ux = Math.cos(angRad()), uy = Math.sin(angRad());
    if (isPaged()) pitch = Math.max(80, Math.abs(ux) * W + Math.abs(uy) * H);
    else if (l === 'multi') { const v = clamp(Math.round(eff.visible), 2, 5), cw = (W - gp * (v - 1)) / v; u = cw / 100; pitch = cw + gp; }
    else if (l === 'centered') { const cw = W * cwP; u = cw / 100; pitch = cw + gp; }
    else if (l === 'coverflow') { const cw = W * cwP; u = cw / 100; pitch = cw * 0.3 * (1 + Math.max(0, gp - 20) / 16); }
    else if (l === 'stack') { const cw = W * cwP; u = cw / 100; pitch = W * 0.3; }
    else if (l === 'spotlight') { const cw = W * cwP; u = cw / 100; pitch = cw * 0.58; }
    else if (l === 'fan') { const cw = W * cwP * 0.8; u = cw / 100; pitch = cw * 0.4; }
    else if (l === 'wheel') { const cw = W * cwP * 0.5; u = cw / 100; pitch = W * 0.8 * Math.sin(18 * RAD * eff.fx.intensity / 100 + 0.001); }
    else if (l === 'deck') { const cw = W * cwP; u = cw / 100; pitch = W * 0.45; }
    else if (l === 'accordion') { const tot = W - gp * (n - 1), wa = n > 1 ? tot * clamp(cwP, 0.3, 0.9) : tot; u = wa / 100; pitch = Math.max(60, n > 1 ? (tot - wa) / (n - 1) + gp : W); }
    else if (l === 'marquee') { const cw = clamp(W * 0.34, 220, 420); u = cw / 100; pitch = cw + gp; }
    else if (l === 'spatial') { const cw = W * eff.spatial.cardW / 100; u = cw / 100 * 1.25; pitch = Math.max(60, cw * 0.9); }
    geo = { pitch, u, f };
    root.style.setProperty('--u', r2(u) + 'px');
    root.style.setProperty('--ft', r2(clamp(u * 5, 12, 26)) + 'px');
    root.style.setProperty('--fb', r2(clamp(u * 2.6, 8, 11)) + 'px');
    if (l === 'marquee') {
      const p = clamp(W * 0.34, 220, 420) + gp, need = Math.max(2, Math.ceil((W + 2 * p) / (Math.max(1, n) * p)) + 1);
      if (need !== reps) { reps = need; return true; }
    }
    return false;
  };

  const sync = (force) => {
    const prevReps = reps, wasLayout = root.dataset.layout;
    resolve(); applyStatic(); txSetup();
    const repsChanged = prep();
    const needBuild = force || repsChanged || !cards.length || wasLayout === 'marquee' !== (eff.layout === 'marquee') || cards.length !== (eff.layout === 'marquee' ? reps * n : n);
    root.dataset.layout = eff.layout;
    if (needBuild) buildCards();
    buildNav();
    compileMo();
    dirty = true; wake();
  };
  let dirty = true;
  /** (Re)compiles the Motion Engine profile for the current size, breakpoint band, layout and reduced-motion state. Cheap no-op when nothing changed. */
  const compileMo = () => {
    if (!cfg.mo) { M = null; moRaw = null; return; }
    if (cfg.mo !== moRaw) { moRaw = cfg.mo; moNorm = KIT.normalize(cfg.mo); M = null; }
    if (!moNorm) { M = null; return; }
    const band = KIT.bandOf(W), pg = isPaged();
    if (M && M.band === band && M.reduce === reduce && M.W === W && M.H === H && M.n === n && M.paged === pg) return;
    M = KIT.compile(moNorm, { W, H, band, reduce, n, paged: pg });
    M.anyLayer = M.lay.act.on || M.lay.prev.on || M.lay.next.on || M.lay.bg.on || M.lay.far.on;
    // strong flips and depth moves need a longer lens (legacy behaviour for Flip / Depth push)
    M.deep = Math.max(Math.abs(M.en.rt), Math.abs(M.ex.rt)) >= 90 || Math.abs(M.en.z) >= 100 || Math.abs(M.ex.z) >= 100;
    stagSig = '';
  };

  // ---------- navigation logic ----------
  const notify = (idx, source) => { if (hooks.onChange) hooks.onChange(idx, source || 'user'); };
  const nextTarget = (dir) => {
    const t = Math.round(target) + dir;
    if (isCyc()) return t;
    if (loopOK()) return mod(t, n);
    return clamp(t, 0, n - 1);
  };
  const moveTo = (t, source, v0, silent) => {
    const from = pos, dist = Math.abs(t - from);
    target = t; gliding = false;
    if (dist < 1e-4) { pos = t; anim = null; springOn = false; dirty = true; wake(); if (!silent) notify(tIdx(), source); updateNav(); return; }
    moveDir = t > from ? 1 : -1;
    const delay = (M ? M.dl : eff.fx.delay) || 0, t0 = nowMs() + delay;
    if (reduce && !(M && M.fade)) { pos = t; anim = null; springOn = false; vel = 0; }
    else if (useSpring()) {
      springOn = true; anim = null; vel = v0 || 0; springStart = t0;
      springSF = M ? (1 + M.de * 0.5 * Math.log2(Math.max(1, dist))) * Math.sqrt(relStr) : 1;
    }
    else { springOn = false; anim = txOn() ? { from, to: t, t0, dur: Math.max(60, TXC.duration() * (0.6 + 0.4 * Math.min(1, dist))), ease: TXC.ease } : M ? mkAnim(from, t, t0, dist, v0) : { from, to: t, t0, dur: Math.max(60, cfg.duration * (0.6 + 0.4 * Math.min(1, dist))), ease }; }
    relStr = 1;
    autoT = 0; dirty = true; wake(); updateNav();
    if (!silent) notify(tIdx(), source);
  };
  /** Motion Engine tween: duration scales gently with distance, and a drag release starts with the finger's velocity (no stop-start). */
  const mkAnim = (from, to, t0, dist, v0) => {
    const f = dist < 1 ? 0.6 + 0.4 * dist : 1 + M.de * Math.log2(dist);
    let dur = M.fixedDur || Math.max(60, cfg.duration * M.dur * f);
    if (relStr !== 1) dur = Math.max(60, dur / Math.sqrt(relStr));
    const a = { from, to, t0, dur, ease: M.ease, c: 0 };
    if (v0 && Math.abs(v0) > 0.05) {
      const d = to - from, e0 = M.ease(0.01) / 0.01, lim = (Math.abs(d) + 1.5) * 2;
      a.c = clamp((v0 * dur) / 1000, -lim, lim) - d * e0; // makes the initial slope equal the release velocity
    }
    return a;
  };
  const step = (dir, source) => {
    if (n < 2) return;
    if (eff.layout === 'marquee') { select(mod(cur() + dir, n)); return; }
    const t = nextTarget(dir);
    if (!isCyc() && !loopOK() && (t === Math.round(target))) return;
    moveTo(t, source);
  };
  const select = (i) => { pos = target = i; dirty = true; wake(); updateNav(); notify(i, 'user'); };
  const goTo = (i, silent) => {
    i = clamp(Math.round(i), 0, Math.max(0, n - 1));
    if (eff.layout === 'marquee') { pos = target = i; dirty = true; wake(); updateNav(); if (!silent) notify(i, 'user'); return; }
    if (i === tIdx() && Math.abs(pos - target) < 1e-3) return;
    let t = i;
    if (isCyc()) t = Math.round(target) + (mod(i - Math.round(target) + n / 2, n) - n / 2);
    moveTo(t, 'user', 0, !!silent);
  };
  const onCardClick = (k) => {
    if (suppressClick) return;
    if (eff.layout === 'marquee') { select(k); return; }
    if (eff.layout === 'spatial' && !eff.spatial.clickFocus) return;
    if (k !== cur()) goTo(k);
  };
  const setPlaying = (v, fromUi) => {
    if (reduce) v = false;
    if (v === playing) return;
    playing = v; autoT = 0; updateNav(); wake();
    if (fromUi !== false && hooks.onPlay) hooks.onPlay(v);
  };

  // ---------- geometry per card ----------
  const hp = (ux, uy, tau, amp, freq, ph) => {
    const vx = -uy, vy = ux, cx = W / 2, cy = H / 2, Q = Math.hypot(W, H), N = amp ? 28 : 1, pts = [];
    for (let i = 0; i <= N; i++) { const q = -Q + (2 * Q * i) / N; pts.push([tau + (amp ? amp * Math.sin(q * freq + ph) : 0), q]); }
    pts.push([Q * 2, Q], [Q * 2, -Q]);
    return 'polygon(' + pts.map((p) => r2(cx + p[0] * ux + p[1] * vx) + 'px ' + r2(cy + p[0] * uy + p[1] * vy) + 'px').join(',') + ')';
  };
  const blank = () => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1, o: 1, b: 0, br: 1, zi: 20, clip: '', mask: '', bgx: 0, bgy: 0, bgs: 1, cpx: 0, cpy: 0, co: 1, ox: '', w: 0, h: 0, tf: '', sx: 1, sy: 1, kx: 0, ky: 0, pf: 0, vr: null, vy0: 0, interacting: false });
  const resetS = (S) => {
    S.x = 0; S.y = 0; S.z = 0; S.rx = 0; S.ry = 0; S.rz = 0; S.s = 1; S.o = 1; S.b = 0; S.br = 1; S.zi = 20; S.clip = ''; S.mask = ''; S.bgx = 0; S.bgy = 0; S.bgs = 1;
    S.cpx = 0; S.cpy = 0; S.co = 1; S.ox = ''; S.w = 0; S.h = 0; S.tf = ''; S.sx = 1; S.sy = 1; S.kx = 0; S.ky = 0; S.pf = 0; S.vr = null; S.vy0 = 0; S.interacting = false; return S;
  };
  const SS = blank(); // one reusable style record: no allocation per card per frame
  const originCss = () => { const o = eff.fx.origin; return o === 'top' ? '50% 0%' : o === 'bottom' ? '50% 100%' : o === 'left' ? '0% 50%' : o === 'right' ? '100% 50%' : ''; };

  const pagedStyle = (d, S) => {
    const a = Math.abs(d), s = d < 0 ? -1 : 1, I = eff.fx.intensity / 100, D = eff.fx.depth / 100;
    S.w = W; S.h = H; S.ox = originCss();
    if (a >= 1) { S.o = 0; return; }
    const ang = angRad(), ux = Math.cos(ang), uy = Math.sin(ang);
    const role = d * moveDir >= 0 ? 'in' : 'out';
    const m = role === 'out' && eff.motionOut ? eff.motionOut : eff.motion;
    S.zi = Math.round(20 - a * 10);
    const hw = (Math.abs(ux) * W + Math.abs(uy) * H) / 2;
    switch (m) {
      case 'fade': S.o = role === 'in' ? 1 - a : 1; S.zi = role === 'in' ? 30 : 20; break;
      case 'zoom': S.s = 1 - a * 0.12 * I; S.o = 1 - a; break;
      case 'lift': S.y = a * H * 0.14 * I; S.o = 1 - a; break;
      case 'zoomthrough':
        if (role === 'in') { S.s = 1 - a * 0.45 * I; S.zi = 20; } else { S.s = 1 + a * 0.8 * I; S.zi = 30; }
        S.o = 1 - a; break;
      case 'flip': S.ry = -ux * d * 180; S.rx = uy * d * 180; break;
      case 'tilt': S.x = ux * d * W; S.y = uy * d * H; S.rz = d * 8 * I; S.ry = -ux * d * 28 * I; S.rx = uy * d * 28 * I; break;
      case 'depthpush':
        if (role === 'in') { S.z = -a * 500 * D; S.zi = 20; } else { S.z = a * 350 * D; S.zi = 30; }
        S.o = 1 - a; break;
      case 'wipe': case 'diagonal': case 'wave': {
        if (role === 'in') {
          let vx = ux * s, vy = uy * s;
          if (m === 'diagonal') { const c = Math.cos(45 * RAD), sn = Math.sin(45 * RAD); const nx = vx * c - vy * sn, ny = vx * sn + vy * c; vx = nx; vy = ny; }
          const hwd = (Math.abs(vx) * W + Math.abs(vy) * H) / 2, tau = hwd * (2 * a - 1);
          S.clip = m === 'wave' ? hp(vx, vy, tau, 0.07 * Math.min(W, H) * I, (2 * PI) / (Math.min(W, H) * 0.55), a * 7) : hp(vx, vy, tau, 0, 0, 0);
          S.zi = 30;
        } else S.zi = 20;
        break;
      }
      case 'circle':
        if (role === 'in') { S.clip = 'circle(' + r2((1 - a) * Math.hypot(W, H) * 0.5) + 'px at 50% 50%)'; S.zi = 30; } else S.zi = 20;
        break;
      case 'blinds':
        if (role === 'in') {
          const P = 12.5, v = (1 - a) * P, dir = Math.abs(ux) >= Math.abs(uy) ? 'to right' : 'to bottom';
          S.mask = 'repeating-linear-gradient(' + dir + ',#000 0%,#000 ' + r2(v) + '%,transparent ' + r2(v) + '%,transparent ' + P + '%)'; S.zi = 30;
        } else S.zi = 20;
        break;
      case 'blur': S.b = a * eff.fx.blur * I; S.o = 1 - a; S.s = 1 + a * 0.04; break;
      case 'parallax':
        S.x = ux * d * W; S.y = uy * d * H; S.bgx = -ux * d * W * 0.38 * I; S.bgy = -uy * d * H * 0.38 * I; S.bgs = 1.18; S.cpx = ux * d * W * 0.12 * I; S.cpy = uy * d * H * 0.12 * I; break;
      default: S.x = ux * d * W; S.y = uy * d * H; // slide + elastic
    }
  };

  let accW = [], accX = [], accE = [], SP = null;
  let pathCacheRef = null, pathCacheWidth = 0, pathCacheHeight = 0, pathCacheSmooth = false, pathCacheClosed = false, pathCache = null;
  const LINEAR = { tunnel: 1, wave: 1, cascade: 1, isometric: 1, arc: 1, vortex: 1 };
  const INWARD = { ring: 1, cylinder: 1, helix: 1, spiral: 1, orbit: 1, multi: 1 };
  const customPathData = (sp) => {
    const source = sp.customPath && sp.customPath.length ? sp.customPath : [{ x: -44, y: 0, z: 0 }, { x: 44, y: 0, z: 0 }];
    if (pathCache && pathCacheRef === source && pathCacheWidth === W && pathCacheHeight === H && pathCacheSmooth === sp.pathSmooth && pathCacheClosed === sp.pathClosed) return pathCache;
    const points = source.length > 1 ? source : [source[0], source[0]];
    const closed = !!sp.pathClosed && points.length > 2;
    const segments = closed ? points.length : points.length - 1;
    const coordinate = (point, axis) => axis === 'x' ? (point.x * W) / 100 : axis === 'y' ? (point.y * H) / 100 : point.z;
    const evaluate = (input) => {
      const t = closed ? mod(input, 1) : clamp(input, 0, 1);
      const scaled = t * segments, segment = Math.min(segments - 1, Math.floor(scaled)), local = scaled - segment;
      const at = (i) => points[closed ? mod(i, points.length) : clamp(i, 0, points.length - 1)];
      const p0 = at(segment - 1), p1 = at(segment), p2 = at(segment + 1), p3 = at(segment + 2);
      const sample = {};
      for (const axis of ['x', 'y', 'z']) {
        const a = coordinate(p0, axis), b = coordinate(p1, axis), c = coordinate(p2, axis), d = coordinate(p3, axis);
        if (!sp.pathSmooth) sample[axis] = b + (c - b) * local;
        else {
          const t2 = local * local, t3 = t2 * local;
          sample[axis] = 0.5 * ((2 * b) + (-a + c) * local + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        }
      }
      return sample;
    };
    const samples = [], count = Math.max(32, segments * 24);
    let length = 0, previous = evaluate(0);
    samples.push({ ...previous, distance: 0 });
    for (let i = 1; i <= count; i++) {
      const current = evaluate(i / count);
      length += Math.hypot(current.x - previous.x, current.y - previous.y, current.z - previous.z);
      samples.push({ ...current, distance: length });
      previous = current;
    }
    pathCache = { samples, length, closed };
    pathCacheRef = source; pathCacheWidth = W; pathCacheHeight = H; pathCacheSmooth = !!sp.pathSmooth; pathCacheClosed = !!sp.pathClosed;
    return pathCache;
  };
  const sampleCustomPath = (path, distance) => {
    const d = path.closed && path.length > 0 ? mod(distance, path.length) : clamp(distance, 0, path.length);
    let low = 0, high = path.samples.length - 1;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (path.samples[mid].distance < d) low = mid + 1;
      else high = mid;
    }
    const b = path.samples[low], a = path.samples[Math.max(0, low - 1)], span = b.distance - a.distance;
    const t = span > 0 ? (d - a.distance) / span : 0;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
  };
  const spatialPrep = () => {
    const sp = eff.spatial, cw = (W * sp.cardW) / 100, ch = (H * sp.cardH) / 100, f = sp.formation;
    let R = (W * sp.radius) / 100, stepDeg = sp.spacing > 0 ? sp.spacing : 360 / Math.max(1, n);
    if (f === 'cylinder') { stepDeg = 360 / Math.max(1, n); R = Math.max(cw * 0.5, (cw + eff.gap) / (2 * Math.tan(PI / Math.max(n, 3)))); }
    const o = { cw, ch, R, stepDeg, vr: (H * sp.vRadius) / 100, f, sp, R0: 0, psi: 0, chi: 0, path: f === 'custom' ? customPathData(sp) : null };
    // Facing "in" puts the camera inside the ring: the active card sits on the far wall and the band curves toward you.
    o.R0 = LINEAR[f] ? 0 : (sp.facing === 'in' && INWARD[f] ? -R : R);
    if (f === 'sphere') {
      const G = 2.399963229728653, N = Math.max(1, n), j = Math.floor(pos), fr = pos - j;
      const wrapPi = (a) => mod(a + PI, 2 * PI) - PI;
      const azOf = (i) => mod(i, N) * G, latOf = (i) => Math.asin(clamp(1 - (2 * (mod(i, N) + 0.5)) / N, -1, 1));
      const A = azOf(j), B = azOf(j + 1), la = latOf(j), lb = latOf(j + 1);
      o.psi = A + wrapPi(B - A) * fr; o.chi = la + (lb - la) * fr;
    }
    return o;
  };
  const spatialStyle = (k, d, S) => {
    const { cw, ch, R, stepDeg, vr, f, sp } = SP, I = eff.fx.intensity / 100;
    const half = Math.max(n / 2, 0.5), a = Math.abs(d) / half, th = d * stepDeg * RAD;
    const dstep = sp.depthStep == null ? 12 : sp.depthStep;
    let px = 0, py = 0, pz = 0, yaw = 0, pitch = 0, roll = 0, fr = 1 - Math.min(1, a), circ = false, vortexRoll = null;
    switch (f) {
      case 'linear':
        px = d * cw * (1 + sp.horizontalGap / 100); break;
      case 'grid': {
        const rows = sp.gridRows || 2, cols = sp.gridCols || 5;
        const r = mod(k, rows), c = Math.floor(k / rows) % cols;
        px = (c - (cols - 1) / 2) * cw * (1 + sp.horizontalGap / 100);
        py = (r - (rows - 1) / 2) * ch * (1 + sp.verticalGap / 100);
        pz = -r * cw * sp.depthGap / 100;
        break;
      }
      case 'stack':
        px = d * cw * sp.horizontalGap / 100; py = d * ch * sp.verticalGap / 100;
        pz = -d * cw * sp.depthGap / 100; break;
      case 'depth':
        px = d * cw * sp.horizontalGap / 100; pz = -d * cw * sp.depthGap / 100;
        break;
      case 'ring': case 'cylinder': circ = true; px = R * Math.sin(th); pz = R * Math.cos(th); break;
      case 'orbit': circ = true; px = R * Math.sin(th); pz = R * Math.cos(th); py = vr * (Math.cos(th) - 1); break;
      case 'helix': circ = true; px = R * Math.sin(th); pz = R * Math.cos(th); py = d * H * sp.rise / 100; break;
      case 'spiral': { circ = true; const rr = R * (1 - 0.5 * Math.min(1, a)); px = rr * Math.sin(th); pz = rr * Math.cos(th); py = d * H * sp.rise / 100 * 0.6; break; }
      case 'multi': { circ = true; const ring = mod(k, 2), rr = ring ? R * 0.62 : R; px = rr * Math.sin(th); pz = rr * Math.cos(th); py = ring ? -ch * 0.7 : 0; break; }
      case 'tunnel': pz = -d * R * 0.45; px = d * cw * 0.3; py = -Math.abs(d) * ch * 0.07; roll = d * sp.twist; fr = d < 0 ? 1 - Math.min(1, -d * 0.6) : 1 - Math.min(1, a); break;
      case 'wave': px = d * cw * 0.72; py = Math.sin(d * 1.1) * H * sp.amplitude / 100; pz = -Math.abs(d) * R * 0.18; yaw = -clamp(d, -3, 3) * 9; roll = Math.cos(d * 1.1) * sp.amplitude * 0.25; break;
      case 'cascade': {
        // A staircase receding up and to the right; passed cards swing toward the viewer and fade.
        // The active card sits low-left; what is coming climbs away up and to the right.
        px = (d - 1.1) * cw * sp.spacing / 100; py = -(d - 1.1) * H * sp.rise / 100; pz = -d * cw * dstep / 100;
        fr = d >= 0 ? 1 - Math.min(1, d / Math.max(3, n * 0.45)) : 1 - Math.min(1, -d * 0.6);
        break;
      }
      case 'isometric': {
        // Parallel plates stepping along a diagonal; each plate's own turn comes from Card yaw / pitch.
        px = d * cw * sp.spacing / 100; py = -d * H * sp.rise / 100; pz = -Math.abs(d) * 6;
        fr = 1 - Math.min(1, a);
        break;
      }
      case 'arc': {
        // A vertical wheel: cards ride an ellipse in the screen plane, the far side sinks away in depth.
        px = R * Math.sin(th); py = vr * Math.cos(th); pz = -(1 - Math.cos(th)) * R * 0.35;
        roll = sp.facing === 'front' ? 0 : -th / RAD; fr = (1 + Math.cos(th)) / 2;
        break;
      }
      case 'vortex': {
        // Tiles lining the inside of a tube, spiralling away down its axis.
        const Rv = Math.min(W, H) * sp.radius / 100, ph = (90 + d * stepDeg) * RAD;
        px = Rv * Math.cos(ph); py = Rv * Math.sin(ph); pz = -d * cw * dstep / 100; vortexRoll = ph / RAD;
        fr = d >= 0 ? 1 - Math.min(1, d / Math.max(4, n * 0.55)) : 1 - Math.min(1, -d * 0.7);
        break;
      }
      case 'custom': {
        const path = SP.path, index = mod(k - pos, n);
        const pathIndex = sp.pathReverse ? n - 1 - index : index;
        const pathT = path.closed ? pathIndex / Math.max(1, n) : pathIndex / Math.max(1, n - 1);
        const distance = pathT * path.length, point = sampleCustomPath(path, distance);
        px = point.x; py = point.y; pz = point.z;
        if (sp.orientation === 'path' || sp.orientation === 'tangent') {
          const delta = Math.max(0.01, path.length / 1000), before = sampleCustomPath(path, distance - delta), after = sampleCustomPath(path, distance + delta);
          const direction = sp.pathReverse ? -1 : 1;
          const dx = (after.x - before.x) * direction, dy = (after.y - before.y) * direction, dz = (after.z - before.z) * direction;
          yaw = Math.atan2(dx, dz) / RAD;
          pitch = -Math.atan2(dy, Math.hypot(dx, dz)) / RAD;
        }
        break;
      }
      case 'sphere': {
        const G = 2.399963229728653, N = Math.max(1, n), y = clamp(1 - (2 * (k + 0.5)) / N, -1, 1), rho = Math.sqrt(1 - y * y), phi = k * G;
        const x0 = rho * Math.cos(phi), z0 = rho * Math.sin(phi), al = SP.psi - PI / 2;
        const x1 = x0 * Math.cos(al) + z0 * Math.sin(al), z1 = -x0 * Math.sin(al) + z0 * Math.cos(al);
        const cb = Math.cos(SP.chi), sb = Math.sin(SP.chi), y2 = y * cb - z1 * sb, z2 = y * sb + z1 * cb;
        px = R * x1; py = -R * y2; pz = R * z2; yaw = Math.atan2(x1, z2) / RAD; pitch = Math.asin(clamp(y2, -1, 1)) / RAD; fr = (z2 + 1) / 2; break;
      }
    }
    let inward = false;
    if (circ) {
      inward = sp.facing === 'in';
      if (inward) { pz = -pz; yaw = -th / RAD; } else yaw = sp.facing === 'front' ? 0 : th / RAD;
      fr = (1 + Math.cos(th)) / 2;
    }
    const e = Math.max(0, 1 - Math.abs(d));
    const pointerDepth = (sp.mouseDepth || 0) * (tiltX * Math.sin(th) - tiltY * Math.cos(th));
    S.w = cw; S.h = ch; S.x = (W - cw) / 2 + px; S.y = (H - ch) / 2 + py + (H * sp.elevation) / 100; S.z = pz + sp.activeLift * e + pointerDepth;
    S.ry = yaw + (sp.cardYaw || 0); S.rx = pitch + (sp.cardPitch || 0); S.rz = roll;
    if (sp.orientation === 'camera') { S.rx = 0; S.ry = 0; S.rz = 0; }
    else if (sp.orientation === 'center') { S.ry = Math.atan2(px, Math.max(1, R + pz)) / RAD; S.rx = 0; }
    else if (sp.orientation === 'manual') { S.ry = sp.cardYaw || 0; S.rx = sp.cardPitch || 0; }
    else if (sp.orientation === 'tangent' && f !== 'custom') { S.ry = Math.atan2(px, Math.max(1, R + pz)) / RAD; }
    S.s = 1 + (sp.activeScale / 100 - 1) * e;
    S.o = 1 - (sp.depthFade / 100) * (1 - fr);
    const role = e > 0.999 ? sp.active : a <= 1.5 ? sp.neighbor : sp.distant;
    if (role.scale !== 100) S.s *= role.scale / 100;
    if (role.z !== 0) S.z += role.z * (e > 0.999 ? 1 : a <= 1.5 ? 0.6 : 0.25);
    if (role.opacity !== 100) S.o *= role.opacity / 100;
    if (role.blur !== 0) S.b = Math.max(sp.depthBlur * (1 - fr) * I, role.blur);
    if (role === sp.active) {
      S.x += role.x; S.y += role.y; S.rx += role.rx; S.ry += role.ry; S.rz += role.rz;
    }
    const override = cfg.slides[k] && cfg.slides[k].spatialOverride;
    if (override) {
      if (override.w != null) S.w = W * clamp(override.w, 6, 70) / 100;
      if (override.h != null) S.h = H * clamp(override.h, 10, 90) / 100;
      S.x += override.x || 0; S.y += override.y || 0; S.z += override.z || 0;
      S.rx += override.rx || 0; S.ry += override.ry || 0; S.rz += override.rz || 0;
      S.sx = override.sx == null ? 1 : override.sx;
      S.sy = override.sy == null ? 1 : override.sy;
      S.s *= override.scale == null ? 1 : override.scale;
      if (override.opacity != null) S.o *= clamp(override.opacity, 0, 100) / 100;
    }
    if (f === 'helix' || f === 'spiral' || f === 'isometric') S.o *= clamp((1 - a) / 0.2, 0, 1);
    // Cascade and Vortex are one-sided: the queue stretches ahead of the active card and only fades at its far end.
    if (f === 'cascade' || f === 'vortex') S.o *= clamp((n - 1.5 - d) / 1.5, 0, 1);
    if (f === 'cascade' && d < 0) S.o *= clamp(1 + d * 1.15, 0, 1);
    if (f === 'vortex' && d < 0) S.o *= clamp(1 + d * 0.9, 0, 1);
    if (inward) S.o *= clamp((105 - Math.abs(th / RAD)) / 25, 0, 1);
    if (f === 'wave') S.o *= clamp(4.5 - Math.abs(d), 0, 1);
    if (f === 'tunnel' && d < 0) S.o *= clamp(1 + d * 1.1, 0, 1);
    S.br = 1 - (sp.lighting / 100) * (1 - fr); S.b = Math.max(S.b, sp.depthBlur * (1 - fr) * I); S.zi = Math.round(fr * 100);
    const interactionCard = cards[k], interactionStyles = [sp.hover, sp.focus, sp.press];
    if (interactionCard) for (let i = 0; i < interactionStyles.length; i++) {
      const style = interactionStyles[i], weight = interactionCard.stateMix[i];
      if (!style.enabled || weight <= 0.001) continue;
      S.x += style.x * weight; S.y += style.y * weight; S.z += style.z * weight;
      S.rx += style.rx * weight; S.ry += style.ry * weight; S.rz += style.rz * weight;
      S.s *= 1 + (style.scale / 100 - 1) * weight;
      S.o *= 1 + (style.opacity / 100 - 1) * weight;
      S.b += style.blur * weight;
      S.br *= 1 + (style.brightness / 100 - 1) * weight;
      S.tf = ''; S.interacting = true;
    }
    if (role === sp.active) S.br *= role.brightness / 100;
    if (vortexRoll != null) {
      S.tf = 'translate3d(' + r2(S.x) + 'px,' + r2(S.y) + 'px,' + r2(S.z) + 'px) rotateZ(' + r2(vortexRoll + (sp.cardYaw || 0)) + 'deg) rotateY(-90deg) rotateX(' + r2(sp.cardPitch || 0) + 'deg) scale(' + r2(S.s * 1000) / 1000 + ')';
      S.vr = vortexRoll + (sp.cardYaw || 0); S.vy0 = sp.cardYaw || 0; // lets the Motion Engine rebuild this transform with its own deltas
    }
  };

  const cardStyle = (k, d, S, t) => {
    const l = eff.layout, L = eff.look, I = eff.fx.intensity / 100, D = eff.fx.depth / 100, gp = eff.gap, f = geo.f;
    const cwP = L.cardW / 100, chP = L.cardH / 100, a = Math.abs(d), sg = d < 0 ? -1 : 1;
    S.ox = originCss();
    if (isPaged()) { if (txOn()) txPaged(k, d, S); else pagedStyle(d, S); return; }
    if (l === 'spatial') { spatialStyle(k, d, S); return; }
    if (l === 'accordion') { S.w = accW[k]; S.h = H * chP; S.x = accX[k]; S.y = (H - S.h) / 2; S.co = clamp((accE[k] - 0.35) / 0.65, 0, 1); S.zi = 20; return; }
    if (l === 'multi') {
      const v = clamp(Math.round(eff.visible), 2, 5), cw = (W - gp * (v - 1)) / v, ch = H * chP;
      S.w = cw; S.h = ch; S.x = d * (cw + gp); S.y = (H - ch) / 2; if (d < -1.01 || d > v + 0.01) S.o = 0; return;
    }
    const cw = W * cwP, ch = H * chP, cx = (W - cw) / 2, cy = (H - ch) / 2;
    S.w = cw; S.h = ch; S.x = cx; S.y = cy; S.zi = Math.round(30 - a * 5);
    if (l === 'centered') { S.x = cx + d * (cw + gp); S.s = 1 - Math.min(a, 1) * 0.18 * I; if (a > 2.2) S.o = 0; }
    else if (l === 'coverflow') {
      const spread = 1 + Math.max(0, gp - 20) / 16; /* Card gap above its 20px default pushes neighbours further apart */
      S.x = cx + sg * cw * spread * (0.28 * Math.min(a, 1) + 0.18 * Math.max(0, a - 1)); S.ry = -clamp(d, -1.5, 1.5) * 28 * I; S.s = Math.max(0.72, 1 - a * 0.14);
      S.z = -Math.min(a, 2) * 90 * D; S.o = a > 2.4 ? 0 : Math.max(0.35, 1 - a * 0.25);
    } else if (l === 'stack') {
      S.w = cw; S.h = H * Math.min(chP, 0.84); S.x = (W - S.w) / 2 + d * 14 * f * I; S.y = (H - S.h) / 2 + a * 14 * f; S.rz = d * 2 * I; S.s = Math.max(0.76, 1 - a * 0.07); if (a > 3.4) S.o = 0;
    } else if (l === 'spotlight') {
      S.x = cx + sg * cw * (0.58 * Math.min(a, 1) + 0.34 * Math.max(0, a - 1)); S.s = 1 - Math.min(a, 1) * 0.38 * Math.min(1, 0.4 + I * 0.6) - Math.max(0, a - 1) * 0.1;
      S.br = 1 - Math.min(a, 1) * 0.45; S.b = Math.min(a, 1.5) * eff.fx.blur * 0.35 * I; S.o = a > 2.4 ? 0 : 1 - Math.max(0, a - 1) * 0.5;
    } else if (l === 'fan') {
      const w = W * cwP * 0.8, h = H * chP * 0.9;
      S.w = w; S.h = h; S.x = (W - w) / 2; S.y = H - h - H * 0.05 + a * 6 * f; S.rz = clamp(d, -3, 3) * 14 * I; S.s = 1 - Math.min(a, 3) * 0.03;
      S.ox = '50% ' + r2(h * 1.5) + 'px'; if (a > 3.4) S.o = 0;
    } else if (l === 'wheel') {
      const w = W * cwP * 0.5, h = H * chP * 0.9, R = W * 0.8, th = clamp(d, -4, 4) * 18 * RAD * I;
      S.w = w; S.h = h; S.x = (W - w) / 2 + R * Math.sin(th); S.y = H * 0.1 + R * (1 - Math.cos(th)) * 0.6; S.rz = th / RAD; if (a > 3.4) S.o = 0;
    } else if (l === 'deck') {
      if (d >= 0) { S.s = 1 - Math.min(d, 4) * 0.055 * I; S.y = cy + Math.min(d, 4) * 30 * f; S.z = -Math.min(d, 4) * 20; S.zi = Math.round(30 - d); if (d > 3.6) S.o = 0; }
      else if (d > -1.2) { S.x = cx + d * W * 0.85; S.rz = d * 14 * I; S.zi = 40; S.o = a > 0.65 ? clamp(1 - (a - 0.65) / 0.35, 0, 1) : 1; }
      else S.o = 0;
    }
  };

  // ---------- Motion Engine integration (only runs when the project carries a `mo` profile) ----------
  const DV = [0, 0, 0, 0], RP = [0, 0, 0];
  /** Resolves one card's travel direction into DV = [x, y, z, rotation]. Dynamic sources blend the configured direction toward the pointer, the card's own position, the flick velocity or the formation tangent. */
  const dirFor = (base, S, th) => {
    DV[0] = base[0]; DV[1] = base[1]; DV[2] = base[2]; DV[3] = base[3];
    const D = M.dir; if (D.src === 'none' || D.amt <= 0) return;
    let sx = 0, sy = 0, sz = 0, ok = false;
    if (D.src === 'pointer') { sx = ptrSx; sy = ptrSy; ok = Math.hypot(sx, sy) > 0.04; }
    else if (D.src === 'velocity') { const m = Math.hypot(pvx, pvy); if (m > 200) { sx = -pvx / m; sy = -pvy / m; ok = true; } } // the next card comes from where the flick came from
    else if (D.src === 'card') { sx = S.x + S.w / 2 - W / 2; sy = S.y + S.h / 2 - H / 2; const m = Math.hypot(sx, sy); if (m > 4) { sx /= m; sy /= m; ok = true; } }
    else if (D.src === 'formation' && eff.layout === 'spatial') { sx = Math.cos(th); sz = -Math.sin(th); ok = true; }
    if (!ok) return;
    const m0 = Math.hypot(base[0], base[1]) || 1, a = D.amt;
    DV[0] = base[0] + (sx * m0 - base[0]) * a; DV[1] = base[1] + (sy * m0 - base[1]) * a; DV[2] = base[2] + (sz - base[2]) * a;
  };
  /** Paged layouts: this card is either entering or leaving; its role profile is composed from per-group timing windows. */
  const moPaged = (d, S) => {
    const a = Math.abs(d); S.w = W; S.h = H;
    if (a >= 1) { S.o = 0; return; }
    const enter = d * moveDir >= 0, R = enter ? M.en : M.ex, Dn = M.dir;
    S.ox = R.org; S.zi = Math.round(20 - a * 10);
    dirFor(Dn.nav === 'split' && moveDir < 0 ? Dn.v1 : Dn.v0, S, 0);
    const sg = Dn.nav === 'same' ? (enter ? 1 : -1) : d < 0 ? -1 : 1;
    KIT.applyRole(R, enter ? 1 - a : a, sg, DV[0], DV[1], DV[2], DV[3], S, W, H, Math.min(W, H) * 0.8, M.path);
  };
  /** Every other layout keeps its own formation geometry; the card-role layers (active / previous / next / background / far) are added on top. */
  const moLayers = (k, d, S) => {
    const a = Math.abs(d), L = M.lay, sg = d < 0 ? -1 : 1, zU = Math.min(W, H) * 0.8, pitch = geo.pitch;
    const th = eff.layout === 'spatial' && SP ? d * SP.stepDeg * RAD : 0;
    const wA = a < 1 ? 1 - a : 0, wN = (a < 1 ? a : 1) * (a < 2 ? 2 - a : 0), wB = clamp(a - 1, 0, 1) * (a < 3 ? 3 - a : 0), wF = clamp(a - 2, 0, 1);
    dirFor(M.dir.v0, S, th);
    if (L.act.on) KIT.applyLayer(L.act, wA, sg, DV[0], DV[1], DV[2], DV[3], S, W, H, pitch, zU);
    const near = d < 0 ? L.prev : L.next;
    if (near.on) KIT.applyLayer(near, wN, sg, DV[0], DV[1], DV[2], DV[3], S, W, H, pitch, zU);
    if (L.bg.on) KIT.applyLayer(L.bg, wB, sg, DV[0], DV[1], DV[2], DV[3], S, W, H, pitch, zU);
    if (L.far.on) KIT.applyLayer(L.far, wF, sg, DV[0], DV[1], DV[2], DV[3], S, W, H, pitch, zU);
  };
  /** Secondary motion: follow-through, velocity tilt, wobble, trailing and scale lag, all driven by the shared secondary state. */
  const moSec = (d, S) => {
    const c = M.sec, s = secSt, a = Math.min(3, Math.abs(d)), ang = isPaged() ? angRad() : 0, ux = Math.cos(ang), uy = Math.sin(ang), pitch = geo.pitch;
    if (c.fl) { const f = -s.lag * pitch * c.fl * (1 + 0.15 * a); S.x += f * ux; S.y += f * uy; S.rz -= s.lag * 6 * c.fl; }
    if (c.tilt) { const tl = clamp(s.sv * c.tilt, -c.tmax, c.tmax); S.ry -= ux * tl; S.rx += uy * tl; }
    if (c.wob) S.rz += s.th * c.wob * (1 - 0.15 * a);
    if (c.trail) { const f = s.sv * c.trail * pitch * 0.02 * (0.5 + 0.5 * Math.min(2, a)); S.x += f * ux; S.y += f * uy; }
    if (c.sl) S.s *= 1 - clamp(Math.abs(s.sv) * c.sl, 0, 0.12);
  };
  const moCard = (k, d, S, t) => {
    if (isPaged()) { if (txOn()) txPaged(k, d, S); else moPaged(d, S); }
    else { cardStyle(k, d, S, t); if (M.anyLayer) moLayers(k, d, S); }
    if (M.sec.on) moSec(d, S);
  };
  /** Approximate resting screen position (in slide units) of the card at signed distance dT — only used to rank cards for the 2-D stagger modes. */
  const restPos = (dT, o) => {
    if (isPaged()) { const a = angRad(); o[0] = dT * Math.cos(a); o[1] = dT * Math.sin(a); o[2] = 0; return; }
    if (eff.layout === 'spatial' && SP && INWARD[SP.f]) {
      const th = dT * SP.stepDeg * RAD, R = SP.R / Math.max(1, geo.pitch);
      o[0] = Math.sin(th) * R; o[1] = SP.f === 'helix' ? dT * 0.3 : SP.f === 'orbit' ? (SP.vr / Math.max(1, geo.pitch)) * (Math.cos(th) - 1) : 0; o[2] = Math.cos(th) * R; return;
    }
    o[0] = dT; o[1] = 0; o[2] = -Math.abs(dT) * 0.2;
  };
  const prepStagger = (tr, l) => {
    const sig = tr + '|' + moveDir + '|' + W + 'x' + H + '|' + n + '|' + l + '|' + (l === 'spatial' && SP ? SP.f : '');
    if (sig === stagSig) return;
    stagSig = sig;
    if (stagRk.length !== n) { stagRk = new Float64Array(n); stagMs = new Float64Array(n); }
    for (let k = 0; k < n; k++) { const dT = wrapD(k - tr); restPos(dT, RP); stagRk[k] = KIT.stagRank(M.st, k, dT, RP[0], RP[1], RP[2], moveDir); }
    KIT.stagDelays(M.st, stagRk, n, stagMs);
  };
  /** Release velocity (slides/s): weighted least-squares over the last ~170ms, damped if the pointer rested before letting go. */
  const releaseVel = (s) => {
    if (s.length < 2) return 0;
    const now = nowMs(); let v = KIT.velFit(s, s.length, now, 25 + 60 * M.drag.sm);
    const age = now - s[s.length - 1].t;
    if (age > 70) v *= Math.max(0, 1 - (age - 70) / 110);
    return v;
  };
  /** Motion Engine release: momentum projection from the friction constant, direction-aware snap threshold, flick limit, then a velocity-continuous move. */
  const settleMo = (v, startPos) => {
    const D = M.drag, startRound = Math.round(startPos);
    v *= D.imp;
    if (eff.layout === 'spatial' && !eff.spatial.snap) { vel = v * D.inertia; gliding = true; wake(); return; }
    const moved = pos - startPos, proj = (v * D.inertia * 0.704) / D.fr;
    let t = Math.round(pos + proj);
    const th = D.snap * (D.aw ? (v * moved >= 0 ? 0.7 : 1.4) : 1);
    if (t === startRound && Math.abs(moved) > th) t = startRound + (moved > 0 ? 1 : -1);
    const mf = isPaged() ? 1 : D.max;
    t = clamp(t, startRound - mf, startRound + mf);
    if (!isCyc()) t = loopOK() ? mod(t, n) : clamp(t, 0, n - 1);
    relStr = D.str; moveTo(t, 'user', v);
  };


  // ---------- applying styles ----------
  const put = (node, cache, prop, val) => { if (cache[prop] !== val) { cache[prop] = val; node.style[prop] = val; } };
  const applyCard = (c, S, a, d) => {
    const e = c.el;
    if (S.o <= 0.003) {
      if (c.vis !== false) { e.style.visibility = 'hidden'; e.style.pointerEvents = 'none'; e.setAttribute('aria-hidden', 'true'); c.a.tabIndex = -1; c.vis = false; }
      return;
    }
    if (c.vis !== true) { e.style.visibility = 'visible'; e.style.pointerEvents = 'auto'; e.removeAttribute('aria-hidden'); c.vis = true; }
    c.a.tabIndex = a < 0.5 ? 0 : -1;
    if (!c.img && a <= 2.2 && cfg.slides[c.k].image) { c.bg.style.backgroundImage = slideBg(cfg.slides[c.k]); c.img = true; }
    const st = c.st;
    put(e, st, 'width', r2(S.w) + 'px'); put(e, st, 'height', r2(S.h) + 'px');
    let tf;
    if (S.vr != null && (M || S.interacting)) tf = (S.pf > 0 ? 'perspective(' + r2(S.pf) + 'px) ' : '') + 'translate3d(' + r2(S.x) + 'px,' + r2(S.y) + 'px,' + r2(S.z) + 'px) rotateZ(' + r2(S.vr + S.rz) + 'deg) rotateY(' + r2(-90 + (S.ry - S.vy0)) + 'deg) rotateX(' + r2(S.rx) + 'deg) scale(' + r2(S.s * 1000) / 1000 + ')';
    else if (S.tf && !M) tf = S.tf;
    else {
      // Skew, non-uniform scale and per-card perspective only appear when used, so legacy transforms stay byte-identical.
      const sk = S.kx || S.ky ? ' skew(' + r2(S.kx) + 'deg,' + r2(S.ky) + 'deg)' : '';
      const sc = S.sx !== 1 || S.sy !== 1 ? 'scale(' + r2(S.s * S.sx * 1000) / 1000 + ',' + r2(S.s * S.sy * 1000) / 1000 + ')' : 'scale(' + r2(S.s * 1000) / 1000 + ')';
      const pf = S.pf > 0 ? 'perspective(' + r2(S.pf) + 'px) ' : '';
      tf = pf + 'translate3d(' + r2(S.x) + 'px,' + r2(S.y) + 'px,' + r2(S.z) + 'px) rotateX(' + r2(S.rx) + 'deg) rotateY(' + r2(S.ry) + 'deg) rotateZ(' + r2(S.rz) + 'deg)' + sk + ' ' + sc;
    }
    put(e, st, 'transform', tf);
    put(e, st, 'transformOrigin', S.ox || '50% 50%');
    put(e, st, 'opacity', String(r2(S.o)));
    put(e, st, 'zIndex', String(S.zi));
    const fl = (S.b > 0.05 ? 'blur(' + r2(S.b) + 'px) ' : '') + (S.br < 0.995 ? 'brightness(' + r2(S.br) + ')' : '');
    put(e, st, 'filter', fl || 'none');
    put(e, st, 'clipPath', S.clip || 'none');
    const mk = S.mask || 'none'; put(e, st, 'maskImage', mk); put(e, st, 'webkitMaskImage', mk);
    if (S.bgx || S.bgy || S.bgs !== 1 || c.bst.transform) put(c.bg, c.bst, 'transform', 'translate3d(' + r2(S.bgx) + 'px,' + r2(S.bgy) + 'px,0) scale(' + S.bgs + ')');
    if (S.cpx || S.cpy || c.cst.transform) put(c.copy, c.cst, 'transform', 'translate3d(' + r2(S.cpx) + 'px,' + r2(S.cpy) + 'px,0)');
    if (S.co !== 1 || c.cst.opacity) put(c.copy, c.cst, 'opacity', String(r2(S.co)));
  };

  const posAgo = (t, ms) => {
    if (ms <= 0 || hist.length < 2) return pos;
    const tt = t - ms; let i = -1;
    for (let j = 0; j < hist.length; j++) if (hist[j].t <= tt) i = j; else break;
    if (i < 0) return hist[0].p;
    if (i === hist.length - 1) return hist[i].p;
    const A = hist[i], B = hist[i + 1], f = (tt - A.t) / Math.max(1, B.t - A.t);
    return A.p + (B.p - A.p) * f;
  };

  const render = (t) => {
    if (!W || !H || !cards.length) return;
    const l = eff.layout, c0 = cur();
    TXS = txOn() ? TXC.frame(pos, moveDir, dragging || scrubbing) : null; if (!TXS && TXC) TXC.end();
    // camera
    let persp = 1200, stageT = 'none';
    if (l === 'spatial') {
      SP = spatialPrep();
      const sp = eff.spatial;
      persp = sp.perspective;
      stageT = 'translateZ(' + r2(-(SP.R0 + sp.distance)) + 'px) rotateX(' + r2(sp.pitch - tiltY * sp.mouseTilt * 0.6) + 'deg) rotateY(' + r2(sp.yaw + tiltX * sp.mouseTilt) + 'deg) rotateZ(' + r2(sp.roll) + 'deg)';
    } else if (M ? (isPaged() && M.deep) : isPaged() && (eff.motion === 'flip' || eff.motion === 'depthpush' || eff.motionOut === 'depthpush' || eff.motionOut === 'flip')) persp = 1400;
    if (M) {
      if (M.cam.persp) persp = M.cam.persp;
      if (M.cam.on) {
        const cs = KIT.camString(M.cam, W, H, ptrSx, ptrSy, t, secSt.sv, Math.sin(PI * (pos - Math.floor(pos))));
        stageT = stageT === 'none' ? cs : stageT + ' ' + cs;
      }
    }
    if (viewport._p !== persp) { viewport._p = persp; viewport.style.perspective = persp + 'px'; }
    if (stage._t !== stageT) { stage._t = stageT; stage.style.transform = stageT; }
    if (l === 'marquee') {
      const cw = clamp(W * 0.34, 220, 420), p = cw + eff.gap, ch = H * eff.look.cardH / 100, total = cards.length * p, base = mod(mx, n * p), S = blank();
      for (let i = 0; i < cards.length; i++) {
        const c = cards[i]; let x = i * p - base; if (x < -p) x += total;
        S.o = 1; S.w = cw; S.h = ch; S.x = x; S.y = (H - ch) / 2; S.s = 1; S.zi = 20; S.ox = '';
        applyCard(c, S, 0, 0);
        const act = c.k === c0; if (act !== c.act) { c.act = act; c.el.classList.toggle('is-active', act); }
      }
      progEl.firstChild.style.transform = 'scaleX(' + r2(n > 1 ? c0 / (n - 1) : 1) + ')';
      return;
    }
    if (l === 'accordion') {
      const g = eff.gap, tot = W - g * (n - 1), wa = n > 1 ? tot * clamp(eff.look.cardW / 100, 0.3, 0.9) : tot, wc = n > 1 ? (tot - wa) / (n - 1) : 0, p0 = clamp(pos, 0, n - 1);
      let x = 0; accW = []; accX = []; accE = [];
      for (let k = 0; k < n; k++) { const e = Math.max(0, 1 - Math.abs(k - p0)); accE[k] = e; accW[k] = wc + (wa - wc) * e; accX[k] = x; x += accW[k] + g; }
    }
    const stag = eff.fx.stagger || 0, tr = Math.round(target);
    const stOn = !!(M && M.st.on && l !== 'accordion' && !(l === 'spatial' && SP && SP.f === 'sphere'));
    if (stOn) prepStagger(tr, l);
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i], k = c.k, S = resetS(SS);
      let pk = pos;
      if (M) { if (stOn && stagMs[k] > 0) pk = posAgo(t, stagMs[k]); }
      else if (stag > 0 && l !== 'accordion' && l !== 'spatial') pk = posAgo(t, stag * Math.min(4, Math.abs(wrapD(k - tr))));
      const d = wrapD(k - pk);
      if (M) moCard(k, d, S, t); else cardStyle(k, d, S, t);
      applyCard(c, S, Math.abs(d), d);
      const act = k === c0; if (act !== c.act) { c.act = act; c.el.classList.toggle('is-active', act); }
    }
    if (eff.nav.progress) {
      const pr = playing && !springOn && !anim ? clamp(autoT / cfg.interval, 0, 1) : n > 1 ? clamp(mod(pos, n) / (n - 1), 0, 1) : 1;
      progEl.firstChild.style.transform = 'scaleX(' + r2(pr) + ')';
    }
    if (c0 !== lastCur) updateNav();
  };

  // ---------- physics / time ----------
  const advance = (dt, t) => {
    if (dragging || scrubbing) return true;
    if (gliding) {
      if (M) { const fr = M.drag.fr, e = Math.exp(-dt * fr); pos += (vel * (1 - e)) / fr; vel *= e; }
      else { pos += vel * dt; vel *= Math.exp(-dt * 3.2); }
      if (!isCyc() && (pos < 0 || pos > n - 1)) { pos = clamp(pos, 0, n - 1); vel = 0; }
      if (Math.abs(vel) < 0.02) { gliding = false; vel = 0; target = pos; notify(cur(), 'user'); updateNav(); }
      return true;
    }
    if (anim) {
      const p = (t - anim.t0) / anim.dur;
      if (p <= 0) return true;
      if (p >= 1) { pos = anim.to; anim = null; vel = 0; } else pos = anim.from + (anim.to - anim.from) * anim.ease(p) + (anim.c ? anim.c * p * (1 - p) * (1 - p) : 0);
      return true;
    }
    if (springOn) {
      if (t < springStart) return true;
      let k = eff.fx.stiffness, cdamp = eff.fx.damping, mass = 1, pt = 5e-4, vt = 2e-3, hmax = 1 / 120, rem = dt;
      if (M) {
        // Frame-rate independent: fixed sub-steps no larger than 40% of the spring's own period (and below the damping stability limit); rest thresholds follow card geometry (px), not slide index.
        const P = M.phys, sf = springSF; k = P.k * sf * sf; cdamp = P.c * sf; mass = P.m;
        pt = Math.max(2e-5, (0.3 * P.rest) / Math.max(1, geo.pitch)); vt = pt * 4; hmax = Math.min(1 / 120, 0.4 / Math.sqrt(k / mass), (0.8 * mass) / cdamp); // stable for stiff AND heavily damped springs
      }
      while (rem > 1e-6) { const h = Math.min(rem, hmax), acc = (-k * (pos - target) - cdamp * vel) / mass; vel += acc * h; pos += vel * h; rem -= h; }
      if (Math.abs(pos - target) < pt && Math.abs(vel) < vt) { pos = target; vel = 0; springOn = false; }
      return true;
    }
    return false;
  };
  const moving = () => dragging || scrubbing || gliding || !!anim || springOn;

  const extras = (dt, t) => {
    const l = eff.layout, mv = moving();
    const paused = dragging || scrubbing || (hovered && (l === 'spatial' ? eff.spatial.pauseHover : eff.nav.pauseOnHover)) || t < restUntil || reduce;
    if (l === 'marquee') {
      if (!paused && !reduce) mx += eff.fx.speed * dt * (eff.fx.reverse ? -1 : 1);
      return;
    }
    if (l === 'spatial' && eff.spatial.autoRotate && !paused && !mv && n > 1) {
      const sp = eff.spatial, sps = (sp.speed / (sp.spacing > 0 ? sp.spacing : 360 / n)) * (sp.reverse ? -1 : 1);
      pos += sps * dt; target = pos; moveDir = sps >= 0 ? 1 : -1;
      const c = cur(); if (c !== lastCur) { updateNav(); notify(c, 'auto'); }
    } else if (playing && !paused && !mv && n > 1 && l !== 'marquee') {
      autoT += dt * 1000;
      if (autoT >= cfg.interval) {
        autoT = 0;
        if (!loopOK() && !isCyc() && tIdx() >= n - 1) setPlaying(false, true); else step(1, 'auto');
      }
    }
    if (l === 'spatial') {
      const k = Math.min(1, dt * 6); tiltX += (tiltTX - tiltX) * k; tiltY += (tiltTY - tiltY) * k;
    }
  };

  const wake = () => { if (!running && !destroyed) { running = true; last = 0; raf = win.requestAnimationFrame(tick); } };
  const stepCardInteractions = (dt) => {
    if (eff.layout !== 'spatial') return false;
    const sp = eff.spatial, styles = [sp.hover, sp.focus, sp.press];
    let live = false;
    for (const c of cards) {
      const active = [c.hovered, c.focused, c.pressed];
      for (let i = 0; i < styles.length; i++) {
        const target = styles[i].enabled && active[i] ? 1 : 0, current = c.stateMix[i], delta = target - current;
        if (Math.abs(delta) <= 0.002) { c.stateMix[i] = target; continue; }
        const duration = reduce ? 0 : sp.interactionDuration;
        c.stateMix[i] = duration <= 0 ? target : current + delta * Math.min(1, dt * 4600 / duration);
        live = true;
      }
    }
    return live;
  };
  const tick = (t) => {
    raf = 0; if (destroyed) return;
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016; last = t;
    if (!inView && !dragging && !scrubbing) { running = false; return; }
    const before = pos, mv = advance(dt, t);
    extras(dt, t);
    const interactionLive = stepCardInteractions(dt);
    let moLive = false;
    if (M) {
      if (M.sec.on || (M.cam.on && M.cam.vz > 0)) {
        KIT.secStep(secSt, M.sec, dt, pos, dt > 0 ? (pos - before) / dt : 0);
        if (KIT.secAlive(secSt)) moLive = true;
        else if (secSt.lag || secSt.th || secSt.sv || secSt.om) { secSt.lag = 0; secSt.th = 0; secSt.sv = 0; secSt.om = 0; secSt.fol = pos; dirty = true; } // settle to exact rest, one clean final frame
      }
      if (M.needPtr) {
        const kk = Math.min(1, dt * 8); ptrSx += (ptrNx - ptrSx) * kk; ptrSy += (ptrNy - ptrSy) * kk;
        if (Math.abs(ptrNx - ptrSx) + Math.abs(ptrNy - ptrSy) > 0.003) moLive = true;
        else if (ptrSx !== ptrNx || ptrSy !== ptrNy) { ptrSx = ptrNx; ptrSy = ptrNy; dirty = true; } // exact rest, one clean final frame
      }
      if (M.cam.on && M.cam.drift > 0) moLive = true;
    }
    const l = eff.layout;
    if (pos !== before) {
      if (!hist.length || t - hist[hist.length - 1].t > 1000) { hist.length = 0; hist.push({ t: t - 16, p: before }); }
      hist.push({ t, p: pos }); lastChange = t;
      while (hist.length > 2 && t - hist[1].t > 1600) hist.shift();
      const c = cur(); if (c !== lastCur) updateNav();
      dirty = true;
    }
    const stagWin = M ? (M.st.on ? M.st.ms * M.st.n : 0) + 80 : (eff.fx.stagger || 0) * 4 + 80;
    const pointerEffects = eff.spatial.mouseTilt > 0 || eff.spatial.mouseDepth > 0;
    const tilting = l === 'spatial' && (Math.abs(tiltX - tiltTX) > 0.002 || Math.abs(tiltY - tiltTY) > 0.002 || pointerEffects && (tiltTX || tiltTY));
    const alive = mv || moLive || interactionLive || l === 'marquee' || (l === 'spatial' && eff.spatial.autoRotate) || (playing && n > 1) || tilting || t - lastChange < stagWin || dirty;
    if (alive || l === 'marquee') render(t);
    dirty = false;
    const keep = mv || moLive || interactionLive || (l === 'marquee' && !reduce) || (l === 'spatial' && eff.spatial.autoRotate && !reduce) || (playing && n > 1 && !reduce) || tilting || t - lastChange < stagWin;
    if (keep) raf = win.requestAnimationFrame(tick); else { running = false; hist.length = 0; }
  };

  // ---------- pointer / touch / touchpad / keyboard ----------
  const axis = () => { if (isPaged()) { const a = angRad(); return [Math.cos(a), Math.sin(a)]; } return [1, 0]; };
  const rubber = (p) => {
    if (isCyc() || eff.layout === 'marquee') return p;
    if (M) { const e = M.drag.edge, cap = 0.6 * M.drag.ov + 0.02; if (p < 0) return -Math.min(-p * e, cap); if (p > n - 1) return n - 1 + Math.min((p - (n - 1)) * e, cap); return p; }
    if (p < 0) return p * 0.35; if (p > n - 1) return n - 1 + (p - (n - 1)) * 0.35; return p;
  };
  /** Shared release logic for drags, swipes and touchpad scrubs: momentum, then snap to a slide. */
  const settle = (v, startPos) => {
    if (M) { settleMo(v, startPos); return; }
    const mom = eff.fx.momentum ? eff.fx.inertia / 50 : 0, startRound = Math.round(startPos);
    if (eff.layout === 'spatial' && !eff.spatial.snap) { vel = v * mom; gliding = true; wake(); return; }
    let t = Math.round(pos + v * 0.22 * mom); const moved = pos - startPos;
    if (t === startRound && Math.abs(moved) > 0.12) t = startRound + (moved > 0 ? 1 : -1);
    if (isPaged()) t = clamp(t, startRound - 1, startRound + 1);
    if (!isCyc()) t = loopOK() ? mod(t, n) : clamp(t, 0, n - 1);
    moveTo(t, 'user', v);
  };
  const onDown = (e) => {
    if ((e.button != null && e.button > 0) || n < 2) return;
    // Mouse and touch/pen are separate switches; pens behave like fingers.
    if (e.pointerType === 'mouse' ? !mouseOn() : !touchOn()) return;
    if (e.target.closest && e.target.closest('.mf-nav,.mf-arrow,.mf-play,.mf-thumb,.mf-dot')) return;
    if (scrubbing) endScrub();
    ptr = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY, lx: e.clientX, startPos: pos, samples: [], type: e.pointerType, started: false };
  };
  const onMove = (e) => {
    if (M && M.needPtr) {
      const r = root.getBoundingClientRect(), tn = nowMs(), dtp = Math.max(8, tn - lastPT);
      if (lastPT) { const kk = Math.min(1, dtp / 90); pvx += (((e.clientX - lastPX) / dtp) * 1000 - pvx) * kk; pvy += (((e.clientY - lastPY) / dtp) * 1000 - pvy) * kk; }
      lastPX = e.clientX; lastPY = e.clientY; lastPT = tn;
      ptrNx = clamp(((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1, -1, 1); ptrNy = clamp(((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1, -1, 1); wake();
    }
    if (eff.layout === 'spatial' && e.pointerType === 'mouse' && (eff.spatial.mouseTilt > 0 || eff.spatial.mouseDepth > 0)) {
      const r = root.getBoundingClientRect();
      tiltTX = clamp(((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1, -1, 1); tiltTY = clamp(((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1, -1, 1); wake();
    }
    if (!ptr || e.pointerId !== ptr.id) return;
    const ax = axis(), dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
    if (!dragging) {
      if (Math.abs(dx * ax[0] + dy * ax[1]) < 5) return;
      dragging = true; anim = null; springOn = false; gliding = false; ptr.ox = e.clientX; ptr.oy = e.clientY; ptr.lx = e.clientX; ptr.startPos = pos;
      try { root.setPointerCapture(e.pointerId); } catch (_) {}
      root.classList.add('is-dragging'); autoT = 0;
    }
    const proj = (e.clientX - ptr.ox) * ax[0] + (e.clientY - ptr.oy) * ax[1], sens = (eff.nav.sensitivity / 100) * (eff.nav.invert ? -1 : 1);
    if (eff.layout === 'marquee') { mx -= (e.clientX - ptr.lx) * sens; ptr.lx = e.clientX; }
    else { pos = rubber(ptr.startPos - (proj / geo.pitch) * sens); target = pos; moveDir = pos >= (ptr.samples.length ? ptr.samples[ptr.samples.length - 1].p : ptr.startPos) ? 1 : -1; }
    const t = nowMs(); ptr.samples.push({ t, p: pos }); while (ptr.samples.length > 2 && t - ptr.samples[0].t > (M ? 170 : 120)) ptr.samples.shift();
    dirty = true; wake();
  };
  const onUp = (e) => {
    if (e && e.pointerId != null && ptr && e.pointerId !== ptr.id) return;
    let releasedCard = false;
    for (const c of cards) if (c.pressed) { c.pressed = false; releasedCard = true; }
    if (releasedCard) wake();
    if (!ptr) return;
    const p = ptr; ptr = null;
    if (!dragging) return;
    dragging = false; root.classList.remove('is-dragging');
    try { root.releasePointerCapture(p.id); } catch (_) {}
    suppressClick = true; win.setTimeout(() => { suppressClick = false; }, 0);
    restUntil = nowMs() + 1500;
    if (eff.layout === 'marquee') { wake(); return; }
    let v = 0; const s = p.samples;
    if (M) v = releaseVel(s);
    else if (s.length > 1) { const A = s[0], B = s[s.length - 1]; v = (B.p - A.p) / Math.max(0.016, (B.t - A.t) / 1000); }
    settle(v, p.startPos);
  };
  const onEnter = (e) => { if (e.pointerType === 'mouse') hovered = true; };
  const onLeave = () => { hovered = false; tiltTX = 0; tiltTY = 0; ptrNx = 0; ptrNy = 0; pvx = 0; pvy = 0; lastPT = 0; wake(); };
  const onClickCapture = (e) => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } };
  const onKey = (e) => {
    if (!eff.nav.keyboard) return;
    const k = e.key, f = k === 'ArrowRight' || k === 'ArrowDown' ? 1 : k === 'ArrowLeft' || k === 'ArrowUp' ? -1 : 0;
    if (f) { e.preventDefault(); step(f, 'user'); }
    else if (k === 'Home') { e.preventDefault(); goTo(0); } else if (k === 'End') { e.preventDefault(); goTo(n - 1); }
  };
  const endScrub = () => {
    wheelTimer = 0;
    if (!scrubbing) return;
    scrubbing = false;
    restUntil = nowMs() + 1200;
    if (eff.layout === 'marquee') { wake(); return; }
    let v = 0; const s = wheelSamples;
    if (M) v = releaseVel(s);
    else if (s.length > 1) { const A = s[0], B = s[s.length - 1]; v = (B.p - A.p) / Math.max(0.016, (B.t - A.t) / 1000); }
    wheelSamples = [];
    settle(v, wheelStart);
  };
  const onWheel = (e) => {
    const nv = eff.nav;
    if (!nv.wheel || n < 2) return;
    let dx = e.deltaX, dy = e.deltaY;
    if (e.deltaMode === 1) { dx *= 16; dy *= 16; } else if (e.deltaMode === 2) { dx *= W; dy *= H; }
    const inv = nv.invert ? -1 : 1;
    if ((nv.wheelMode || 'scroll') === 'scroll') {
      // Mouse wheel: one slide per notch, and the wheel belongs to the carousel while it is over it.
      const d = Math.abs(dx) > Math.abs(dy) ? dx : dy;
      if (Math.abs(d) < 12) return;
      e.preventDefault();
      const t = nowMs(); if (t - lastWheel < 500) return; lastWheel = t; step((d > 0 ? 1 : -1) * inv, 'user');
      return;
    }
    // Touchpad swipe: follow the finger smoothly along the carousel's axis, then snap on release.
    // Movement across the axis is left alone so the page can still scroll (Shift + wheel also scrubs).
    const ax = axis(), horiz = Math.abs(ax[0]) >= Math.abs(ax[1]);
    const d = horiz ? dx : dy, cross = horiz ? dy : dx;
    if (!d || Math.abs(d) < Math.abs(cross)) return;
    e.preventDefault();
    const sens = (nv.sensitivity / 100) * inv;
    if (!scrubbing) {
      scrubbing = true; anim = null; springOn = false; gliding = false; wheelSamples = []; wheelStart = pos; autoT = 0;
    }
    if (eff.layout === 'marquee') mx += d * sens;
    else { pos = rubber(pos + (d / geo.pitch) * sens); target = pos; moveDir = d * sens > 0 ? 1 : -1; }
    const t = nowMs(); wheelSamples.push({ t, p: pos }); while (wheelSamples.length > 2 && t - wheelSamples[0].t > (M ? 170 : 120)) wheelSamples.shift();
    dirty = true; wake();
    win.clearTimeout(wheelTimer); wheelTimer = win.setTimeout(endScrub, 140);
  };

  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  root.addEventListener('pointerenter', onEnter);
  root.addEventListener('pointerleave', onLeave);
  root.addEventListener('click', onClickCapture, true);
  root.addEventListener('keydown', onKey);
  root.addEventListener('wheel', onWheel, { passive: false });

  const measure = () => {
    const w = root.clientWidth, h = root.clientHeight;
    if (w === W && h === H) return;
    W = w; H = h; sync(false);
  };
  const ro = win.ResizeObserver ? new win.ResizeObserver(measure) : null; if (ro) ro.observe(root);
  const io = win.IntersectionObserver ? new win.IntersectionObserver((es) => { inView = es[es.length - 1].isIntersecting; if (inView) { dirty = true; wake(); } }) : null; if (io) io.observe(root);
  const mq = hooks.forceMotion !== true && win.matchMedia ? win.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const onMq = () => { reduce = !!mq.matches; if (reduce) setPlaying(false, true); compileMo(); dirty = true; wake(); };
  // A hidden page stops the loop outright and resumes without a time jump.
  const onVis = () => { if (doc.hidden) { running = false; if (raf) win.cancelAnimationFrame(raf); raf = 0; } else { last = 0; dirty = true; wake(); } };
  if (doc.addEventListener) doc.addEventListener('visibilitychange', onVis);
  if (mq) { reduce = !!mq.matches; if (mq.addEventListener) mq.addEventListener('change', onMq); }
  if (reduce) playing = false;

  // ---------- init ----------
  W = root.clientWidth; H = root.clientHeight;
  resolve(); sig = '';
  sync(true);
  if (playing) wake();

  return {
    update(next) {
      const slidesChanged = !sameSlides(cfg.slides, next.slides);
      const prevLayout = cfg.layout;
      cfg = next; slides = cfg.slides; n = slides.length;
      if (!isCyc()) pos = clamp(pos, 0, Math.max(0, n - 1)); target = isCyc() ? target : clamp(target, 0, Math.max(0, n - 1));
      sync(slidesChanged || prevLayout !== cfg.layout);
      anim = anim ? Object.assign(anim, { ease: M ? M.ease : ease }) : anim;
    },
    goTo, go: (dir) => step(dir, 'user'),
    setPlaying: (v) => setPlaying(!!v, false),
    getIndex: () => cur(),
    destroy() {
      destroyed = true; if (TXC) TXC.destroy(); if (raf) win.cancelAnimationFrame(raf); if (wheelTimer) win.clearTimeout(wheelTimer);
      root.removeEventListener('pointerdown', onDown); root.removeEventListener('pointermove', onMove); root.removeEventListener('pointerup', onUp);
      root.removeEventListener('pointercancel', onUp); root.removeEventListener('pointerenter', onEnter); root.removeEventListener('pointerleave', onLeave);
      root.removeEventListener('click', onClickCapture, true); root.removeEventListener('keydown', onKey); root.removeEventListener('wheel', onWheel);
      if (ro) ro.disconnect(); if (io) io.disconnect(); if (mq && mq.removeEventListener) mq.removeEventListener('change', onMq);
      if (doc.removeEventListener) doc.removeEventListener('visibilitychange', onVis);
      root.textContent = ''; applied.forEach((c) => root.classList.remove(c)); root.classList.remove('mf-root', 'is-dragging');
    },
  };
}
