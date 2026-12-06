/*
 * MotionForge Studio animation driver.
 *
 * Import-free, like kit.js: the editor imports it as a module, exported sites embed this exact source, so preview and export
 * evaluate keyframes with the same code.
 *
 *   const kit = mfTxAnim(baseKit);
 *
 * It returns the base kit with two additions:
 *   - kit.anim        pure helpers: clean / compile / sample / apply / valueAt / targets
 *   - kit.controller  the base controller, except that before every frame it writes the keyframed values of `config.studio`
 *                     into the live configuration. The renderer reads parameters from that configuration at draw time, so animated
 *                     parameters are plain uniform updates and never recompile a shader.
 *
 * Time is the transition's own progress p (0..1, the incoming picture's share). Select, gradient and curve parameters cannot be
 * animated; every numeric, toggle, point and colour parameter can, plus the layer fields listed in FIELDS. Groups (studio.groups with
 * str / w0 / w1 / env) scale and re-time their layers here too, so preview, carousel and export agree.
 */
function mfTxAnim(kit) {
  'use strict';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const fin = (v) => typeof v === 'number' && v - v === 0;
  const isO = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const num = (v, d, lo, hi) => (fin(v) ? clamp(v, lo, hi) : d);
  const MAX_TRACKS = 96, MAX_KEYS = 48;
  // layer fields that can be keyframed besides module parameters: [min, max]
  const FIELDS = { str: [0, 3], o: [-3, 3], n: [-3, 3], w0: [0, 0.98], w1: [0.02, 1], moff: [-1, 1], mcont: [0.2, 6] };
  const hexOf = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null);
  const toHex = (r, g, b) => '#' + [r, g, b].map((x) => { const n = Math.round(clamp(x, 0, 1) * 255); return (n < 16 ? '0' : '') + n.toString(16); }).join('');

  /** What a track key addresses on a layer: { t: 'f'|'b'|'pt'|'c', min, max, def, get, set } or null when it cannot be animated. */
  function target(layer, k) {
    if (!layer || typeof k !== 'string') return null;
    if (k.charAt(0) === '@') {
      const name = k.slice(1), r = FIELDS[name]; if (!r) return null;
      if ((name === 'moff' || name === 'mcont') && !layer.mk) return null;
      const def = name === 'moff' ? 0 : name === 'mcont' ? 1 : name === 'w0' ? 0 : name === 'w1' ? 1 : 1;
      const get = (l) => (name === 'w0' ? (Array.isArray(l.win) ? l.win[0] : 0) : name === 'w1' ? (Array.isArray(l.win) ? l.win[1] : 1) : name === 'moff' ? (l.mk?.off ?? 0) : name === 'mcont' ? (l.mk?.cont ?? 1) : (fin(l[name]) ? l[name] : def));
      const set = (l, v) => {
        if (name === 'w0') l.win[0] = Math.min(v, l.win[1] - 0.02);
        else if (name === 'w1') l.win[1] = Math.max(v, l.win[0] + 0.02);
        else if (name === 'moff') l.mk.off = v; else if (name === 'mcont') l.mk.cont = v; else l[name] = v;
      };
      return { t: 'f', min: r[0], max: r[1], def, get, set };
    }
    const mod = kit.MODS[layer.m]; if (!mod) return null;
    const P = mod.p.find((x) => x.k === k); if (!P || P.t === 's' || P.t === 'gr' || P.t === 'cv') return null;
    const set = P.t === 'pt' ? (l, v) => {
      if (!Array.isArray(l.p[k])) l.p[k] = Array.isArray(P.def) ? P.def.slice() : [0, 0];
      l.p[k][0] = v[0];
      l.p[k][1] = v[1];
    } : (l, v) => { l.p[k] = v; };
    const get = (l) => {
      if (P.t === 'pt') return Array.isArray(l.p[k]) ? l.p[k].slice() : (Array.isArray(P.def) ? P.def.slice() : [0, 0]);
      const v = l.p[k];
      if (P.t === 'f') return fin(v) ? v : P.def;
      if (P.t === 'b') return v === 1 || v === true ? 1 : 0;
      if (P.t === 'c') return hexOf(v) ?? (hexOf(P.def) || '#000000');
      return v === undefined ? P.def : v;
    };
    return { t: P.t, min: P.min, max: P.max, def: P.def, get, set };
  }
  function cleanValue(T, v) {
    if (T.t === 'f') return fin(v) ? clamp(v, T.min, T.max) : null;
    if (T.t === 'b') return v === 1 || v === true ? 1 : v === 0 || v === false ? 0 : null;
    if (T.t === 'pt') return Array.isArray(v) && fin(v[0]) && fin(v[1]) ? [clamp(v[0], T.min, T.max), clamp(v[1], T.min, T.max)] : null;
    if (T.t === 'c') return hexOf(v);
    return null;
  }

  /**
   * Validates raw track data against a configuration and returns JSON-safe tracks. Tracks whose layer or parameter no longer
   * exists, or that have no valid key, are dropped; keys are clamped to the parameter range, sorted and de-duplicated.
   */
  function clean(raw, cfg) {
    const out = [];
    if (!Array.isArray(raw) || !cfg) return out;
    const seen = {};
    for (let i = 0; i < raw.length && out.length < MAX_TRACKS; i++) {
      const r = raw[i]; if (!isO(r) || typeof r.l !== 'string' || typeof r.k !== 'string') continue;
      const layer = cfg.layers.find((l) => l.id === r.l); const T = target(layer, r.k); if (!T) continue;
      const sig = r.l + '|' + r.k; if (seen[sig]) continue;
      const keys = [];
      (Array.isArray(r.keys) ? r.keys : []).slice(0, MAX_KEYS * 2).forEach((q) => {
        if (!isO(q) || !fin(q.t)) return;
        const v = cleanValue(T, q.v); if (v === null) return;
        const key = { t: clamp(q.t, 0, 1), v };
        if (isO(q.e)) { const e = kit.normEase(q.e, false, 'linear'); if (e.t !== 'linear') key.e = e; }
        if (q.h === 1 || q.h === true) key.h = 1;
        keys.push(key);
      });
      keys.sort((a, b) => a.t - b.t);
      const uniq = []; keys.forEach((k) => { if (uniq.length && Math.abs(uniq[uniq.length - 1].t - k.t) < 1e-6) uniq[uniq.length - 1] = k; else uniq.push(k); });
      if (!uniq.length) continue;
      seen[sig] = 1;
      out.push({
        l: r.l, k: r.k, keys: uniq.slice(0, MAX_KEYS), loop: r.loop === 'loop' || r.loop === 'pingpong' ? r.loop : 'none',
        rev: r.rev === 1 || r.rev === true ? 1 : 0, dl: num(r.dl, 0, 0, 1), sp: num(r.sp, 1, 0.1, 8),
      });
    }
    return out;
  }

  const GROUP_ENV = {
    bell: (t) => (t < 0.5 ? Math.sin(t * Math.PI) : Math.sin((1 - t) * Math.PI)),
    rise: (t) => Math.sin(t * Math.PI / 2), fall: (t) => Math.sin((1 - t) * Math.PI / 2),
  };
  /**
   * A group is a sub-timeline over its layers: `str` scales their strength, [w0, w1] squeezes their start / end windows into that range
   * of the transition, and `env` shapes the group's intensity across the range. A plain folder (all defaults) changes nothing.
   * Values come from the layers as they are at compile time (or from their own keyframes), so nothing compounds from frame to frame.
   */
  function compileGroups(studio, cfg) {
    const out = [];
    if (!studio || !Array.isArray(studio.groups) || !isO(studio.meta)) return out;
    studio.groups.forEach((g) => {
      if (!isO(g)) return;
      const str = num(g.str, 1, 0, 2), w0 = num(g.w0, 0, 0, 0.98), w1 = Math.max(num(g.w1, 1, 0.02, 1), w0 + 0.02), env = g.env === 'bell' || g.env === 'rise' || g.env === 'fall' ? g.env : 'none';
      if (str === 1 && w0 === 0 && w1 === 1 && env === 'none') return;
      cfg.layers.forEach((l, i) => {
        const m = studio.meta[l.id]; if (!m || m.grp !== g.id) return;
        out.push({ i, str, w0, w1, env: GROUP_ENV[env] || null, bStr: fin(l.str) ? l.str : 1, bW0: l.win[0], bW1: l.win[1], tStr: false, tW0: false, tW1: false });
      });
    });
    return out;
  }
  /** Resolves clean tracks to layer indices and compiled easing curves. Cheap; redo whenever the configuration object changes. */
  function compile(tracks, cfg, studio) {
    const list = [];
    if (!cfg) return list;
    tracks.forEach((tr) => {
      let i = cfg.layers.findIndex((l) => l.id === tr.l); if (i < 0) return;
      const T = target(cfg.layers[i], tr.k); if (!T) return;
      list.push({
        i, k: tr.k, T, loop: tr.loop, rev: tr.rev, dl: tr.dl, sp: tr.sp, out: T.t === 'pt' ? [0, 0] : null,
        keys: tr.keys.map((k) => ({ t: k.t, v: k.v, h: k.h === 1, c: k.e ? kit.makeCurve(k.e) : null })),
      });
    });
    const groups = compileGroups(studio, cfg);
    if (groups.length) {
      groups.forEach((e) => { list.forEach((tr) => { if (tr.i !== e.i) return; if (tr.k === '@str') e.tStr = true; else if (tr.k === '@w0') e.tW0 = true; else if (tr.k === '@w1') e.tW1 = true; }); });
      list.groups = groups;
    }
    return list;
  }

  /** Track-local time for global progress p: delay, speed, looping, then optional reversal. Always in 0..1. */
  function localTime(tr, p) {
    let u = (p - tr.dl) * tr.sp; if (u < 0) u = 0;
    if (tr.loop === 'loop') { const f = u - Math.floor(u); u = f === 0 && u > 0 ? 1 : f; }
    else if (tr.loop === 'pingpong') { const m = u % 2; u = m <= 1 ? m : 2 - m; }
    else if (u > 1) u = 1;
    return tr.rev ? 1 - u : u;
  }
  function lerpColor(a, b, f) {
    const x = kit.hexRgb(a), y = kit.hexRgb(b);
    return toHex(x[0] + (y[0] - x[0]) * f, x[1] + (y[1] - x[1]) * f, x[2] + (y[2] - x[2]) * f);
  }
  /** Value of a compiled track at progress p: a number, or for points the track's own [x, y] array, or for colours a hex string. */
  function sample(tr, p) {
    const u = localTime(tr, p), ks = tr.keys, n = ks.length, T = tr.T;
    let a = ks[0], b = null, f = 0;
    if (n === 1 || u <= ks[0].t) { b = null; }
    else if (u >= ks[n - 1].t) { a = ks[n - 1]; }
    else {
      let j = 0; while (j < n - 2 && u >= ks[j + 1].t) j++;
      a = ks[j]; b = ks[j + 1]; f = (u - a.t) / (b.t - a.t);
      if (a.h) b = null; else if (a.c) f = a.c(f);
    }
    if (!b) { if (T.t === 'pt') { tr.out[0] = a.v[0]; tr.out[1] = a.v[1]; return tr.out; } return a.v; }
    if (T.t === 'f') return clamp(a.v + (b.v - a.v) * f, T.min, T.max);
    if (T.t === 'b') return f < 1 ? a.v : b.v;
    if (T.t === 'pt') { tr.out[0] = clamp(a.v[0] + (b.v[0] - a.v[0]) * f, T.min, T.max); tr.out[1] = clamp(a.v[1] + (b.v[1] - a.v[1]) * f, T.min, T.max); return tr.out; }
    return lerpColor(a.v, b.v, clamp(f, 0, 1));
  }
  /** Writes every track's value at progress p into the (normalised, live) configuration. */
  function apply(cfg, list, p) {
    for (let i = 0; i < list.length; i++) {
      const tr = list[i], layer = cfg.layers[tr.i]; if (!layer) continue;
      tr.T.set(layer, sample(tr, p));
    }
    const gs = list.groups;
    if (gs) {
      for (let i = 0; i < gs.length; i++) {
        const e = gs[i], layer = cfg.layers[e.i]; if (!layer) continue;
        const span = e.w1 - e.w0, f = e.env ? e.env(clamp((p - e.w0) / span, 0, 1)) : 1;
        const a0 = e.tW0 ? layer.win[0] : e.bW0, a1 = e.tW1 ? layer.win[1] : e.bW1;
        const s0 = e.w0 + a0 * span, s1 = e.w0 + a1 * span;
        layer.win[0] = Math.min(s0, s1 - 0.02); layer.win[1] = Math.max(s1, s0 + 0.02);
        layer.str = (e.tStr ? layer.str : e.bStr) * e.str * f;
      }
    }
  }
  /** Value a layer's parameter has at progress p (animated or not), for inspectors and the timeline. Does not mutate the config. */
  function valueAt(cfg, studio, layerId, k, p) {
    const layer = cfg.layers.find((l) => l.id === layerId), T = target(layer, k); if (!T) return undefined;
    const raw = studio && studio.tracks ? studio.tracks.find((t) => t.l === layerId && t.k === k) : null;
    if (!raw) return T.get(layer);
    const list = compile(clean([raw], cfg), cfg); if (!list.length) return T.get(layer);
    const v = sample(list[0], p); return Array.isArray(v) ? v.slice() : v;
  }
  /** Animatable targets of a layer as [key, label, type, min, max][] (for building the keyframe UI). */
  function targets(layer) {
    const res = [], mod = kit.MODS[layer.m]; if (!mod) return res;
    Object.keys(FIELDS).forEach((n) => { const T = target(layer, '@' + n); if (T) res.push(['@' + n, n, 'f', T.min, T.max]); });
    mod.p.forEach((P) => { if (P.t !== 's' && P.t !== 'gr' && P.t !== 'cv') res.push([P.k, P.label || P.k, P.t, P.min, P.max]); });
    return res;
  }

  function controller(o) {
    const inner = kit.controller(o);
    let raw = null, seen = null, list = [];
    const api = Object.assign({}, inner, {
      configure(next) { inner.configure(next); if (next !== raw) { raw = next; seen = null; } },
      frame(pos, moveDir, dragging) {
        const cfg = inner.config();
        if (cfg && cfg.on && raw && raw.studio) {
          if (seen !== cfg) { seen = cfg; list = compile(clean(raw.studio.tracks, cfg), cfg, raw.studio); }
          if (list.length || list.groups) {
            const st = inner.state, q = pos - Math.floor(pos + 1e-6), nominal = clamp(moveDir >= 0 ? q : 1 - q, 0, 1);
            // after an interruption the renderer remaps progress; its last drawn value is the exact one
            apply(cfg, list, st.live && fin(st.p) ? st.p : nominal);
          }
        }
        return inner.frame(pos, moveDir, dragging);
      },
    });
    return api;
  }

  /** Same as the base normalize, but hands `studio` through untouched so panels that clone and re-save a config do not drop keyframes. */
  function normalize(r) { const c = kit.normalize(r); if (c && isO(r) && isO(r.studio)) c.studio = r.studio; return c; }

  return Object.assign({}, kit, { controller, normalize, anim: { version: 1, FIELDS, MAX_TRACKS, MAX_KEYS, target, clean, compile, sample, apply, valueAt, targets, localTime } });
}
export default mfTxAnim;
