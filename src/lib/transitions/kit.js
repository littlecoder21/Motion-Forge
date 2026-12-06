/*
 * MotionForge transition kit.
 *
 * A self-contained, import-free factory. The editor imports it as a module; exported sites embed this exact source
 * (with the module registry pruned to the effects a project uses), so preview and export run the same code.
 *
 *   const kit = mfTxFactory(MODS, HELPERS);
 *   kit.normalize(raw)            -> validated config | null
 *   kit.controller({...})         -> drives a carousel (used by runtime.ts / lite.js)
 *   kit.createRenderer(canvas, o) -> WebGL renderer (used directly by the editor's preview and thumbnails)
 */
function mfTxFactory(MODS, HELP) {
  'use strict';
  const PI = Math.PI, TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const fin = (v) => typeof v === 'number' && v - v === 0;
  const num = (v, d, lo, hi) => (fin(v) ? clamp(v, lo, hi) : d);
  const isO = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const oneOf = (v, list, d) => (list.indexOf(v) >= 0 ? v : d);
  const str = (v, d, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max || 60) : d);
  const modn = (a, n) => ((a % n) + n) % n;
  const MAXL = 8;

  // ------------------------------------------------------------------ curves
  const bezierFn = (x1, y1, x2, y2) => {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const sx = (t) => ((ax * t + bx) * t + cx) * t, sy = (t) => ((ay * t + by) * t + cy) * t, dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
    return (x) => {
      if (x <= 0) return 0; if (x >= 1) return 1;
      let t = x;
      for (let i = 0; i < 8; i++) { const e = sx(t) - x; if (Math.abs(e) < 1e-5) return sy(t); const d = dx(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
      let lo = 0, hi = 1; t = x;
      for (let i = 0; i < 24; i++) { const v = sx(t); if (Math.abs(v - x) < 1e-5) break; if (x > v) lo = t; else hi = t; t = (hi + lo) / 2; }
      return sy(t);
    };
  };
  const bounceOut = (t) => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375; return n * (t -= 2.625 / d) * t + 0.984375; };
  const OUT = {
    sine: (t) => Math.sin(t * PI / 2), quad: (t) => 1 - (1 - t) * (1 - t), cubic: (t) => 1 - Math.pow(1 - t, 3), quart: (t) => 1 - Math.pow(1 - t, 4), quint: (t) => 1 - Math.pow(1 - t, 5),
    circ: (t) => Math.sqrt(1 - (t - 1) * (t - 1)), expo: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    back: (t, o) => { const c1 = 1.70158 * o, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    elastic: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1), bounce: bounceOut,
  };
  const MONO_FAM = ['sine', 'quad', 'cubic', 'quart', 'quint', 'circ', 'expo', 'bounce'];
  const FAMS = Object.keys(OUT);
  const CURVE_IDS = ['linear', 'ease', 'easeIn', 'easeOut', 'easeInOut', 'smooth', 'smoother'];
  FAMS.forEach((f) => CURVE_IDS.push(f + 'In', f + 'Out', f + 'InOut'));
  CURVE_IDS.push('spring', 'bezier');
  [2, 3, 4, 6, 8, 12].forEach((n) => CURVE_IDS.push(n === 2 ? 'step' : 'step' + n));
  const MONO = new Set(['linear', 'ease', 'easeIn', 'easeOut', 'easeInOut', 'smooth', 'smoother', 'bezier']);
  MONO_FAM.forEach((f) => ['In', 'Out', 'InOut'].forEach((s) => MONO.add(f + s)));
  const springFn = (z) => {
    const wn = 14;
    return (t) => {
      if (z >= 1) return 1 - (1 + wn * t) * Math.exp(-wn * t);
      const wd = wn * Math.sqrt(1 - z * z);
      return 1 - Math.exp(-z * wn * t) * (Math.cos(wd * t) + (z / Math.sqrt(1 - z * z)) * Math.sin(wd * t));
    };
  };
  const cache = {};
  function makeCurve(sp) {
    const t = sp.t, key = t + '|' + sp.os + '|' + sp.z + '|' + (t === 'bezier' ? sp.b.join(',') : '');
    if (cache[key]) return cache[key];
    let fn;
    if (t === 'linear') fn = (x) => x;
    else if (t === 'ease') fn = bezierFn(0.25, 0.1, 0.25, 1);
    else if (t === 'easeIn') fn = bezierFn(0.42, 0, 1, 1);
    else if (t === 'easeOut') fn = bezierFn(0, 0, 0.58, 1);
    else if (t === 'easeInOut') fn = bezierFn(0.42, 0, 0.58, 1);
    else if (t === 'smooth') fn = (x) => x * x * (3 - 2 * x);
    else if (t === 'smoother') fn = (x) => x * x * x * (x * (x * 6 - 15) + 10);
    else if (t === 'spring') fn = springFn(sp.z);
    else if (t === 'bezier') fn = bezierFn(sp.b[0], sp.b[1], sp.b[2], sp.b[3]);
    else if (/^step\d*$/.test(t)) { const n = t === 'step' ? 2 : parseInt(t.slice(4), 10); fn = (x) => Math.min(1, Math.floor(x * n) / (n - 1)); }
    else {
      const m = /^([a-z]+)(InOut|In|Out)$/.exec(t), o = OUT[m[1]], os = sp.os;
      const out = (x) => o(x, os);
      fn = m[2] === 'Out' ? out : m[2] === 'In' ? (x) => 1 - out(1 - x) : (x) => (x < 0.5 ? (1 - out(1 - 2 * x)) / 2 : (1 + out(2 * x - 1)) / 2);
    }
    const f = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : fn(x));
    return (cache[key] = f);
  }
  function normEase(r, mono, d) {
    r = isO(r) ? r : {};
    let t = oneOf(r.t, CURVE_IDS, d); if (mono && !MONO.has(t)) t = d;
    const b = Array.isArray(r.b) && r.b.length === 4 ? r.b.map((v, i) => num(v, [0.4, 0, 0.2, 1][i], i % 2 ? (mono ? 0 : -1) : 0, i % 2 ? (mono ? 1 : 2) : 1)) : [0.4, 0, 0.2, 1];
    return { t, os: num(r.os, 1, 0, 4), z: num(r.z, 0.55, 0.05, 3), b };
  }
  function envFn(e) {
    const pk = clamp(e.pk, 0.05, 0.95), pw = e.pw, sp = (x) => Math.pow(Math.sin(clamp(x, 0, 1) * PI / 2), pw);
    if (e.t === 'bell') return (t) => (t < pk ? sp(t / pk) : sp((1 - t) / (1 - pk)));
    if (e.t === 'rise') return (t) => sp(t);
    if (e.t === 'fall') return (t) => sp(1 - t);
    return () => 1;
  }

  // ------------------------------------------------------------------ configuration
  const BLENDS = ['mix', 'max', 'min', 'mul', 'add', 'sub', 'screen', 'diff', 'xor', 'smooth'];
  const hex = (v, d) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d);
  const isHex = (s) => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s);
  const stopsOf = (v) => (Array.isArray(v) ? v.filter((q) => Array.isArray(q) && fin(q[0]) && isHex(q[1])).slice(0, 4).map((q) => [clamp(q[0], 0, 1), q[1].toLowerCase()]).sort((a, b) => a[0] - b[0]) : []);
  const curveOf = (v) => (Array.isArray(v) ? v.filter((q) => Array.isArray(q) && fin(q[0]) && fin(q[1])).slice(0, 4).map((q) => [clamp(q[0], 0, 1), clamp(q[1], 0, 1)]).sort((a, b) => a[0] - b[0]) : []);
  function normParam(P, v) {
    switch (P.t) {
      case 'f': return num(v, P.def, P.min, P.max);
      case 'b': return v === 1 || v === true ? 1 : v === 0 || v === false ? 0 : P.def;
      case 's': return P.opts.some((o) => o[0] === v) ? v : P.def;
      case 'pt': return Array.isArray(v) && v.length >= 2 ? [num(v[0], P.def[0], P.min, P.max), num(v[1], P.def[1], P.min, P.max)] : P.def.slice();
      case 'c': return hex(v, P.def);
      case 'gr': { const g = stopsOf(v); return g.length >= 2 ? g : stopsOf(P.def); }
      case 'cv': { const g = curveOf(v); return g.length >= 2 ? g : curveOf(P.def); }
      default: return P.def;
    }
  }
  function normLayer(r, i) {
    r = isO(r) ? r : {};
    const mod = MODS[r.m]; if (!mod) return null;
    const rp = isO(r.p) ? r.p : {}, p = {};
    mod.p.forEach((P) => { p[P.k] = normParam(P, rp[P.k]); });
    const w0 = num(r.win && r.win[0], 0, 0, 0.98), w1 = num(r.win && r.win[1], 1, 0.02, 1);
    const e = isO(r.env) ? r.env : {};
    const isMask = mod.kind === 'reveal';
    const hd = num(r.hd, 0, 0, 0.45), rpt = isMask ? 1 : Math.round(num(r.rp, 1, 1, 8));
    return {
      id: str(r.id, 'l' + i, 24), m: mod.id, name: str(r.name, mod.name, 40), on: r.on !== false,
      str: num(r.str, 1, 0, 3), tgt: oneOf(r.tgt, ['both', 'out', 'in', 'result'], mod.kind === 'color' ? 'result' : 'both'),
      o: num(r.o, 1, -3, 3), n: num(r.n, 1, -3, 3), bl: oneOf(r.bl, BLENDS, 'mix'),
      win: [Math.min(w0, w1 - 0.02), w1], shape: normEase(r.shape, false, 'linear'), rev: r.rev === true,
      env: { t: oneOf(e.t, ['none', 'bell', 'rise', 'fall'], isMask ? 'none' : mod.kind === 'color' ? 'bell' : 'bell'), pk: num(e.pk, 0.5, 0.05, 0.95), pw: num(e.pw, 1, 0.3, 4) },
      mk: isMask ? { inv: r.mk && r.mk.inv ? 1 : 0, off: num(r.mk && r.mk.off, 0, -1, 1), cont: num(r.mk && r.mk.cont, 1, 0.2, 6) } : null,
      ...(hd ? { hd } : null), ...(rpt > 1 ? { rp: rpt, pp: r.pp === true || r.pp === 1 ? 1 : 0 } : null),
      p,
    };
  }
  function normalize(raw) {
    if (!isO(raw)) return null;
    const d = isO(raw.dir) ? raw.dir : {};
    return {
      v: 1, on: raw.on === true, preset: str(raw.preset, '', 60), name: str(raw.name, 'Custom transition', 60),
      duration: Math.round(num(raw.duration, 1000, 200, 4000)), ease: normEase(raw.ease, true, 'cubicInOut'),
      dir: { m: oneOf(d.m, ['auto', 'left', 'right', 'up', 'down', 'custom'], 'auto'), ang: num(d.ang, 0, -360, 360), nav: oneOf(d.nav, ['mirror', 'same'], 'mirror') },
      seed: Math.round(num(raw.seed, 1, 0, 999)), edge: oneOf(raw.edge, ['clamp', 'mirror'], 'clamp'),
      quality: oneOf(raw.quality, ['auto', 'performance', 'balanced', 'high'], 'auto'), text: oneOf(raw.text, ['fade', 'rise', 'cut'], 'fade'),
      layers: (Array.isArray(raw.layers) ? raw.layers : []).slice(0, MAXL).map(normLayer).filter(Boolean),
    };
  }
  /**
   * A layer's own time (0..1) at global progress p: its start / end window, then hold (rest at both ends), then repeat (optionally
   * ping-pong), then reverse. Masks never repeat, so they always end fully revealed. The curve and the envelope are applied to this.
   */
  function layerTime(d, p) {
    let u = clamp((p - d.win[0]) / (d.win[1] - d.win[0]), 0, 1);
    if (d.hd) u = clamp((u - d.hd) / (1 - 2 * d.hd), 0, 1);
    if (d.rp > 1) { const v = u * d.rp, c = Math.min(Math.floor(v), d.rp - 1), f = v - c; u = d.pp && c % 2 ? 1 - f : f; }
    return d.rev ? 1 - u : u;
  }
  /** Fresh layer for a module with default parameters (used by the composer). */
  function newLayer(id, over) {
    const mod = MODS[id]; if (!mod) return null;
    const p = {}; mod.p.forEach((P) => { p[P.k] = Array.isArray(P.def) ? P.def.slice() : P.def; });
    return normLayer(Object.assign({ m: id, p, id: 'l' + Math.random().toString(36).slice(2, 7) }, over || {}), 0);
  }
  /** Column-major mat4 for a gradient (r, g, b, position per stop) or a curve (x, y per point); short lists repeat their last entry at 1. Cached per value. */
  const mats = new WeakMap();
  function matOf(P, v) {
    let m = mats.get(v); if (m) return m;
    m = new Float32Array(16); const n = v.length;
    for (let i = 0; i < 4; i++) {
      const q = v[Math.min(i, n - 1)], at = i < n ? q[0] : 1;
      if (P.t === 'gr') { const c = hexRgb(q[1]); m[i * 4] = c[0]; m[i * 4 + 1] = c[1]; m[i * 4 + 2] = c[2]; m[i * 4 + 3] = at; } else { m[i * 4] = at; m[i * 4 + 1] = q[1]; }
    }
    mats.set(v, m); return m;
  }
  const hexRgb = (h) => { const v = parseInt(h.slice(1), 16); return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };
  const lit = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));

  // prepared (compiled-ready) form of a config, cached per config object
  const preps = new WeakMap();
  function prepare(cfg) {
    let pr = preps.get(cfg); if (pr) return pr;
    const act = [];
    cfg.layers.forEach((l) => {
      if (!l.on || !MODS[l.m]) return;
      const mod = MODS[l.m];
      act.push({ def: l, mod, curve: makeCurve(l.shape), env: envFn(l.env), sel: mod.p.filter((P) => P.t === 's').map((P) => l.p[P.k]) });
    });
    const sig = act.map((x) => x.mod.id + ':' + x.def.bl + ':' + x.def.tgt + ':' + x.sel.join('/')).join(',');
    pr = { cfg, act, sig, ease: makeCurve(cfg.ease) };
    preps.set(cfg, pr);
    return pr;
  }
  /** Direction for the transition. axis = the carousel travel angle in CSS degrees, sign = +1 next / -1 previous. */
  function dirOf(cfg, axis, sign) {
    const d = cfg.dir; let v;
    if (d.m === 'left') v = [-1, 0]; else if (d.m === 'right') v = [1, 0]; else if (d.m === 'up') v = [0, 1]; else if (d.m === 'down') v = [0, -1];
    else if (d.m === 'custom') v = [Math.cos(d.ang * PI / 180), Math.sin(d.ang * PI / 180)];
    else { const r = (axis || 0) * PI / 180; v = [-Math.cos(r), Math.sin(r)]; }
    const mirror = d.nav === 'mirror';
    return { dir: mirror ? [v[0] * sign, v[1] * sign] : v, ds: mirror ? sign : 1 };
  }

  // ------------------------------------------------------------------ shader builder
  const QUALITY = { performance: { oct: 2, taps: 5, dpr: 1, max: 1400 }, balanced: { oct: 3, taps: 9, dpr: 1.5, max: 2000 }, high: { oct: 5, taps: 14, dpr: 2, max: 2800 } };
  function autoQuality(win) {
    try {
      const nav = (win && win.navigator) || {}, coarse = win && win.matchMedia && win.matchMedia('(pointer:coarse)').matches;
      if (coarse || (nav.hardwareConcurrency || 8) <= 4 || (nav.deviceMemory || 8) <= 4) return 'performance';
    } catch (e) { /* default below */ }
    return 'balanced';
  }
  const glT = (P) => (P.t === 'pt' ? 'vec2' : P.t === 'c' ? 'vec3' : P.t === 'gr' || P.t === 'cv' ? 'mat4' : 'float');
  const VERT = 'attribute vec2 aP;varying vec2 vUv;void main(){vUv=aP*.5+.5;gl_Position=vec4(aP,0.,1.);}';
  function buildShader(pr, q) {
    const act = pr.act, hasCx = act.some((x) => x.mod.kind === 'chan'), hasCh = hasCx || act.some((x) => x.mod.kind === 'chroma'), hasBl = act.some((x) => x.mod.kind === 'blur');
    const deps = { common: 1 }; act.forEach((x) => (x.mod.deps || []).forEach((d) => { deps[d] = 1; }));
    let fs = '#define Q_OCT ' + q.oct + '\n#define Q_TAPS ' + q.taps + '\n';
    ['common', 'noise', 'noise2', 'fields', 'fields2', 'cells', 'ramp'].forEach((k) => { if (deps[k] && HELP[k]) fs += HELP[k] + '\n'; });
    const seen = {}, un = [], dist = [], rev = [], pre = [], post = [];
    let ch = '', cx = '', bl = '', first = true;
    act.forEach((x, i) => {
      const m = x.mod;
      if (!seen[m.id]) { seen[m.id] = 1; fs += m.glsl + '\n'; }
      un.push('uniform float uL' + i + 'p,uL' + i + 'a,uL' + i + 'o,uL' + i + 'n;', 'uniform vec3 uL' + i + 'm;');
      const args = m.p.map((P) => {
        if (P.t === 's') return lit(x.def.p[P.k]);
        const nm = 'uL' + i + '_' + P.k; un.push('uniform ' + glT(P) + ' ' + nm + ';'); return nm;
      }).join(',');
      const tail = args ? ',' + args : '', P_ = 'uL' + i + 'p', A_ = 'uL' + i + 'a';
      if (m.kind === 'distort') dist.push('{vec2 d=' + m.id + '(uv,' + P_ + ',' + A_ + tail + ');dA+=d*uL' + i + 'o;dB+=d*uL' + i + 'n;}');
      else if (m.kind === 'chroma') ch += 'ch+=' + m.id + '(uv,' + P_ + ',' + A_ + tail + ');';
      else if (m.kind === 'chan') cx += m.id + '(uv,' + P_ + ',' + A_ + tail + ',xR,xG,xB);';
      else if (m.kind === 'blur') bl += '{vec3 b=' + m.id + '(uv,' + P_ + ',' + A_ + tail + ');bA+=b*uL' + i + 'o;bB+=b*uL' + i + 'n;}';
      else if (m.kind === 'reveal') {
        let r = m.id + '(uv,' + P_ + tail + ')'; r = 'mops(' + r + ',uL' + i + 'm)';
        const b = first ? 'mix' : x.def.bl; first = false;
        const e = b === 'mix' ? 'm=mix(m,r,' + A_ + ');' : b === 'max' ? 'm=mix(m,max(m,r),' + A_ + ');' : b === 'min' ? 'm=mix(m,min(m,r),' + A_ + ');' : b === 'mul' ? 'm=mix(m,m*r,' + A_ + ');'
          : b === 'add' ? 'm=clamp(m+r*' + A_ + ',0.,1.);' : b === 'sub' ? 'm=clamp(m-r*' + A_ + ',0.,1.);'
          : b === 'diff' ? 'm=mix(m,abs(m-r),' + A_ + ');' : b === 'xor' ? 'm=mix(m,m+r-2.*m*r,' + A_ + ');'
          : b === 'smooth' ? 'float h=clamp(.5+2.5*(r-m),0.,1.);m=mix(m,mix(m,r,h)+.2*h*(1.-h),' + A_ + ');'
          : 'm=mix(m,1.-(1.-m)*(1.-r),' + A_ + ');';
        rev.push('{float r=' + r + ';' + e + '}');
      } else if (m.kind === 'color') {
        const call = (v) => m.id + '(' + v + ',uv,' + P_ + ',' + A_ + ',m' + tail + ')', t = x.def.tgt;
        if (t === 'result') post.push('col=' + call('col') + ';');
        else { if (t !== 'in') pre.push('cA=' + call('cA') + ';'); if (t !== 'out') pre.push('cB=' + call('cB') + ';'); }
      }
    });
    const tapC = hasCx
      ? (u) => 'vec3(tap(t,cv,' + u + '+ch+gCR).r,tap(t,cv,' + u + '+gCG).g,tap(t,cv,' + u + '-ch+gCB).b)'
      : (u) => 'vec3(tap(t,cv,' + u + '+ch).r,tap(t,cv,' + u + ').g,tap(t,cv,' + u + '-ch).b)';
    const plain = hasCh ? tapC('u') : 'tap(t,cv,u).rgb';
    fs += un.join('\n') + '\n';
    if (hasCx) fs += 'vec2 gCR,gCG,gCB;\n';
    fs += hasBl
      ? 'vec3 smp(sampler2D t,vec4 cv,vec2 u,vec2 ch,vec3 bl){if(bl.z<.0005&&dot(bl.xy,bl.xy)<1e-9)return ' + plain + ';vec3 s=vec3(0.);for(int i=0;i<Q_TAPS;i++){float k=(float(i)+.5)/float(Q_TAPS);float an=float(i)*2.39996+uSeed;vec2 o=bl.xy*(k-.5)*2.+vec2(cos(an)/uAsp,sin(an))*sqrt(k)*bl.z;s+=' + (hasCh ? tapC('(u+o)') : 'tap(t,cv,u+o).rgb') + ';}return s/float(Q_TAPS);}\n'
      : 'vec3 smp(sampler2D t,vec4 cv,vec2 u,vec2 ch,vec3 bl){return ' + plain + ';}\n';
    fs += 'void main(){vec2 uv=vUv;vec2 dA=vec2(0.),dB=vec2(0.),ch=vec2(0.);vec3 bA=vec3(0.),bB=vec3(0.);\n' + dist.join('\n') + '\n' + ch + '\n' + (hasCx ? 'vec2 xR=vec2(0.),xG=vec2(0.),xB=vec2(0.);' + cx + 'gCR=xR;gCG=xG;gCB=xB;\n' : '') + bl + '\nfloat m=clamp(uP,0.,1.);\n' + rev.join('\n')
      + '\nm=clamp(m,0.,1.);\nvec3 cA=smp(uTA,uCA,uv+dA,ch,bA);vec3 cB=smp(uTB,uCB,uv+dB,ch,bB);\n' + pre.join('\n') + '\nvec3 col=mix(cA,cB,m);\n' + post.join('\n') + '\ngl_FragColor=vec4(clamp(col,0.,1.),1.);}\n';
    return fs;
  }

  // ------------------------------------------------------------------ renderer
  function createRenderer(canvas, opts) {
    opts = opts || {};
    const attrs = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: !!opts.keep, powerPreference: 'high-performance' };
    let gl = null;
    try { gl = (!opts.gl1 && canvas.getContext('webgl2', attrs)) || canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs); } catch (e) { gl = null; }
    if (!gl) return null;
    const gl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    const doc = canvas.ownerDocument || document;
    let q = QUALITY[opts.quality] || QUALITY.balanced, scale = 1, lost = false, last = null, error = '';
    const maxTex = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048, opts.maxTexture || 4096);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const progs = new Map(), images = new Map(), snaps = [null, null]; let snapIdx = 0;

    function compile(pr) {
      const key = pr.sig + '|' + q.oct + '|' + q.taps;
      let e = progs.get(key); if (e) return e;
      const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { error = gl.getShaderInfoLog(s) || 'shader error'; gl.deleteShader(s); return null; } return s; };
      const fsrc = buildShader(pr, q), vs = mk(gl.VERTEX_SHADER, VERT), fsh = mk(gl.FRAGMENT_SHADER, fsrc);
      if (!vs || !fsh) { e = { bad: true, src: fsrc }; progs.set(key, e); return e; }
      const prog = gl.createProgram(); gl.attachShader(prog, vs); gl.attachShader(prog, fsh); gl.bindAttribLocation(prog, 0, 'aP'); gl.linkProgram(prog);
      gl.deleteShader(vs); gl.deleteShader(fsh);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { error = gl.getProgramInfoLog(prog) || 'link error'; e = { bad: true, src: fsrc }; progs.set(key, e); return e; }
      e = { prog, loc: {}, src: fsrc }; progs.set(key, e);
      return e;
    }
    const U = (e, n) => (n in e.loc ? e.loc[n] : (e.loc[n] = gl.getUniformLocation(e.prog, n)));

    // ---- textures
    const placeholder = (s) => {
      const c = doc.createElement('canvas'); c.width = 64; c.height = 36; const x = c.getContext('2d');
      x.fillStyle = s.color || '#222'; x.fillRect(0, 0, 64, 36);
      const g = x.createRadialGradient(51, 4, 0, 51, 4, 28); g.addColorStop(0, /^#[0-9a-f]{6}$/i.test(s.accent || '') ? s.accent + '88' : 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(0, 0, 64, 36); return c;
    };
    const upload = (src, w, h) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      const pot = (v) => (v & (v - 1)) === 0, mip = gl2 || (pot(w) && pot(h));
      if (mip) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    function image(s) {
      const key = s.image ? s.image : 'c|' + s.color + '|' + s.accent;
      let h = images.get(key);
      if (h) { h.used = Date.now(); return h; }
      if (images.size >= (opts.maxImages || 12)) {
        let oldest = null; images.forEach((v) => { if (!v.pin && (!oldest || v.used < oldest.used)) oldest = v; });
        if (oldest) { gl.deleteTexture(oldest.tex); images.delete(oldest.key); }
      }
      const ph = placeholder(s);
      h = { key, state: s.image ? 'loading' : 'ready', tex: upload(ph, 64, 36), w: 64, h: 36, used: Date.now(), pin: 0 };
      images.set(key, h);
      if (s.image) {
        const img = new Image(); img.crossOrigin = 'anonymous'; img.decoding = 'async';
        img.onload = () => {
          if (lost || images.get(key) !== h) return;
          try {
            let src = img, w = img.naturalWidth, hh = img.naturalHeight;
            const k = Math.min(1, maxTex / Math.max(w, hh));
            if (k < 1) { const c = doc.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(hh * k)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); src = c; w = c.width; hh = c.height; }
            const t = upload(src, w, hh); gl.deleteTexture(h.tex); h.tex = t; h.w = w; h.h = hh; h.state = 'ready';
          } catch (err) { h.state = 'error'; }
          if (opts.onReady) opts.onReady(h);
        };
        img.onerror = () => { h.state = 'error'; if (opts.onReady) opts.onReady(h); };
        img.src = s.image;
      }
      return h;
    }
    function ensureSnap(i, w, h) {
      let s = snaps[i];
      if (s && s.w === w && s.h === h) return s;
      if (s) { gl.deleteTexture(s.tex); gl.deleteFramebuffer(s.fbo); }
      const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return (snaps[i] = { tex, fbo, w, h, snap: true, state: 'ready', key: 'snap' + i });
    }
    const cover = (h, f, asp) => {
      if (h.snap) return [1, 1, 0, 0];
      const ia = h.w / h.h; let sx = 1, sy = 1; if (asp > ia) sy = ia / asp; else sx = asp / ia;
      return [sx, sy, (1 - sx) * (f[0] - 0.5), (1 - sy) * (0.5 - f[1])];
    };

    function drawTo(fr, w, h) {
      const pr = prepare(fr.cfg), e = compile(pr); if (e.bad) return false;
      gl.useProgram(e.prog); gl.viewport(0, 0, w, h);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fr.a.tex); gl.uniform1i(U(e, 'uTA'), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fr.b.tex); gl.uniform1i(U(e, 'uTB'), 1);
      const asp = w / h, ca = cover(fr.a, fr.fa || [0.5, 0.5], asp), cb = cover(fr.b, fr.fb || [0.5, 0.5], asp);
      gl.uniform4f(U(e, 'uCA'), ca[0], ca[1], ca[2], ca[3]); gl.uniform4f(U(e, 'uCB'), cb[0], cb[1], cb[2], cb[3]);
      gl.uniform2f(U(e, 'uRes'), w, h); gl.uniform1f(U(e, 'uAsp'), asp); gl.uniform1f(U(e, 'uSeed'), fr.cfg.seed * 0.137);
      gl.uniform2f(U(e, 'uDir'), fr.dir[0], fr.dir[1]); gl.uniform1f(U(e, 'uDS'), fr.ds); gl.uniform1f(U(e, 'uP'), fr.p);
      gl.uniform1f(U(e, 'uEdge'), fr.cfg.edge === 'mirror' ? 1 : 0);
      pr.act.forEach((x, i) => {
        const d = x.def, t = layerTime(d, fr.p);
        gl.uniform1f(U(e, 'uL' + i + 'p'), x.curve(t)); gl.uniform1f(U(e, 'uL' + i + 'a'), d.str * x.env(t));
        gl.uniform1f(U(e, 'uL' + i + 'o'), d.o); gl.uniform1f(U(e, 'uL' + i + 'n'), d.n);
        const mk = d.mk; gl.uniform3f(U(e, 'uL' + i + 'm'), mk ? mk.inv : 0, mk ? mk.off : 0, mk ? mk.cont : 1);
        x.mod.p.forEach((P) => {
          if (P.t === 's') return;
          const v = d.p[P.k], loc = U(e, 'uL' + i + '_' + P.k);
          if (P.t === 'pt') gl.uniform2f(loc, v[0], v[1]); else if (P.t === 'c') { const c = hexRgb(v); gl.uniform3f(loc, c[0], c[1], c[2]); } else if (P.t === 'gr' || P.t === 'cv') gl.uniformMatrix4fv(loc, false, matOf(P, v)); else gl.uniform1f(loc, v);
        });
      });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    }
    function draw(fr) {
      if (lost) return false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const ok = drawTo(fr, canvas.width, canvas.height); if (ok) last = fr; return ok;
    }
    /** Copies the last drawn frame into a texture so an interrupted transition can continue from exactly what is on screen. */
    function snapshot() {
      if (!last || lost) return null;
      let i = snapIdx ^ 1; if (last.a === snaps[i]) i ^= 1; // never read and write the same texture
      const s = ensureSnap(i, canvas.width, canvas.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.fbo); const ok = drawTo(last, s.w, s.h); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!ok) return null; snapIdx = i; return s;
    }
    function resize(cssW, cssH, dpr, sc) {
      if (sc) scale = sc;
      let r = Math.min(dpr || 1, q.dpr) * scale; const big = Math.max(cssW, cssH) * r; if (big > q.max) r *= q.max / big;
      const w = Math.max(2, Math.round(cssW * r)), h = Math.max(2, Math.round(cssH * r));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; return true; }
      return false;
    }
    function prime(cfg) { const e = compile(prepare(cfg)); return !e.bad; }
    function dispose() {
      lost = true;
      progs.forEach((e) => { if (e.prog) gl.deleteProgram(e.prog); }); progs.clear();
      images.forEach((h) => gl.deleteTexture(h.tex)); images.clear();
      snaps.forEach((s) => { if (s) { gl.deleteTexture(s.tex); gl.deleteFramebuffer(s.fbo); } });
      try { const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) { /* ignore */ }
    }
    return {
      gl, canvas, image, draw, snapshot, resize, prime, dispose, cover,
      get error() { return error; }, set quality(v) { q = QUALITY[v] || q; }, get q() { return q; }, source: (cfg) => { const e = compile(prepare(cfg)); return e.src; },
      get scale() { return scale; },
    };
  }

  // ------------------------------------------------------------------ carousel controller
  const LIVE = new Set();
  const focalOf = (s) => {
    const m = typeof s.focal === 'string' ? s.focal.match(/(-?[\d.]+)%\s+(-?[\d.]+)%/) : null;
    return m ? [clamp(parseFloat(m[1]) / 100, 0, 1), clamp(parseFloat(m[2]) / 100, 0, 1)] : [0.5, 0.5];
  };
  const vis = (s) => clamp((s - 0.35) / 0.4, 0, 1);
  /**
   * o: { doc, win, count(), slide(k) -> {image,color,accent,focal}, card(k) -> element, axis() -> degrees, wake() }
   * The runtime calls frame(pos, moveDir, dragging) once per render and styles the two session cards from the returned state.
   */
  function controller(o) {
    let raw = null, cfg = null, pr = null, rend = null, canvas = null, dead = false, bad = '', sess = null, qkey = '', idle = 0;
    const st = { live: false, host: -1, other: -1 };
    let lastT = 0, acc = 0, cnt = 0, sizeAge = 0;
    const win = o.win || window;
    const n = () => o.count();

    function qualityName() { return cfg.quality === 'auto' ? autoQuality(win) : cfg.quality; }
    function ensure() {
      if (rend || dead) return !!rend;
      if (LIVE.size >= 6) { let k = 0; LIVE.forEach((c) => { if (c !== api && !c.busy() && LIVE.size - k >= 6) { c.release(); k++; } }); }
      canvas = o.doc.createElement('canvas'); canvas.className = 'mf-bg mf-gl'; canvas.setAttribute('aria-hidden', 'true');
      rend = createRenderer(canvas, { quality: (qkey = qualityName()), onReady: () => { if (o.wake) o.wake(); } });
      if (!rend) { dead = true; canvas = null; return false; }
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); end(); rend = null; });
      canvas.addEventListener('webglcontextrestored', () => { rend = null; canvas = null; if (o.wake) o.wake(); });
      LIVE.add(api); return true;
    }
    function release() { end(); if (rend) { rend.dispose(); rend = null; } canvas = null; LIVE.delete(api); }
    function end() {
      if (!sess) { st.live = false; return; }
      const host = o.card(sess.host), other = o.card(sess.other);
      if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
      [host, other].forEach((c) => { if (c) { c.classList.remove('mf-gl-in', 'mf-gl-out'); } });
      [sess.hc, sess.hi, sess.oc, sess.oi].forEach((e) => { if (e) { e.style.opacity = ''; e.style.transform = ''; } });
      sess = null; st.live = false; st.host = st.other = -1;
    }
    function warm(center) {
      if (!cfg || !cfg.on || dead || !ensure()) return;
      const cnt = n(); if (cnt < 2) return;
      for (let d = -1; d <= 2; d++) { const k = modn(center + d, cnt), s = o.slide(k); if (s) rend.image(s); }
      if (!bad) { try { if (!rend.prime(cfg)) bad = rend.error || 'compile'; } catch (e) { bad = String(e); } }
    }
    function configure(next) {
      if (next === raw) return;
      raw = next; const c = normalize(next);
      const was = cfg ? prepare(cfg).sig : '';
      cfg = c; pr = c ? prepare(c) : null; if (pr && pr.sig !== was) bad = '';
      if (!c || !c.on) { end(); return; }
      if (rend && qualityName() !== qkey) { qkey = qualityName(); rend.quality = qkey; }
      win.setTimeout(() => warm(o.center ? o.center() : 0), 350);
    }
    function startSession(base, q, dir, snapH) {
      const cnt = n(), A = modn(base, cnt), B = modn(base + 1, cnt), inB = dir > 0, inIdx = inB ? B : A, other = inB ? A : B;
      end();
      const host = o.card(inIdx), oth = o.card(other); if (!host || !oth) return null;
      canvas.style.cssText = ''; canvas.style.visibility = 'hidden'; host.insertBefore(canvas, host.firstChild);
      const s = {
        base, dir, host: inIdx, other, inB, o0: snapH ? (inB ? q : 1 - q) : 0, snap: snapH || null,
        hc: host.querySelector('.mf-copy'), hi: host.querySelector('.mf-index'), oc: oth.querySelector('.mf-copy'), oi: oth.querySelector('.mf-index'),
        w: 0, h: 0, armed: false, refined: false, sa: o.slide(other), sb: o.slide(inIdx),
      };
      s.fa = focalOf(s.sa || {}); s.fb = focalOf(s.sb || {});
      s.ha = rend.image(s.sa); s.hb = rend.image(s.sb); s.ha.pin++; s.hb.pin++;
      sess = s; sizeAge = 0; lastT = 0; acc = 0; cnt_ = 0;
      return s;
    }
    let cnt_ = 0;
    function unpin() { if (sess) { if (sess.ha) sess.ha.pin = Math.max(0, sess.ha.pin - 1); if (sess.hb) sess.hb.pin = Math.max(0, sess.hb.pin - 1); } }
    function frame(pos, moveDir, dragging) {
      st.live = false;
      if (!cfg || !cfg.on || dead || bad || n() < 2) { unpin(); end(); return st; }
      const base = Math.floor(pos + 1e-6), q = pos - base;
      if (q < 0.002 || q > 0.998) { unpin(); end(); if (idle++ > 2) idle = 0; warm(Math.round(pos)); return st; }
      if (!ensure()) { return st; }
      if (!bad) { try { if (!rend.prime(cfg)) bad = rend.error || 'compile'; } catch (e) { bad = String(e); } }
      if (bad) { if (win.console) win.console.warn('[MotionForge] GPU transition disabled:', bad); end(); return st; }
      let s = sess;
      if (s && s.base !== base) { unpin(); s = null; }
      const md = moveDir >= 0 ? 1 : -1;
      if (s && !dragging && md !== s.dir) {
        const snap = rend.snapshot(); unpin();
        s = snap ? startSession(base, q, md, snap) : startSession(base, q, md, null);
      } else if (!s) s = startSession(base, q, md, null);
      if (!s) return st;
      const now = win.performance ? win.performance.now() : Date.now();
      if (lastT && now - lastT < 120) { acc += now - lastT; cnt_++; if (cnt_ >= 18) { if (acc / cnt_ > 30 && rend.scale > 0.55) { rend.resize(s.w, s.h, win.devicePixelRatio || 1, rend.scale * 0.8); } acc = 0; cnt_ = 0; } }
      lastT = now;
      if (!s.w) { const z = o.size ? o.size() : [canvas.clientWidth, canvas.clientHeight]; s.w = z[0]; s.h = z[1]; if (s.w < 2 || s.h < 2) { s.w = 0; return st; } rend.resize(s.w, s.h, win.devicePixelRatio || 1); }
      if (!s.refined || ++sizeAge > 90) {
        // card styles with a framed image (frame, polaroid) inset the picture: match the real image box once it has layout
        sizeAge = 0; const hostEl = o.card(s.host), b = hostEl && hostEl.querySelector('.mf-bg:not(.mf-gl)');
        if (b && b.offsetWidth > 1 && b.offsetHeight > 1) {
          s.refined = true;
          if (b.offsetWidth !== s.w || b.offsetHeight !== s.h || b.offsetLeft || b.offsetTop) {
            const cs = win.getComputedStyle(b);
            canvas.style.left = b.offsetLeft + 'px'; canvas.style.top = b.offsetTop + 'px'; canvas.style.width = b.offsetWidth + 'px'; canvas.style.height = b.offsetHeight + 'px'; canvas.style.borderRadius = cs.borderRadius;
            s.w = b.offsetWidth; s.h = b.offsetHeight; rend.resize(s.w, s.h, win.devicePixelRatio || 1);
          }
        }
      }
      const sIn = s.inB ? q : 1 - q, p = clamp((sIn - s.o0) / Math.max(1 - s.o0, 1e-3), 0, 1);
      const d = dirOf(cfg, o.axis ? o.axis() : 0, s.dir);
      const ok = rend.draw({ cfg, a: s.snap || s.ha, b: s.hb, fa: s.fa, fb: s.fb, p, dir: d.dir, ds: d.ds });
      if (!ok) { bad = rend.error || 'draw'; end(); return st; }
      if (!s.armed) {
        s.armed = true; canvas.style.visibility = '';
        const hostEl = o.card(s.host), othEl = o.card(s.other);
        if (hostEl) hostEl.classList.add('mf-gl-in'); if (othEl) othEl.classList.add('mf-gl-out');
      }
      // text: opacity follows each card's share of the frame, so it is direction-independent and reversal-safe
      const shHost = s.inB ? q : 1 - q, shOther = 1 - shHost, tm = cfg.text;
      const tx = (sh) => (tm === 'cut' ? (sh > 0.5 ? 1 : 0) : vis(sh));
      const set = (e, v) => { if (!e) return; e.style.opacity = v >= 0.999 ? '' : String(Math.round(v * 1000) / 1000); };
      const rise = (e, v) => { if (e && tm === 'rise') e.style.transform = v >= 0.999 ? '' : 'translate3d(0,' + Math.round((1 - v) * 16) + 'px,0)'; };
      const vh = tx(shHost), vo = tx(shOther);
      set(s.hc, vh); set(s.hi, vh); set(s.oc, vo); set(s.oi, vo); rise(s.hc, vh); rise(s.oc, vo);
      st.live = true; st.host = s.host; st.other = s.other; st.p = p;
      return st;
    }
    function destroy() { unpin(); release(); cfg = null; raw = null; }
    const api = {
      configure, frame, warm, end, destroy, release, state: st,
      on: () => !!(cfg && cfg.on && !dead && !bad), busy: () => !!sess,
      duration: () => (cfg ? cfg.duration : 1000), ease: (x) => (pr ? pr.ease(x) : x), config: () => cfg, error: () => bad,
    };
    return api;
  }

  /** Static check used by the editor and tests: compiles a config in a scratch context and reports the GLSL log. */
  function lint(cfg, doc, gl1) {
    const c = (doc || document).createElement('canvas'); c.width = c.height = 8;
    const r = createRenderer(c, { quality: 'balanced', gl1: !!gl1 }); if (!r) return { ok: false, error: 'WebGL unavailable' };
    const ok = r.prime(cfg), res = { ok, error: ok ? '' : r.error, source: r.source(cfg) }; r.dispose(); return res;
  }
  return {
    version: 1, MODS, MAXL, CURVE_IDS, MONO, BLENDS, QUALITY, makeCurve, layerTime, normalize, normEase, newLayer, prepare, dirOf, buildShader, createRenderer, controller, lint, autoQuality, focalOf, hexRgb,
  };
}
export default mfTxFactory;
