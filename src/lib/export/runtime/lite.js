/*
 * MotionForge lightweight carousel runtime — framework-free, zero dependencies.
 *
 * This file is the single source for the Tier 1–3 exports. Lines between `//#if <expr>` and `//#endif`
 * are feature blocks: the export compiler keeps a block only when your slider actually uses the feature,
 * so the code you download contains nothing you do not need. (Tier 4/5 projects use the full engine.)
 *
 * Design notes
 *  - One continuous position (`pos`, a fractional slide index) drives every card. Geometry is a pure function of it.
 *  - Frames are scheduled only while something moves. Idle = zero requestAnimationFrame callbacks.
 *  - Simple one-slide moves are handed to the Web Animations API (compositor-driven); everything else is a JS tween/spring.
 *  - Measurements are cached and refreshed only on resize / responsive changes. The frame loop never reads layout.
 *  - init / update / refresh / destroy are safe to call repeatedly; destroy releases every listener, observer, timer and frame.
 */
const instances = new WeakMap();
const FEATURES = /*@features*/ {};
const noop = () => {};
const inertApi = () => ({ update: noop, refresh: noop, resize: noop, goTo: noop, go: noop, setPlaying: noop, getIndex: () => 0, destroy: noop });

// ---------------------------------------------------------------- configuration
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const fin = (v) => typeof v === 'number' && v - v === 0;
const num = (v, d, lo, hi) => (fin(v) ? Math.min(hi, Math.max(lo, v)) : d);
const flag = (v, d) => (typeof v === 'boolean' ? v : d);
const pick = (v, list, d) => (list.indexOf(v) >= 0 ? v : d);
const text = (v, d) => (typeof v === 'string' ? v : d);

/** Any partial or hand-written config becomes a complete, in-range one. Unsupported layouts/motions fall back safely. */
function normalizeConfig(raw) {
  const c = isObj(raw) ? raw : {};
  const fx = isObj(c.fx) ? c.fx : {}, nav = isObj(c.nav) ? c.nav : {}, look = isObj(c.look) ? c.look : {};
  const layers = isObj(c.layers) ? c.layers : {}, rs = isObj(c.responsive) ? c.responsive : {}, rm = isObj(rs.mobile) ? rs.mobile : {};
  const slides = (Array.isArray(c.slides) ? c.slides : []).filter(isObj).map((s) => ({
    title: text(s.title, ''), eyebrow: text(s.eyebrow, ''), body: text(s.body, ''), cta: text(s.cta, ''), href: text(s.href, '#'),
    image: text(s.image, ''), color: text(s.color, '#2a3640'), accent: text(s.accent, '#69daba'), focal: text(s.focal, '50% 50%'),
    align: pick(s.align, ['', 'start', 'center', 'end'], ''), valign: pick(s.valign, ['', 'top', 'center', 'end'], ''),
  }));
  const layout = pick(c.layout, FEATURES.layouts, FEATURES.layouts[0]);
  return {
    name: text(c.name, 'Carousel'), layout, motion: pick(c.motion, FEATURES.motions, 'slide'), motionOut: pick(c.motionOut, FEATURES.motions.concat(['']), ''),
    ease: c.ease === null ? null : Array.isArray(c.ease) && c.ease.length === 4 ? c.ease.map((v, i) => num(v, [0.22, 0.75, 0.25, 1][i], i % 2 ? -1 : 0, i % 2 ? 2 : 1)) : [0.22, 0.75, 0.25, 1],
    duration: num(c.duration, 900, 250, 2400), interval: num(c.interval, 3600, 1200, 8000), gap: num(c.gap, 20, 0, 48), visible: Math.round(num(c.visible, 1, 1, 5)),
    angle: num(c.angle, layout === 'vertical' ? 90 : 0, -360, 360), loop: flag(c.loop, true), seamlessLoop: flag(c.seamlessLoop, true), autoplay: flag(c.autoplay, false),
    active: Math.round(num(c.active, 0, 0, Math.max(0, slides.length - 1))),
    fx: {
      intensity: num(fx.intensity, 100, 0, 200), depth: num(fx.depth, 100, 0, 200), blur: num(fx.blur, 12, 0, 30), delay: num(fx.delay, 0, 0, 1000),
      origin: pick(fx.origin, ['center', 'top', 'bottom', 'left', 'right'], 'center'), spring: flag(fx.spring, false),
      stiffness: num(fx.stiffness, 170, 40, 600), damping: num(fx.damping, 18, 4, 60), momentum: flag(fx.momentum, true), inertia: num(fx.inertia, 50, 0, 100),
    },
    nav: {
      arrows: flag(nav.arrows, true), pagination: pick(nav.pagination, ['dots', 'fraction', 'none'], 'dots'), progress: flag(nav.progress, false), thumbs: flag(nav.thumbs, false),
      position: pick(nav.position, ['bottom', 'center', 'sides'], 'bottom'), arrowStyle: pick(nav.arrowStyle, ['round', 'square', 'minimal'], 'round'),
      paginationStyle: pick(nav.paginationStyle, ['bar', 'dot', 'line'], 'bar'), keyboard: flag(nav.keyboard, true), drag: flag(nav.drag, true), touch: flag(nav.touch, true),
      wheel: flag(nav.wheel, false), wheelMode: pick(nav.wheelMode, ['swipe', 'scroll'], 'swipe'), invert: flag(nav.invert, false), sensitivity: num(nav.sensitivity, 100, 40, 250),
      pauseOnHover: flag(nav.pauseOnHover, true),
    },
    look: { cardW: num(look.cardW, 72, 30, 100), cardH: num(look.cardH, 88, 40, 100), align: pick(look.align, ['start', 'center', 'end'], 'start'), valign: pick(look.valign, ['top', 'center', 'end'], 'end'), cardBackground: text(look.cardBackground, ''), stage: text(look.stage, '#222d34'), text: text(look.text, '#f6f5ef'), cardStyle: pick(look.cardStyle, ['classic', 'frame', 'polaroid', 'glass', 'glow'], 'classic'), font: pick(look.font, ['sans', 'serif', 'mono'], 'sans'), sheen: flag(look.sheen, false), border: flag(look.border, false), grain: num(look.grain, 0, 0, 100), reflect: num(look.reflect, 0, 0, 100) },
    layers: { image: flag(layers.image, true), overlay: flag(layers.overlay, true), eyebrow: flag(layers.eyebrow, true), title: flag(layers.title, true), body: flag(layers.body, true), cta: flag(layers.cta, true), index: flag(layers.index, true) },
    responsive: { on: flag(rs.on, false), breakpoint: num(rs.breakpoint, 560, 320, 900), mobile: { layout: pick(rm.layout, FEATURES.layouts.concat(['']), ''), visible: Math.round(num(rm.visible, 0, 0, 5)), gap: num(rm.gap, -1, -1, 48), intensity: num(rm.intensity, 100, 0, 200), arrows: flag(rm.arrows, true) } },
    //#if gltx
    tx: isObj(c.tx) ? c.tx : null,
    //#endif
    slides,
  };
}

/** Reports the first thing a later update() asks for that this build was not compiled to do. */
function unsupported(raw) {
  if (!isObj(raw)) return '';
  if (raw.layout !== undefined && FEATURES.layouts.indexOf(raw.layout) < 0) return 'layout "' + raw.layout + '"';
  if (raw.motion !== undefined && FEATURES.motions.indexOf(raw.motion) < 0) return 'motion "' + raw.motion + '"';
  const nav = isObj(raw.nav) ? raw.nav : {}, fx = isObj(raw.fx) ? raw.fx : {};
  if ((nav.drag || nav.touch) && !FEATURES.pointer) return 'drag / swipe';
  if (nav.wheel && !FEATURES.wheel) return 'wheel input';
  if (nav.keyboard && !FEATURES.keyboard) return 'keyboard navigation';
  if (raw.autoplay && !FEATURES.autoplay) return 'autoplay';
  if (fx.spring && !FEATURES.spring) return 'spring physics';
  return '';
}

// ---------------------------------------------------------------- public entry point
function createCarousel(root, config, hooks) {
  if (!root || !root.ownerDocument) return inertApi();
  const existing = instances.get(root); // idempotent: mounting twice never stacks listeners
  if (existing) { if (config) existing.update(config); return existing; }
  let api;
  try { api = createEngine(root, config, hooks || {}); }
  catch (error) {
    if (typeof console !== 'undefined') console.error('[MotionForge] The carousel could not start.', error);
    try { root.textContent = ''; } catch (_) { /* nothing left to clean */ }
    return inertApi();
  }
  const destroyEngine = api.destroy;
  api.destroy = () => { instances.delete(root); destroyEngine(); };
  instances.set(root, api);
  return api;
}

function createEngine(root, initial, hooks) {
  const doc = root.ownerDocument, win = doc.defaultView || window;
  const PI = Math.PI, RAD = PI / 180;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mod = (v, m) => ((v % m) + m) % m;
  const r2 = (v) => Math.round(v * 100) / 100;
  const pad = (v) => (v < 10 ? '0' : '') + v;
  const el = (tag, cls, content) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (content != null) e.textContent = content; return e; };
  const clock = () => (win.performance || performance).now();

  // ---------- easing ----------
  const bezier = (x1, y1, x2, y2) => {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const sx = (t) => ((ax * t + bx) * t + cx) * t, sy = (t) => ((ay * t + by) * t + cy) * t, dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
    return (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      let t = x;
      for (let i = 0; i < 8; i++) { const e = sx(t) - x; if (Math.abs(e) < 1e-5) return sy(t); const d = dx(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
      let lo = 0, hi = 1; t = x;
      for (let i = 0; i < 24; i++) { const e = sx(t); if (Math.abs(e - x) < 1e-5) break; if (x > e) lo = t; else hi = t; t = (lo + hi) / 2; }
      return sy(t);
    };
  };
  const makeEase = (c) => (c.ease ? bezier(c.ease[0], c.ease[1], c.ease[2], c.ease[3]) : (t) => t);
  //#if waapi
  const easeCss = (c) => (c.ease ? 'cubic-bezier(' + c.ease.join(',') + ')' : 'linear');
  //#endif

  //#if gltx
  // ---------- GPU transitions (optional: active only when the project carries `tx` and the transition kit is present) ----------
  const TXK = hooks.tx || (typeof mfTx !== 'undefined' ? mfTx : null);
  let TXC = null, TXS = null, TXcur = -1;
  const txOn = () => !!(TXC && TXC.on() && isPaged());
  const txDrag = () => {
    let d = false;
    //#if pointer
    d = d || dragging;
    //#endif
    //#if wheel
    d = d || scrubbing;
    //#endif
    return d;
  };
  const txSetup = () => {
    if (!TXK) return;
    if (cfg.tx && cfg.tx.on) {
      if (!TXC) TXC = TXK.controller({ doc, win, count: () => n, slide: (k) => slides[k], card: (k) => (cards[k] ? cards[k].el : null), axis: () => eff.angle || 0, center: () => Math.round(pos), size: () => [W, H], wake: () => { dirty = true; wake(); } });
      TXC.configure(cfg.tx);
    } else if (TXC) { TXC.end(); TXC.configure(null); }
  };
  const txPaged = (d, S) => {
    const a = Math.abs(d); S.w = W; S.h = H; S.ox = originCss();
    if (TXS && TXS.live) { if (TXcur === TXS.host) S.zi = 20; else if (TXcur === TXS.other) S.zi = 30; else S.o = 0; return; }
    if (a >= 1) { S.o = 0; return; }
    const inn = d * moveDir >= 0; S.zi = inn ? 30 : 20; S.o = inn ? 1 - a : 1;
  };
  //#endif
  // ---------- state ----------
  let cfg = normalizeConfig(initial), eff = cfg, slides = cfg.slides, n = slides.length, ease = makeEase(cfg);
  let W = 0, H = 0, destroyed = false, reduce = false, inView = true, hidden = !!doc.hidden;
  let pos = clamp(cfg.active, 0, Math.max(0, n - 1)), target = pos, vel = 0, moveDir = 1;
  let tween = null, springOn = false;
  //#if spring
  let springStart = 0;
  //#endif
  let raf = 0, last = 0, running = false, dirty = true;
  let cards = [], lastCur = -1, geo = { pitch: 300, u: 10, f: 1 }, effSig = '', compact = false;
  let nav = { dots: [], frac: null, prev: null, next: null, play: null };
  //#if autoplay
  let playing = cfg.autoplay, autoTimer = 0, autoGen = 0, autoLeft = cfg.interval, autoSince = 0, hovered = false, focused = false;
  //#endif
  //#if pointer
  let dragging = false, pointer = null, suppressClick = false;
  //#endif
  //#if wheel
  let scrubbing = false, wheelTimer = 0, wheelStart = 0, lastWheel = 0;
  //#endif
  //#if pointer || wheel
  // Velocity samples live in a small ring buffer: nothing is allocated while the pointer moves.
  const RING = 32, ringT = new Float64Array(RING), ringP = new Float64Array(RING);
  let ringHead = 0, ringCount = 0;
  const ringReset = () => { ringHead = 0; ringCount = 0; };
  const ringPush = (t, p) => {
    if (ringCount === RING) ringCount--;
    ringT[(ringHead + ringCount) % RING] = t; ringP[(ringHead + ringCount) % RING] = p; ringCount++;
    while (ringCount > 2 && t - ringT[ringHead] > 120) { ringHead = (ringHead + 1) % RING; ringCount--; }
  };
  const ringVelocity = () => {
    if (ringCount < 2) return 0;
    const a = ringHead, b = (ringHead + ringCount - 1) % RING;
    return (ringP[b] - ringP[a]) / Math.max(0.016, (ringT[b] - ringT[a]) / 1000);
  };
  //#endif
  //#if waapi
  let cssRun = null; // the in-flight Web Animations move: { anims, from, to, delay, dur }
  const canAnimate = typeof (doc.createElement('div').animate) === 'function';
  //#endif

  // ---------- DOM skeleton ----------
  root.classList.add('mf-root');
  root.textContent = '';
  //#if keyboard
  root.tabIndex = 0;
  //#endif
  root.setAttribute('role', 'region');
  root.setAttribute('aria-roledescription', 'carousel');
  const viewport = el('div', 'mf-viewport'), stage = el('div', 'mf-stage');
  viewport.appendChild(stage); root.appendChild(viewport);
  const navEl = el('div', 'mf-nav'); navEl.setAttribute('role', 'group'); navEl.setAttribute('aria-label', 'Carousel controls'); root.appendChild(navEl);
  //#if progress
  const progEl = el('div', 'mf-progress'), progFill = el('i'); progEl.appendChild(progFill); root.appendChild(progEl);
  let progAnim = null;
  //#endif
  const live = el('div', 'mf-live'); live.setAttribute('aria-live', 'polite'); live.setAttribute('aria-atomic', 'true'); root.appendChild(live);

  // ---------- helpers on config ----------
  const isPaged = () => { const l = eff.layout; return l === 'standard' || l === 'hero' || l === 'vertical'; };
  const isCyc = () => cfg.loop && cfg.seamlessLoop;
  const loopOK = () => cfg.loop;
  const angRad = () => (eff.angle || 0) * RAD;
  const wrapD = (d) => (isCyc() && n > 1 ? (eff.layout === 'deck' ? mod(d + 1.2, n) - 1.2 : mod(d + n / 2, n) - n / 2) : d);
  const cur = () => (n ? mod(Math.round(pos), n) : 0);
  const tIdx = () => (n ? mod(Math.round(target), n) : 0);
  //#if spring
  const useSpring = () => !!eff.fx.spring || (isPaged() && eff.motion === 'elastic');
  //#else
  const useSpring = () => false;
  //#endif
  const mouseOn = () => eff.nav.drag;
  const touchOn = () => eff.nav.touch;
  const motionIs = (id) => eff.motion === id || eff.motionOut === id;

  /** Applies the mobile overrides when the container is narrower than the breakpoint. Returns true when the effective config changed. */
  const resolve = () => {
    let e = cfg;
    //#if responsive
    const r = cfg.responsive;
    if (r.on && W > 0 && W < r.breakpoint) {
      const m = r.mobile;
      e = Object.assign({}, cfg, {
        layout: m.layout || cfg.layout, visible: m.visible || cfg.visible, gap: m.gap >= 0 ? m.gap : cfg.gap,
        fx: Object.assign({}, cfg.fx, { intensity: cfg.fx.intensity * m.intensity / 100 }),
        nav: Object.assign({}, cfg.nav, { arrows: m.arrows === false ? false : cfg.nav.arrows }),
      });
    }
    //#endif
    eff = e;
    const sig = e.layout + '|' + e.visible + '|' + e.gap + '|' + e.fx.intensity + '|' + e.nav.arrows;
    const changed = sig !== effSig; effSig = sig; return changed;
  };

  // ---------- static look: classes on the root. Colours, radii and shadows live in the stylesheet. ----------
  const isLight = (hex) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return false;
    const v = parseInt(m[1], 16);
    return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255 > 0.62;
  };
  const rootClasses = [];
  const applyStatic = () => {
    const L = eff.look;
    rootClasses.forEach((c) => root.classList.remove(c)); rootClasses.length = 0;
    rootClasses.push('mf-f-' + L.font, 'mf-cs-' + L.cardStyle, 'mf-l-' + eff.layout);
    if (L.sheen) rootClasses.push('has-sheen');
    if (L.border) rootClasses.push('has-border');
    if (L.reflect > 0) rootClasses.push('has-reflect');
    if (L.grain > 0) rootClasses.push('has-grain');
    if (isLight(L.stage) || !isLight(L.text)) rootClasses.push('mf-light');
    if (mouseOn()) rootClasses.push('mf-drag');
    if (compact) rootClasses.push('mf-compact');
    rootClasses.forEach((c) => root.classList.add(c));
    root.setAttribute('aria-label', cfg.name);
    // Let the browser keep its own scrolling when touch swiping is switched off.
    root.style.touchAction = touchOn() ? (isPaged() && Math.abs(Math.sin(angRad())) > 0.7 ? 'pan-x' : 'pan-y') : 'auto';
    viewport.style.perspective = (motionIs('flip') || motionIs('depthpush') ? 1400 : 1200) + 'px';
    ease = makeEase(cfg);
  };

  // ---------- cards ----------
  const slideBg = (s) => (s.image ? 'url(' + JSON.stringify(s.image) + ')' : 'radial-gradient(ellipse at 80% 12%,' + s.accent + '55,transparent 43%)');
  const mkCard = (k) => {
    const s = slides[k], L = cfg.look;
    const e = el('article', 'mf-card');
    e.setAttribute('role', 'group'); e.setAttribute('aria-roledescription', 'slide'); e.setAttribute('aria-label', (k + 1) + ' of ' + n);
    const bg = el('div', 'mf-bg');
    bg.style.backgroundColor = s.color; bg.style.backgroundPosition = s.focal;
    //#if l_image
    if (!s.image) bg.style.backgroundImage = L.cardBackground || slideBg(s);
    //#endif
    e.appendChild(bg);
    //#if l_overlay
    e.appendChild(el('div', 'mf-shade'));
    //#endif
    let copy = null, link = null;
    //#if l_copy
    copy = el('div', 'mf-copy');
    //#if l_eyebrow
    const eb = el('div', 'mf-eyebrow'); eb.appendChild(el('i')); eb.appendChild(doc.createTextNode(s.eyebrow)); copy.appendChild(eb);
    //#endif
    //#if l_title
    copy.appendChild(el('h2', '', s.title));
    //#endif
    //#if l_body
    copy.appendChild(el('p', '', s.body));
    //#endif
    //#if l_cta
    link = el('a', 'mf-cta'); link.textContent = s.cta + ' ↗'; link.href = s.href; copy.appendChild(link);
    //#endif
    e.appendChild(copy);
    //#endif
    //#if l_index
    const idx = el('span', 'mf-index', pad(k + 1)); idx.appendChild(el('i', '', ' / ' + pad(n))); e.appendChild(idx);
    //#endif
    e.dataset.a = s.align || L.align; e.dataset.v = s.valign || L.valign;
    if (s.image) e.dataset.img = '1';
    const onClick = () => onCardClick(k);
    e.addEventListener('click', onClick);
    stage.appendChild(e);
    return { el: e, bg, copy, link, k, st: {}, bst: {}, cst: {}, vis: undefined, img: false, act: false, tab: 99, onClick };
  };
  const buildCards = () => {
    cards.forEach((c) => c.el.removeEventListener('click', c.onClick));
    //#if gltx
    if (TXC) TXC.end();
    //#endif
    stage.textContent = ''; cards = [];
    for (let k = 0; k < n; k++) cards.push(mkCard(k));
    lastCur = -1;
  };
  //#if images
  const warmed = {};
  /** Decodes upcoming images ahead of time so a card never pops in (or stutters) when it first slides into view. */
  const warm = (k) => {
    k = mod(k, n);
    const url = slides[k] && slides[k].image;
    if (!url || warmed[url] || !win.Image) return;
    warmed[url] = 1;
    const img = new win.Image(); img.decoding = 'async'; img.src = url;
    if (img.decode) img.decode().catch(noop);
  };
  const warmAround = () => { const c = Math.round(target); for (let i = -2; i <= 2; i++) warm(c + i); };
  //#endif

  // ---------- navigation ui ----------
  const buildNav = () => {
    nav.dots.forEach((b) => b.removeEventListener('click', b.__mf));
    navEl.textContent = ''; nav = { dots: [], frac: null, prev: null, next: null, play: null };
    const nv = eff.nav;
    //#if progress
    progEl.style.display = nv.progress && n > 1 ? '' : 'none';
    //#endif
    if (n < 2) return;
    //#if arrows
    const vertical = isPaged() && Math.abs(Math.sin(angRad())) > 0.7;
    //#endif
    navEl.dataset.pos = nv.position; navEl.dataset.arrowStyle = nv.arrowStyle; navEl.dataset.paginationStyle = nv.paginationStyle;
    const bar = el('div', 'mf-bar'), left = el('div', 'mf-left'), right = el('div', 'mf-arrows');
    const dot = (b, i) => { b.type = 'button'; b.setAttribute('aria-label', 'Go to slide ' + (i + 1)); b.__mf = (ev) => { ev.stopPropagation(); goTo(i); }; b.addEventListener('click', b.__mf); nav.dots.push(b); };
    //#if thumbs
    if (nv.thumbs) {
      const t = el('div', 'mf-thumbs');
      slides.forEach((s, i) => {
        const b = el('button', 'mf-thumb'); dot(b, i);
        b.style.backgroundColor = s.color; b.style.backgroundImage = slideBg(s); b.style.backgroundSize = 'cover'; b.style.backgroundPosition = s.focal;
        t.appendChild(b);
      });
      left.appendChild(t);
    } else
    //#endif
    //#if dots
    if (nv.pagination === 'dots') {
      const d = el('div', 'mf-dots');
      slides.forEach((s, i) => { const b = el('button', 'mf-dot'); dot(b, i); d.appendChild(b); });
      left.appendChild(d);
    } else
    //#endif
    //#if fraction
    if (nv.pagination === 'fraction') { nav.frac = el('span', 'mf-frac'); left.appendChild(nav.frac); } else
    //#endif
    { /* no pagination */ }
    //#if autoplay
    if (cfg.autoplay) {
      const pb = el('button', 'mf-btn mf-play'); pb.type = 'button';
      pb.__mf = (ev) => { ev.stopPropagation(); setPlaying(!playing, true); }; pb.addEventListener('click', pb.__mf);
      right.appendChild(pb); nav.play = pb;
    }
    //#endif
    //#if arrows
    if (nv.arrows) {
      const pv = el('button', 'mf-btn mf-arrow'), nx = el('button', 'mf-btn mf-arrow');
      pv.type = nx.type = 'button'; pv.setAttribute('aria-label', 'Previous slide'); nx.setAttribute('aria-label', 'Next slide');
      pv.textContent = vertical ? '↑' : '←'; nx.textContent = vertical ? '↓' : '→';
      pv.__mf = (ev) => { ev.stopPropagation(); step(-1, 'user'); }; nx.__mf = (ev) => { ev.stopPropagation(); step(1, 'user'); };
      pv.addEventListener('click', pv.__mf); nx.addEventListener('click', nx.__mf);
      nav.prev = pv; nav.next = nx;
      if (nv.position === 'sides') { const sd = el('div', 'mf-arrows mf-sides'); sd.append(pv, nx); navEl.appendChild(sd); }
      else right.append(pv, nx);
    }
    //#endif
    bar.append(left, right); navEl.appendChild(bar);
    updateNav();
  };
  const updateNav = () => {
    const c = cur(), s = slides[c];
    //#if accent
    if (s) root.style.setProperty('--mf-accent', s.accent);
    //#endif
    nav.dots.forEach((b, i) => b.setAttribute('aria-current', i === c ? 'true' : 'false'));
    if (nav.frac) nav.frac.textContent = pad(c + 1) + ' / ' + pad(n);
    //#if arrows
    if (nav.prev) { const t = tIdx(); nav.prev.disabled = !loopOK() && t <= 0; nav.next.disabled = !loopOK() && t >= n - 1; }
    //#endif
    //#if autoplay
    if (nav.play) { nav.play.textContent = playing ? 'Pause' : 'Play'; nav.play.setAttribute('aria-label', playing ? 'Pause autoplay' : 'Start autoplay'); }
    live.setAttribute('aria-live', playing ? 'off' : 'polite');
    //#endif
    if (c !== lastCur) { if (lastCur !== -1) live.textContent = 'Slide ' + (c + 1) + ' of ' + n; lastCur = c; }
  };

  // ---------- geometry (measured once per resize, never inside the frame loop) ----------
  const prep = () => {
    if (!W || !H) return;
    const l = eff.layout, gp = eff.gap, cwP = eff.look.cardW / 100, f = clamp(W / 800, 0.55, 1.6);
    let u = W / 100, pitch = W;
    //#if paged
    const ux = Math.cos(angRad()), uy = Math.sin(angRad());
    if (isPaged()) pitch = Math.max(80, Math.abs(ux) * W + Math.abs(uy) * H); else
    //#endif
    //#if layout_multi
    if (l === 'multi') { const v = clamp(Math.round(eff.visible), 2, 5), cw = (W - gp * (v - 1)) / v; u = cw / 100; pitch = cw + gp; } else
    //#endif
    //#if layout_centered
    if (l === 'centered') { const cw = W * cwP; u = cw / 100; pitch = cw + gp; } else
    //#endif
    //#if layout_coverflow
    if (l === 'coverflow') { const cw = W * cwP; u = cw / 100; pitch = cw * 0.3 * (1 + Math.max(0, gp - 20) / 16); } else
    //#endif
    //#if layout_stack
    if (l === 'stack') { const cw = W * cwP; u = cw / 100; pitch = W * 0.3; } else
    //#endif
    //#if layout_spotlight
    if (l === 'spotlight') { const cw = W * cwP; u = cw / 100; pitch = cw * 0.58; } else
    //#endif
    //#if layout_fan
    if (l === 'fan') { const cw = W * cwP * 0.8; u = cw / 100; pitch = cw * 0.4; } else
    //#endif
    //#if layout_wheel
    if (l === 'wheel') { const cw = W * cwP * 0.5; u = cw / 100; pitch = W * 0.8 * Math.sin(18 * RAD * eff.fx.intensity / 100 + 0.001); } else
    //#endif
    //#if layout_deck
    if (l === 'deck') { const cw = W * cwP; u = cw / 100; pitch = W * 0.45; } else
    //#endif
    { /* no other layout is compiled into this build */ }
    geo = { pitch, u, f };
    root.style.setProperty('--u', r2(u) + 'px');
    root.style.setProperty('--ft', r2(clamp(u * 5, 12, 26)) + 'px');
    root.style.setProperty('--fb', r2(clamp(u * 2.6, 8, 11)) + 'px');
  };

  /** Full re-layout: responsive resolve, classes, geometry, navigation. Used for init, config updates and breakpoint changes. */
  const sync = (rebuild) => {
    resolve();
    compact = !!((H && H < 280) || (W && W < 340));
    applyStatic(); prep();
    //#if gltx
    txSetup();
    //#endif
    if (rebuild || !cards.length || cards.length !== n) buildCards();
    buildNav();
    //#if images
    warmAround();
    //#endif
    dirty = true; wake();
  };

  // ---------- navigation logic ----------
  const notify = (idx, source) => { if (hooks.onChange) hooks.onChange(idx, source || 'user'); };
  const nextTarget = (dir) => {
    const t = Math.round(target) + dir;
    if (isCyc()) return t;
    return loopOK() ? mod(t, n) : clamp(t, 0, n - 1);
  };
  const moveTo = (t, source, v0, silent) => {
    //#if waapi
    interruptCss();
    //#endif
    const from = pos, dist = Math.abs(t - from);
    target = t;
    if (dist < 1e-4) { pos = t; tween = null; springOn = false; dirty = true; wake(); if (!silent) notify(tIdx(), source); updateNav(); return; }
    moveDir = t > from ? 1 : -1;
    const delay = eff.fx.delay || 0, t0 = clock() + delay;
    //#if images
    warmAround();
    //#endif
    if (reduce) { pos = t; tween = null; springOn = false; vel = 0; }
    //#if gltx
    else if (txOn()) { springOn = false; tween = { from, to: t, t0, dur: Math.max(60, TXC.duration() * (0.6 + 0.4 * Math.min(1, dist))), ease: TXC.ease }; }
    //#endif
    //#if spring
    else if (useSpring()) { springOn = true; tween = null; vel = v0 || 0; springStart = t0; }
    //#endif
    //#if waapi
    else if (cssDrive(from, t, dist, delay)) { autoReset(0); updateNav(); if (!silent) notify(tIdx(), source); return; }
    //#endif
    else { springOn = false; tween = { from, to: t, t0, dur: Math.max(60, cfg.duration * (0.6 + 0.4 * Math.min(1, dist))), ease }; }
    dirty = true; wake(); updateNav();
    autoReset(0); // the countdown to the next automatic move starts once this move has finished (autoSync waits while moving)
    if (!silent) notify(tIdx(), source);
  };
  const step = (dir, source) => {
    if (n < 2) return;
    const t = nextTarget(dir);
    if (!isCyc() && !loopOK() && t === Math.round(target)) return;
    moveTo(t, source);
  };
  const goTo = (i, silent) => {
    i = clamp(Math.round(i), 0, Math.max(0, n - 1));
    if (i === tIdx() && Math.abs(pos - target) < 1e-3) return;
    let t = i;
    if (isCyc()) t = Math.round(target) + (mod(i - Math.round(target) + n / 2, n) - n / 2);
    moveTo(t, 'user', 0, !!silent);
  };
  const onCardClick = (k) => {
    //#if pointer
    if (suppressClick) return;
    //#endif
    if (k !== cur()) goTo(k);
  };
  //#if autoplay
  const setPlaying = (v, fromUi) => {
    if (reduce) v = false;
    if (v === playing) return;
    playing = v; autoReset(0); updateNav();
    if (fromUi !== false && hooks.onPlay) hooks.onPlay(v);
  };
  const isPlaying = () => playing;
  //#else
  const setPlaying = noop;
  const isPlaying = () => false;
  //#endif

  // ---------- autoplay: a timer, not a frame loop. It pauses while hidden, off-screen, hovered, focused, dragging or moving. ----------
  //#if autoplay
  const autoBlocked = () => !playing || n < 2 || reduce || hidden || !inView || hovered || focused || moving();
  const autoFire = () => {
    if (destroyed) return;
    autoTimer = 0; autoLeft = cfg.interval;
    if (!loopOK() && !isCyc() && tIdx() >= n - 1) setPlaying(false, true); else step(1, 'auto');
  };
  /** Starts, pauses or resumes the countdown to match the current state. Safe to call at any time. */
  const autoSync = () => {
    if (destroyed) return;
    if (autoBlocked()) {
      if (autoTimer) { win.clearTimeout(autoTimer); autoTimer = 0; autoGen++; autoLeft = Math.max(0, autoLeft - (clock() - autoSince)); }
    } else if (!autoTimer) {
      const gen = ++autoGen; // a timer that was cleared but still fires (or fires late) is ignored
      autoSince = clock(); autoTimer = win.setTimeout(() => { if (gen === autoGen) autoFire(); }, autoLeft);
    }
    //#if progress
    progSync();
    //#endif
  };
  /** A new move or a user interaction restarts the countdown (after `rest` ms of calm, so a drag is never cut short). */
  const autoReset = (rest) => {
    if (autoTimer) { win.clearTimeout(autoTimer); autoTimer = 0; }
    autoGen++;
    autoLeft = cfg.interval + rest;
    //#if progress
    if (progAnim) progAnim.cancel(); progAnim = null;
    //#endif
    autoSync();
  };
  //#if progress
  /** The progress bar is a compositor animation tied to the same pause conditions as the timer. */
  const progSync = () => {
    if (!progFill.animate) return;
    if (!playing || !eff.nav.progress) { if (progAnim) { progAnim.cancel(); progAnim = null; } return; }
    if (!progAnim) progAnim = progFill.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: cfg.interval, fill: 'forwards', easing: 'linear' });
    if (autoBlocked()) progAnim.pause(); else progAnim.play();
  };
  //#endif
  //#else
  const autoSync = noop, autoReset = noop;
  //#endif

  // ---------- geometry per card ----------
  const blank = () => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1, o: 1, b: 0, br: 1, zi: 20, clip: '', mask: '', bgx: 0, bgy: 0, bgs: 1, cpx: 0, cpy: 0, ox: '', w: 0, h: 0 });
  const resetS = (S) => {
    S.x = 0; S.y = 0; S.z = 0; S.rx = 0; S.ry = 0; S.rz = 0; S.s = 1; S.o = 1; S.b = 0; S.br = 1; S.zi = 20; S.clip = ''; S.mask = '';
    S.bgx = 0; S.bgy = 0; S.bgs = 1; S.cpx = 0; S.cpy = 0; S.ox = ''; S.w = 0; S.h = 0; return S;
  };
  const SS = blank(); // one reusable style record: no allocation per card per frame
  const originCss = () => { const o = eff.fx.origin; return o === 'top' ? '50% 0%' : o === 'bottom' ? '50% 100%' : o === 'left' ? '0% 50%' : o === 'right' ? '100% 50%' : ''; };

  //#if m_wipe
  const clipHalfPlane = (ux, uy, tau, amp, freq, ph) => {
    const vx = -uy, vy = ux, cx = W / 2, cy = H / 2, Q = Math.hypot(W, H), N = amp ? 28 : 1, pts = [];
    for (let i = 0; i <= N; i++) { const q = -Q + (2 * Q * i) / N; pts.push([tau + (amp ? amp * Math.sin(q * freq + ph) : 0), q]); }
    pts.push([Q * 2, Q], [Q * 2, -Q]);
    return 'polygon(' + pts.map((p) => r2(cx + p[0] * ux + p[1] * vx) + 'px ' + r2(cy + p[0] * uy + p[1] * vy) + 'px').join(',') + ')';
  };
  //#endif

  //#if paged
  /** Paged layouts: the card at distance d is either entering or leaving; each motion is a small, self-contained case. */
  const pagedStyle = (d, S) => {
    const a = Math.abs(d), I = eff.fx.intensity / 100;
    S.w = W; S.h = H; S.ox = originCss();
    if (a >= 1) { S.o = 0; return; }
    const ang = angRad(), ux = Math.cos(ang), uy = Math.sin(ang);
    const role = d * moveDir >= 0 ? 'in' : 'out';
    const m = role === 'out' && eff.motionOut ? eff.motionOut : eff.motion;
    S.zi = Math.round(20 - a * 10);
    switch (m) {
      //#if m_fade
      case 'fade': S.o = role === 'in' ? 1 - a : 1; S.zi = role === 'in' ? 30 : 20; break;
      //#endif
      //#if m_zoom
      case 'zoom': S.s = 1 - a * 0.12 * I; S.o = 1 - a; break;
      //#endif
      //#if m_lift
      case 'lift': S.y = a * H * 0.14 * I; S.o = 1 - a; break;
      //#endif
      //#if m_zoomthrough
      case 'zoomthrough':
        if (role === 'in') { S.s = 1 - a * 0.45 * I; S.zi = 20; } else { S.s = 1 + a * 0.8 * I; S.zi = 30; }
        S.o = 1 - a; break;
      //#endif
      //#if m_flip
      case 'flip': S.ry = -ux * d * 180; S.rx = uy * d * 180; break;
      //#endif
      //#if m_tilt
      case 'tilt': S.x = ux * d * W; S.y = uy * d * H; S.rz = d * 8 * I; S.ry = -ux * d * 28 * I; S.rx = uy * d * 28 * I; break;
      //#endif
      //#if m_depthpush
      case 'depthpush':
        if (role === 'in') { S.z = -a * 500 * (eff.fx.depth / 100); S.zi = 20; } else { S.z = a * 350 * (eff.fx.depth / 100); S.zi = 30; }
        S.o = 1 - a; break;
      //#endif
      //#if m_wipe
      case 'wipe': case 'diagonal': case 'wave': {
        if (role === 'in') {
          const s = d < 0 ? -1 : 1;
          let vx = ux * s, vy = uy * s;
          if (m === 'diagonal') { const c = Math.cos(45 * RAD), sn = Math.sin(45 * RAD), nx = vx * c - vy * sn, ny = vx * sn + vy * c; vx = nx; vy = ny; }
          const tau = ((Math.abs(vx) * W + Math.abs(vy) * H) / 2) * (2 * a - 1);
          S.clip = m === 'wave' ? clipHalfPlane(vx, vy, tau, 0.07 * Math.min(W, H) * I, (2 * PI) / (Math.min(W, H) * 0.55), a * 7) : clipHalfPlane(vx, vy, tau, 0, 0, 0);
          S.zi = 30;
        } else S.zi = 20;
        break;
      }
      //#endif
      //#if m_circle
      case 'circle':
        if (role === 'in') { S.clip = 'circle(' + r2((1 - a) * Math.hypot(W, H) * 0.5) + 'px at 50% 50%)'; S.zi = 30; } else S.zi = 20;
        break;
      //#endif
      //#if m_blinds
      case 'blinds':
        if (role === 'in') {
          const P = 12.5, v = (1 - a) * P, dir = Math.abs(ux) >= Math.abs(uy) ? 'to right' : 'to bottom';
          S.mask = 'repeating-linear-gradient(' + dir + ',#000 0%,#000 ' + r2(v) + '%,transparent ' + r2(v) + '%,transparent ' + P + '%)'; S.zi = 30;
        } else S.zi = 20;
        break;
      //#endif
      //#if m_blur
      case 'blur': S.b = a * eff.fx.blur * I; S.o = 1 - a; S.s = 1 + a * 0.04; break;
      //#endif
      //#if m_parallax
      case 'parallax':
        S.x = ux * d * W; S.y = uy * d * H; S.bgx = -ux * d * W * 0.38 * I; S.bgy = -uy * d * H * 0.38 * I; S.bgs = 1.18; S.cpx = ux * d * W * 0.12 * I; S.cpy = uy * d * H * 0.12 * I; break;
      //#endif
      default: S.x = ux * d * W; S.y = uy * d * H; // slide (and elastic, which is slide with spring physics)
    }
  };
  //#endif

  const cardStyle = (d, S) => {
    S.ox = originCss();
    //#if paged
    //#if gltx
    if (isPaged() && txOn()) { txPaged(d, S); return; }
    //#endif
    if (isPaged()) { pagedStyle(d, S); return; }
    //#endif
    //#if nonpaged
    const l = eff.layout, I = eff.fx.intensity / 100, D = eff.fx.depth / 100, gp = eff.gap, f = geo.f;
    const cwP = eff.look.cardW / 100, chP = eff.look.cardH / 100, a = Math.abs(d), sg = d < 0 ? -1 : 1;
    //#if layout_multi
    if (l === 'multi') {
      const v = clamp(Math.round(eff.visible), 2, 5), cw = (W - gp * (v - 1)) / v, ch = H * chP;
      S.w = cw; S.h = ch; S.x = d * (cw + gp); S.y = (H - ch) / 2; if (d < -1.01 || d > v + 0.01) S.o = 0; return;
    }
    //#endif
    const cw = W * cwP, ch = H * chP, cx = (W - cw) / 2, cy = (H - ch) / 2;
    S.w = cw; S.h = ch; S.x = cx; S.y = cy; S.zi = Math.round(30 - a * 5);
    //#if layout_centered
    if (l === 'centered') { S.x = cx + d * (cw + gp); S.s = 1 - Math.min(a, 1) * 0.18 * I; if (a > 2.2) S.o = 0; } else
    //#endif
    //#if layout_coverflow
    if (l === 'coverflow') {
      const spread = 1 + Math.max(0, gp - 20) / 16; // a card gap above its 20px default pushes the neighbours further apart
      S.x = cx + sg * cw * spread * (0.28 * Math.min(a, 1) + 0.18 * Math.max(0, a - 1)); S.ry = -clamp(d, -1.5, 1.5) * 28 * I; S.s = Math.max(0.72, 1 - a * 0.14);
      S.z = -Math.min(a, 2) * 90 * D; S.o = a > 2.4 ? 0 : Math.max(0.35, 1 - a * 0.25);
    } else
    //#endif
    //#if layout_stack
    if (l === 'stack') {
      S.w = cw; S.h = H * Math.min(chP, 0.84); S.x = (W - S.w) / 2 + d * 14 * f * I; S.y = (H - S.h) / 2 + a * 14 * f; S.rz = d * 2 * I; S.s = Math.max(0.76, 1 - a * 0.07); if (a > 3.4) S.o = 0;
    } else
    //#endif
    //#if layout_spotlight
    if (l === 'spotlight') {
      S.x = cx + sg * cw * (0.58 * Math.min(a, 1) + 0.34 * Math.max(0, a - 1)); S.s = 1 - Math.min(a, 1) * 0.38 * Math.min(1, 0.4 + I * 0.6) - Math.max(0, a - 1) * 0.1;
      S.br = 1 - Math.min(a, 1) * 0.45; S.b = Math.min(a, 1.5) * eff.fx.blur * 0.35 * I; S.o = a > 2.4 ? 0 : 1 - Math.max(0, a - 1) * 0.5;
    } else
    //#endif
    //#if layout_fan
    if (l === 'fan') {
      const w = W * cwP * 0.8, h = H * chP * 0.9;
      S.w = w; S.h = h; S.x = (W - w) / 2; S.y = H - h - H * 0.05 + a * 6 * f; S.rz = clamp(d, -3, 3) * 14 * I; S.s = 1 - Math.min(a, 3) * 0.03;
      S.ox = '50% ' + r2(h * 1.5) + 'px'; if (a > 3.4) S.o = 0;
    } else
    //#endif
    //#if layout_wheel
    if (l === 'wheel') {
      const w = W * cwP * 0.5, h = H * chP * 0.9, R = W * 0.8, th = clamp(d, -4, 4) * 18 * RAD * I;
      S.w = w; S.h = h; S.x = (W - w) / 2 + R * Math.sin(th); S.y = H * 0.1 + R * (1 - Math.cos(th)) * 0.6; S.rz = th / RAD; if (a > 3.4) S.o = 0;
    } else
    //#endif
    //#if layout_deck
    if (l === 'deck') {
      if (d >= 0) { S.s = 1 - Math.min(d, 4) * 0.055 * I; S.y = cy + Math.min(d, 4) * 30 * f; S.z = -Math.min(d, 4) * 20; S.zi = Math.round(30 - d); if (d > 3.6) S.o = 0; }
      else if (d > -1.2) { S.x = cx + d * W * 0.85; S.rz = d * 14 * I; S.zi = 40; S.o = a > 0.65 ? clamp(1 - (a - 0.65) / 0.35, 0, 1) : 1; }
      else S.o = 0;
    } else
    //#endif
    { /* no other layout is compiled into this build */ }
    //#endif
  };

  // ---------- applying styles (only what changed) ----------
  const put = (node, cache, prop, val) => { if (cache[prop] !== val) { cache[prop] = val; node.style[prop] = val; } };
  const transformOf = (S) => 'translate3d(' + r2(S.x) + 'px,' + r2(S.y) + 'px,' + r2(S.z) + 'px) rotateX(' + r2(S.rx) + 'deg) rotateY(' + r2(S.ry) + 'deg) rotateZ(' + r2(S.rz) + 'deg) scale(' + r2(S.s * 1000) / 1000 + ')';
  const hideCard = (c) => {
    if (c.vis === false) return;
    c.el.style.visibility = 'hidden'; c.el.style.pointerEvents = 'none'; c.el.setAttribute('aria-hidden', 'true'); c.vis = false;
    //#if l_cta
    if (c.link && c.tab !== -1) { c.link.tabIndex = -1; c.tab = -1; }
    //#endif
  };
  const showCard = (c) => {
    if (c.vis === true) return;
    c.el.style.visibility = 'visible'; c.el.style.pointerEvents = 'auto'; c.el.removeAttribute('aria-hidden'); c.vis = true;
  };
  const applyCard = (c, S, a) => {
    if (S.o <= 0.003) { hideCard(c); return; }
    showCard(c);
    //#if l_cta
    if (c.link) { const tab = a < 0.5 ? 0 : -1; if (c.tab !== tab) { c.link.tabIndex = tab; c.tab = tab; } }
    //#endif
    //#if images
    if (!c.img && a <= 2.2 && slides[c.k].image) { c.bg.style.backgroundImage = slideBg(slides[c.k]); c.img = true; }
    //#endif
    const st = c.st, e = c.el;
    put(e, st, 'width', r2(S.w) + 'px'); put(e, st, 'height', r2(S.h) + 'px');
    put(e, st, 'transform', transformOf(S));
    put(e, st, 'transformOrigin', S.ox || '50% 50%');
    put(e, st, 'opacity', String(r2(S.o)));
    put(e, st, 'zIndex', String(S.zi));
    put(e, st, 'filter', (S.b > 0.05 ? 'blur(' + r2(S.b) + 'px) ' : '') + (S.br < 0.995 ? 'brightness(' + r2(S.br) + ')' : '') || 'none');
    //#if m_wipe || m_circle
    put(e, st, 'clipPath', S.clip || 'none');
    //#endif
    //#if m_blinds
    const mk = S.mask || 'none'; put(e, st, 'maskImage', mk); put(e, st, 'webkitMaskImage', mk);
    //#endif
    //#if m_parallax
    if (S.bgx || S.bgy || S.bgs !== 1 || c.bst.transform) put(c.bg, c.bst, 'transform', 'translate3d(' + r2(S.bgx) + 'px,' + r2(S.bgy) + 'px,0) scale(' + S.bgs + ')');
    if (c.copy && (S.cpx || S.cpy || c.cst.transform)) put(c.copy, c.cst, 'transform', 'translate3d(' + r2(S.cpx) + 'px,' + r2(S.cpy) + 'px,0)');
    //#endif
  };

  const render = () => {
    if (!W || !H || !cards.length) return;
    const c0 = cur();
    //#if gltx
    TXS = txOn() ? TXC.frame(pos, moveDir, txDrag()) : null;
    if (!TXS && TXC) TXC.end();
    //#endif
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i], d = wrapD(c.k - pos), a = Math.abs(d);
      //#if paged
      if (isPaged() && a >= 1) { hideCard(c); if (c.act) { c.act = false; c.el.classList.remove('is-active'); } continue; } // off-stage cards cost nothing
      //#endif
      //#if gltx
      TXcur = c.k;
      //#endif
      cardStyle(d, resetS(SS));
      applyCard(c, SS, a);
      const act = c.k === c0;
      if (act !== c.act) { c.act = act; c.el.classList.toggle('is-active', act); }
    }
    //#if progress
    if (eff.nav.progress && !isPlaying()) progFill.style.transform = 'scaleX(' + r2(n > 1 ? clamp(mod(pos, n) / (n - 1), 0, 1) : 1) + ')';
    //#endif
    if (c0 !== lastCur) updateNav();
  };

  // ---------- Web Animations: one-slide moves run on the compositor ----------
  //#if waapi
  const CSS_MOTIONS = { slide: 1, fade: 1, zoom: 1, lift: 1 };
  const cssPose = (c, d) => { // the style a card has at (almost) the edge of the move, as plain keyframe values
    const a = Math.abs(d), e = a >= 1 ? (d < 0 ? -0.9999 : 0.9999) : d;
    cardStyle(e, resetS(SS));
    return { transform: transformOf(SS), opacity: String(r2(SS.o)), zIndex: String(SS.zi), transformOrigin: SS.ox || '50% 50%' };
  };
  const cssDrive = (from, to, dist, delay) => {
    // An easing that overshoots would reveal the next card for a moment (the engine does), which two keyframes cannot reproduce: those moves stay on the JS tween.
    const overshoots = !!cfg.ease && (cfg.ease[1] < 0 || cfg.ease[1] > 1 || cfg.ease[3] < 0 || cfg.ease[3] > 1);
    if (!canAnimate || overshoots || dist > 1.0001 || !isPaged() || !CSS_MOTIONS[eff.motion] || !CSS_MOTIONS[eff.motionOut || eff.motion] || !W || !H) return false;
    const dur = Math.max(60, cfg.duration * (0.6 + 0.4 * Math.min(1, dist))), anims = [];
    pos = to;
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i], d0 = wrapD(c.k - from), d1 = wrapD(c.k - to);
      if (Math.abs(d0) >= 1 && Math.abs(d1) >= 1) continue;
      showCard(c);
      const frames = [cssPose(c, d0), cssPose(c, d1)];
      anims.push(c.el.animate(frames, { duration: dur, delay, easing: easeCss(cfg), fill: 'both' }));
    }
    if (!anims.length) { pos = to; dirty = true; wake(); return true; }
    cssRun = { anims, from, to, delay, dur };
    const run = cssRun;
    anims[0].onfinish = () => {
      if (cssRun !== run) return;
      cssRun = null; pos = to; render();
      run.anims.forEach((x) => { x.onfinish = null; x.cancel(); });
      onIdle();
    };
    return true;
  };
  /** Stops a compositor move and leaves the cards exactly where the animation had got to, so the next move continues smoothly. */
  const interruptCss = () => {
    if (!cssRun) return;
    const run = cssRun; cssRun = null;
    const t = run.anims[0].currentTime, p = clamp(((t == null ? run.dur : t) - run.delay) / run.dur, 0, 1);
    pos = run.from + (run.to - run.from) * ease(p);
    run.anims.forEach((x) => { x.onfinish = null; x.cancel(); });
    render();
  };
  const cssRunning = () => !!cssRun;
  //#else
  const interruptCss = noop;
  const cssRunning = () => false;
  //#endif

  // ---------- physics / time ----------
  const advance = (dt, t) => {
    //#if pointer
    if (dragging) return true;
    //#endif
    //#if wheel
    if (scrubbing) return true;
    //#endif
    if (tween) {
      const p = (t - tween.t0) / tween.dur;
      if (p <= 0) return true;
      if (p >= 1) { pos = tween.to; tween = null; vel = 0; } else pos = tween.from + (tween.to - tween.from) * tween.ease(p);
      return true;
    }
    //#if spring
    if (springOn) {
      if (t < springStart) return true;
      // Fixed sub-steps (at most 1/120 s) keep the spring stable on 60/120/144 Hz screens and after long frame gaps (dt is clamped by the caller).
      const k = eff.fx.stiffness, cd = eff.fx.damping, hmax = 1 / 120;
      let rem = dt;
      while (rem > 1e-6) { const h = Math.min(rem, hmax); vel += (-k * (pos - target) - cd * vel) * h; pos += vel * h; rem -= h; }
      if (Math.abs(pos - target) < 5e-4 && Math.abs(vel) < 2e-3) { pos = target; vel = 0; springOn = false; }
      return true;
    }
    //#endif
    return false;
  };
  const moving = () => {
    //#if pointer
    if (dragging) return true;
    //#endif
    //#if wheel
    if (scrubbing) return true;
    //#endif
    //#if waapi
    if (cssRun) return true;
    //#endif
    return !!tween || springOn;
  };
  /** Called whenever motion has fully settled. */
  const onIdle = () => { autoSync(); };

  const wake = () => { if (!running && !destroyed && !cssRunning()) { running = true; last = 0; raf = win.requestAnimationFrame(tick); } };
  const tick = (t) => {
    raf = 0;
    if (destroyed) return;
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016; // clamp: a stalled tab must not explode the physics
    last = t;
    //#if pointer
    const inputActive = dragging;
    //#else
    const inputActive = false;
    //#endif
    if (!inView && !inputActive) { running = false; return; }
    const before = pos, mv = advance(dt, t);
    if (pos !== before) { dirty = true; if (cur() !== lastCur) updateNav(); }
    if (dirty) { render(); dirty = false; }
    if (mv) raf = win.requestAnimationFrame(tick); else { running = false; onIdle(); }
  };

  // ---------- input ----------
  //#if pointer || wheel
  const axis = () => (isPaged() ? [Math.cos(angRad()), Math.sin(angRad())] : [1, 0]);
  const rubber = (p) => {
    if (isCyc()) return p;
    if (p < 0) return p * 0.35;
    if (p > n - 1) return n - 1 + (p - (n - 1)) * 0.35;
    return p;
  };
  /** Shared release logic for drags and touchpad scrubs: momentum projection, then snap to a slide. */
  const settle = (v, startPos) => {
    const mom = eff.fx.momentum ? eff.fx.inertia / 50 : 0, startRound = Math.round(startPos);
    let t = Math.round(pos + v * 0.22 * mom);
    const moved = pos - startPos;
    if (t === startRound && Math.abs(moved) > 0.12) t = startRound + (moved > 0 ? 1 : -1);
    if (isPaged()) t = clamp(t, startRound - 1, startRound + 1);
    if (!isCyc()) t = loopOK() ? mod(t, n) : clamp(t, 0, n - 1);
    moveTo(t, 'user', v);
  };
  //#endif

  //#if pointer
  const onDown = (e) => {
    if ((e.button != null && e.button > 0) || n < 2) return;
    if (e.pointerType === 'mouse' ? !mouseOn() : !touchOn()) return; // mouse and touch/pen are separate switches
    if (e.target.closest && e.target.closest('.mf-nav,.mf-arrow,.mf-play,.mf-thumb,.mf-dot')) return;
    //#if wheel
    if (scrubbing) endScrub();
    //#endif
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY, startPos: pos };
  };
  const onMove = (e) => {
    if (!pointer || e.pointerId !== pointer.id) return;
    const ax = axis();
    if (!dragging) {
      if (Math.abs((e.clientX - pointer.x) * ax[0] + (e.clientY - pointer.y) * ax[1]) < 5) return; // a tap is not a drag
      interruptCss(); // grab a moving slide exactly where it is
      dragging = true; tween = null; springOn = false; ringReset();
      pointer.ox = e.clientX; pointer.oy = e.clientY; pointer.startPos = pos;
      try { root.setPointerCapture(e.pointerId); } catch (_) { /* pointer already gone */ }
      root.classList.add('is-dragging'); autoReset(0);
    }
    const proj = (e.clientX - pointer.ox) * ax[0] + (e.clientY - pointer.oy) * ax[1], sens = (eff.nav.sensitivity / 100) * (eff.nav.invert ? -1 : 1);
    const prev = ringCount ? ringP[(ringHead + ringCount - 1) % RING] : pointer.startPos;
    pos = rubber(pointer.startPos - (proj / geo.pitch) * sens); target = pos; moveDir = pos >= prev ? 1 : -1;
    ringPush(clock(), pos);
    dirty = true; wake();
  };
  const releasePointer = (e) => {
    if (!pointer || (e && e.pointerId != null && e.pointerId !== pointer.id)) return;
    const p = pointer; pointer = null;
    if (!dragging) return;
    dragging = false; root.classList.remove('is-dragging');
    try { root.releasePointerCapture(p.id); } catch (_) { /* already released */ }
    suppressClick = true; win.setTimeout(() => { suppressClick = false; }, 0); // the click that ends a drag must not open a slide
    settle(ringVelocity(), p.startPos);
    autoReset(600); // a short calm period so a drag is never followed instantly by an automatic advance
  };
  const onClickCapture = (e) => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } };
  const onDragStart = (e) => e.preventDefault(); // no ghost-image dragging of slide photos
  //#endif
  //#if autoplay
  const onEnter = (e) => { if (e.pointerType === 'mouse') { hovered = eff.nav.pauseOnHover; autoSync(); } };
  const onLeave = () => { hovered = false; autoSync(); };
  const onFocusIn = (e) => { let kb = true; try { kb = !e.target.matches || e.target.matches(':focus-visible'); } catch (_) { /* older browsers: assume keyboard */ } if (kb) { focused = true; autoSync(); } };
  const onFocusOut = () => { focused = false; autoSync(); };
  //#endif
  //#if keyboard
  const onKey = (e) => {
    if (!eff.nav.keyboard) return;
    const k = e.key, f = k === 'ArrowRight' || k === 'ArrowDown' ? 1 : k === 'ArrowLeft' || k === 'ArrowUp' ? -1 : 0;
    if (f) { e.preventDefault(); step(f, 'user'); }
    else if (k === 'Home') { e.preventDefault(); goTo(0); }
    else if (k === 'End') { e.preventDefault(); goTo(n - 1); }
  };
  //#endif
  //#if wheel
  const endScrub = () => {
    wheelTimer = 0;
    if (!scrubbing) return;
    scrubbing = false;
    settle(ringVelocity(), wheelStart);
    autoReset(600);
  };
  const onWheel = (e) => {
    const nv = eff.nav;
    if (!nv.wheel || n < 2) return;
    let dx = e.deltaX, dy = e.deltaY;
    if (e.deltaMode === 1) { dx *= 16; dy *= 16; } else if (e.deltaMode === 2) { dx *= W; dy *= H; }
    const inv = nv.invert ? -1 : 1;
    //#if wheel_scroll
    if (nv.wheelMode === 'scroll') {
      // Mouse wheel: one slide per notch, and the wheel belongs to the carousel while it is over it.
      const d = Math.abs(dx) > Math.abs(dy) ? dx : dy;
      if (Math.abs(d) < 12) return;
      e.preventDefault();
      const t = clock(); if (t - lastWheel < 500) return; lastWheel = t; step((d > 0 ? 1 : -1) * inv, 'user');
      return;
    }
    //#endif
    //#if wheel_swipe
    // Touchpad swipe: follow the fingers along the carousel's axis, then snap on release. Movement across the axis is left to the page.
    const ax = axis(), horiz = Math.abs(ax[0]) >= Math.abs(ax[1]);
    const d = horiz ? dx : dy, cross = horiz ? dy : dx;
    if (!d || Math.abs(d) < Math.abs(cross)) return;
    e.preventDefault();
    const sens = (nv.sensitivity / 100) * inv;
    if (!scrubbing) { interruptCss(); scrubbing = true; tween = null; springOn = false; ringReset(); wheelStart = pos; autoReset(0); }
    pos = rubber(pos + (d / geo.pitch) * sens); target = pos; moveDir = d * sens > 0 ? 1 : -1;
    ringPush(clock(), pos);
    dirty = true; wake();
    win.clearTimeout(wheelTimer); wheelTimer = win.setTimeout(endScrub, 140);
    //#endif
  };
  //#endif

  // ---------- environment: size, visibility, reduced motion ----------
  const measure = () => {
    const w = root.clientWidth, h = root.clientHeight;
    if (w === W && h === H) return;
    W = w; H = h;
    //#if waapi
    const resume = cssRun ? target : null;
    interruptCss();
    //#endif
    const c = !!((H && H < 280) || (W && W < 340)), changed = resolve();
    if (changed || c !== compact) { compact = c; applyStatic(); buildNav(); }
    prep(); dirty = true; wake();
    //#if waapi
    if (resume !== null) moveTo(resume, 'auto', 0, true);
    //#endif
  };
  const ro = win.ResizeObserver ? new win.ResizeObserver(measure) : null;
  if (ro) ro.observe(root);
  const io = win.IntersectionObserver ? new win.IntersectionObserver((entries) => { inView = entries[entries.length - 1].isIntersecting; if (inView) { dirty = true; wake(); } autoSync(); }) : null;
  if (io) io.observe(root);
  const mq = win.matchMedia ? win.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const onMotionPref = () => {
    reduce = !!mq.matches;
    //#if autoplay
    if (reduce) setPlaying(false, true);
    //#endif
    dirty = true; wake();
  };
  const onVisibility = () => {
    hidden = !!doc.hidden;
    if (hidden) { running = false; if (raf) win.cancelAnimationFrame(raf); raf = 0; } else { last = 0; dirty = true; wake(); }
    autoSync();
  };
  doc.addEventListener('visibilitychange', onVisibility);
  if (mq) { reduce = !!mq.matches; if (mq.addEventListener) mq.addEventListener('change', onMotionPref); }
  //#if autoplay
  if (reduce) playing = false;
  //#endif

  const listeners = [];
  const listen = (type, fn, opts) => { root.addEventListener(type, fn, opts); listeners.push([type, fn, opts]); };
  //#if pointer
  listen('pointerdown', onDown); listen('pointermove', onMove); listen('pointerup', releasePointer); listen('pointercancel', releasePointer);
  listen('lostpointercapture', releasePointer);
  listen('click', onClickCapture, true); listen('dragstart', onDragStart);
  //#endif
  //#if autoplay
  listen('pointerenter', onEnter); listen('pointerleave', onLeave);
  listen('focusin', onFocusIn); listen('focusout', onFocusOut);
  //#endif
  //#if keyboard
  listen('keydown', onKey);
  //#endif
  //#if wheel
  listen('wheel', onWheel, { passive: false }); // not passive: touchpad scrubs and wheel steps must be able to claim the gesture
  //#endif

  // ---------- init ----------
  W = root.clientWidth; H = root.clientHeight;
  sync(true);
  autoSync();

  const refresh = () => { W = 0; H = 0; measure(); sync(false); };
  return {
    update(next) {
      const problem = unsupported(next);
      if (problem && typeof console !== 'undefined') console.warn('[MotionForge] ' + problem + ' is not part of this build, so it was ignored. Re-export the slider to include it.');
      const merged = normalizeConfig(next);
      const slidesChanged = JSON.stringify(merged.slides) !== JSON.stringify(cfg.slides);
      interruptCss(); tween = null; springOn = false;
      cfg = merged; slides = cfg.slides; n = slides.length;
      if (!isCyc()) pos = clamp(pos, 0, Math.max(0, n - 1));
      target = isCyc() ? target : clamp(target, 0, Math.max(0, n - 1));
      //#if autoplay
      playing = reduce ? false : cfg.autoplay; autoReset(0);
      //#endif
      sync(slidesChanged);
    },
    refresh, resize: refresh,
    goTo, go: (dir) => step(dir, 'user'),
    setPlaying: (v) => setPlaying(!!v, false),
    getIndex: () => cur(),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (raf) win.cancelAnimationFrame(raf);
      raf = 0; running = false;
      //#if gltx
      if (TXC) TXC.destroy();
      //#endif
      //#if autoplay
      autoGen++; if (autoTimer) win.clearTimeout(autoTimer);
      //#endif
      //#if wheel
      if (wheelTimer) win.clearTimeout(wheelTimer);
      //#endif
      //#if waapi
      if (cssRun) { cssRun.anims.forEach((x) => { x.onfinish = null; x.cancel(); }); cssRun = null; }
      //#endif
      //#if progress
      if (progAnim) progAnim.cancel();
      //#endif
      //#if pointer
      if (pointer && dragging) { try { root.releasePointerCapture(pointer.id); } catch (_) { /* gone */ } }
      //#endif
      listeners.forEach((l) => root.removeEventListener(l[0], l[1], l[2])); listeners.length = 0;
      cards.forEach((c) => c.el.removeEventListener('click', c.onClick));
      nav.dots.forEach((b) => b.removeEventListener('click', b.__mf));
      if (ro) ro.disconnect();
      if (io) io.disconnect();
      if (mq && mq.removeEventListener) mq.removeEventListener('change', onMotionPref);
      doc.removeEventListener('visibilitychange', onVisibility);
      root.textContent = '';
      rootClasses.forEach((c) => root.classList.remove(c));
      root.classList.remove('mf-root', 'is-dragging');
      ['--u', '--ft', '--fb', '--mf-accent', 'touch-action'].forEach((p) => root.style.removeProperty && root.style.removeProperty(p));
      ['role', 'aria-roledescription', 'aria-label', 'tabindex'].forEach((a) => root.removeAttribute(a));
      cards = []; slides = []; nav = { dots: [], frac: null, prev: null, next: null, play: null };
    },
  };
}
