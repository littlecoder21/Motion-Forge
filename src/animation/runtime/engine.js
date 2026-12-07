/*
 * MotionForge animation runtime: engine
 * ------------------------------------------------------------------------------------------------
 * Turns a project (plain JSON) into running animations:
 *   target registry -> instances (elements + sampled tracks) -> drivers (raf, scroll, future ones) -> compositor -> renderer
 * Responsive overrides, reduced motion and cleanup live here so every driver gets them for free.
 */

var ENGINE_VERSION = 1;
var DEFAULT_TIMING = { duration: 1000, delay: 0, easing: 'easeOut', repeat: 0, yoyo: false, reverse: false, direction: 'normal', fill: 'both' };
var DEFAULT_SCROLL = {
  mode: 'scrub', axis: 'y', trigger: null, container: '', smooth: 0, direction: 'both', span: [0, 1],
  start: { trigger: 0, viewport: 1, offset: 0 },
  end: { mode: 'position', trigger: 1, viewport: 0, offset: 0, distance: 100, unit: 'vh' },
  actions: { enter: 'play', leave: 'none', enterBack: 'none', leaveBack: 'reverse' },
  pin: { enabled: false, target: null, spacing: 'margin', type: 'auto' },
  sticky: { top: 0 }, horizontal: { extra: 0 },
  refresh: { resize: true, fonts: true, images: true, mutations: false }
};

/* ---------------------------------------------------------------- scheduler */

/** One requestAnimationFrame loop for everything. Tasks return false to go back to sleep; the loop stops when all sleep. */
function createScheduler(env) {
  var tasks = [], handle = 0, last = null, destroyed = false, afterFrame = null;
  function anyAwake() { for (var i = 0; i < tasks.length; i++) if (tasks[i].awake) return true; return false; }
  function request() { if (!handle && !destroyed && !env.hidden() && anyAwake()) { if (last === null) last = env.now(); handle = env.raf(loop); } }
  function loop(ts) {
    handle = 0;
    if (destroyed) return;
    var t = typeof ts === 'number' ? ts : env.now(), dt = last === null ? 0 : t - last;
    last = t; dt = clamp(dt, 0, 100);                                   // tab switches and clock jumps never skip ahead
    for (var i = 0; i < tasks.length; i++) {
      var k = tasks[i]; if (!k.awake) continue;
      var keep = false;
      try { keep = k.fn(dt, t) !== false; } catch (e) { env.onError(e); }
      if (!keep) k.awake = false;
    }
    if (afterFrame) { try { afterFrame(dt, t); } catch (e2) { env.onError(e2); } }
    if (anyAwake()) request(); else last = null;
  }
  return {
    add: function (fn, awake) {
      var task = { fn: fn, awake: awake !== false };
      tasks.push(task);
      var h = {
        wake: function () { task.awake = true; request(); },
        sleep: function () { task.awake = false; },
        remove: function () { var i = tasks.indexOf(task); if (i >= 0) tasks.splice(i, 1); }
      };
      if (task.awake) request();
      return h;
    },
    setAfterFrame: function (fn) { afterFrame = fn; },
    /** Resume after the page was hidden: the next frame starts a fresh delta. */
    resume: function () { last = null; request(); },
    pending: function () { return anyAwake(); },
    destroy: function () { destroyed = true; if (handle && env.caf) env.caf(handle); handle = 0; tasks.length = 0; }
  };
}

/* ---------------------------------------------------------------- normalisation */

function cleanTracks(list, warn, animName) {
  var out = [];
  (list || []).forEach(function (t) {
    var info = t && channelInfo(t.property || t.channel);
    if (!info) { if (warn) warn('"' + animName + '": unknown property "' + (t && (t.property || t.channel)) + '" was skipped'); return; }
    var kf = (t.keyframes || []).filter(function (k) { return k && isNum(k.t) && k.v !== undefined && k.v !== null; }).map(function (k) {
      var o = { t: clamp(k.t, 0, 1), v: k.v };
      if (k.e !== undefined && k.e !== null) o.e = k.e;
      if (k.hold) o.hold = true;
      return o;
    });
    kf.sort(function (a, b) { return a.t - b.t; });
    if (!kf.length) return;
    out.push({ channel: t.property || t.channel, unit: t.unit !== undefined ? t.unit : info.unit, keyframes: kf, e: t.e, mode: t.mode });
  });
  return out;
}

function normalizeAnim(def) {
  var raf = def.driver !== 'scroll';
  var a = mergeDeep({ enabled: true, driver: 'raf', timelineId: 'main', timing: raf ? DEFAULT_TIMING : mergeDeep(DEFAULT_TIMING, { easing: 'linear' }), priority: 0, composition: 'replace', weight: 1, stagger: null, text: null, responsive: {}, reducedMotion: '' }, def);
  a.timing = mergeDeep(raf ? DEFAULT_TIMING : mergeDeep(DEFAULT_TIMING, { easing: 'linear' }), def.timing || {});
  if (!raf) a.scroll = mergeDeep(DEFAULT_SCROLL, def.scroll || {});
  return a;
}

/** Applies the breakpoint cascade (desktop -> tablet -> mobile). Returns null when the animation is disabled there. */
function applyResponsive(a, bp) {
  var order = bp === 'mobile' ? ['tablet', 'mobile'] : bp === 'tablet' ? ['tablet'] : [], out = a, i;
  for (i = 0; i < order.length; i++) {
    var ov = a.responsive && a.responsive[order[i]];
    if (!ov) continue;
    if (ov.disabled) return null;
    out = mergeDeep(out, { timing: ov.timing, scroll: ov.scroll, stagger: ov.stagger, text: ov.text });
    if (ov.tracks) out = mergeDeep(out, {}), out.tracks = ov.tracks;
  }
  return out;
}

/** What an animation does when the user asked for reduced motion. Returns null to skip it. */
function applyReducedMotion(a, mode, reduced) {
  if (!reduced || mode === 'ignore') return a;
  if (mode === 'instant') {
    var inst = mergeDeep(a, { driver: 'raf', timing: { duration: 0, delay: 0, repeat: 0, fill: 'both', yoyo: false, reverse: false, direction: 'normal' }, stagger: null });
    inst.driver = 'raf'; inst.scroll = undefined; inst.timelineId = a.timelineId || 'main';
    return inst;
  }
  if (mode === 'simplify') {
    var keep = (a.tracks || []).filter(function (t) { return !isMotionChannel(t.property || t.channel); });
    if (!keep.length) return null;
    var s = mergeDeep(a, { stagger: null });
    s.tracks = keep;
    if (s.driver === 'raf') s.timing = mergeDeep(s.timing, { duration: Math.min(400, num(s.timing.duration, 400)), delay: 0, repeat: 0 });
    else { s.scroll = mergeDeep(s.scroll, { pin: { enabled: false }, mode: s.scroll.mode === 'pin' || s.scroll.mode === 'horizontal' || s.scroll.mode === 'sticky' ? 'scrub' : s.scroll.mode }); }
    return s;
  }
  return null;
}

/* ---------------------------------------------------------------- engine */

function createEngine(project, opts) {
  opts = opts || {};
  var doc = opts.document || (typeof document !== 'undefined' ? document : null);
  if (!doc) throw new Error('MotionForge: no document to animate');
  var win = opts.window || doc.defaultView || (typeof window !== 'undefined' ? window : null);
  var root = opts.root || doc;
  var errors = [], warnings = [], listeners = {}, destroyed = false;
  var cfg = null, instances = [], drivers = {}, targetsInfo = {}, bp = 'desktop', reduced = false, splits = [], resolved = {};
  var mq = win && win.matchMedia ? win.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var resizeTimer = 0, resizeW = 0, hasLines = false, saved = null;

  function report(list, msg) { if (list.indexOf(msg) < 0) { list.push(msg); if (list.length > 100) list.shift(); } }
  function error(msg) { report(errors, msg); if (opts.onError) opts.onError(msg); emit('error', { message: msg }); }
  function warn(msg) { report(warnings, msg); emit('warning', { message: msg }); }
  function emit(type, data) { (listeners[type] || []).slice().forEach(function (fn) { try { fn(data); } catch (e) { /* listener errors never break animation */ } }); }

  var scheduler = createScheduler({
    raf: opts.raf || function (cb) { return win.requestAnimationFrame(cb); },
    caf: opts.caf || function (h) { return win.cancelAnimationFrame(h); },
    now: opts.now || function () { return win.performance ? win.performance.now() : Date.now(); },
    hidden: function () { return !!doc.hidden; },
    onError: function (e) { error('Runtime error: ' + (e && e.message ? e.message : e)); }
  });
  var renderer = createRenderer(win);
  var comp = createCompositor(renderer, warn);
  scheduler.setAfterFrame(function (dt, t) { comp.flush(); emit('frame', { dt: dt, t: t }); });
  function onVisibility() { if (!doc.hidden) scheduler.resume(); }
  doc.addEventListener('visibilitychange', onVisibility);

  /* ---- targets */
  function rootEl() { return root.nodeType === 9 ? (root.body || root.documentElement) : root; }
  function resolveTarget(id, seen) {
    if (resolved[id]) return resolved[id];
    var t = cfg.targetMap[id], res = { els: [], error: null };
    seen = seen || {};
    if (!t) { res.error = 'Unknown target'; return (resolved[id] = res); }
    if (seen[id]) { res.error = 'Group contains itself'; return res; }
    seen[id] = 1;
    try {
      if (t.kind === 'page') res.els = [rootEl()];
      else if (t.kind === 'group') {
        (t.members || []).forEach(function (m) { resolveTarget(m, seen).els.forEach(function (el) { if (res.els.indexOf(el) < 0) res.els.push(el); }); });
        if (!res.els.length) res.error = 'This group has no elements';
      } else if (!t.selector) res.error = 'No selector set';
      else {
        var list = toArray(root.querySelectorAll(t.selector));
        if (t.kind === 'children') { var kids = []; list.forEach(function (p) { toArray(p.children).forEach(function (c) { kids.push(c); }); }); list = kids; }
        else if (t.kind === 'element' || t.kind === 'section') list = list.slice(0, 1);
        res.els = list;
        if (!list.length) res.error = 'Nothing matches "' + t.selector + '"';
      }
    } catch (e) { res.error = 'Invalid selector "' + t.selector + '"'; }
    delete seen[id];
    return (resolved[id] = res);
  }

  /* ---- applying values (shared by every driver) */
  function applyInstance(inst, progress) {
    var els = inst.elements, tracks = inst.tracks, n = els.length, i, j, p;
    for (i = 0; i < n; i++) {
      p = progress === null ? null : typeof progress === 'function' ? progress(i, n) : progress;
      var el = els[i];
      for (j = 0; j < tracks.length; j++) {
        var tr = tracks[j];
        if (p === null || p === undefined) { comp.clear(el, tr.channel, inst.id); continue; }
        var v = sampleTrack(tr, p, inst.timing.easing, warn);
        if (v === undefined) continue;
        comp.set(el, tr.channel, inst.id, v, { mode: tr.mode || inst.composition, priority: inst.priority, weight: inst.weight, order: inst.order, unit: tr.unit });
      }
    }
  }

  /* ---- build */
  function breakpointOf(w) { var b = cfg.settings.breakpoints; return w <= b.mobile ? 'mobile' : w <= b.tablet ? 'tablet' : 'desktop'; }
  function prepare(raw) {
    var c = { settings: mergeDeep({ breakpoints: { tablet: 1024, mobile: 640 }, reducedMotion: 'disable' }, raw && raw.settings || {}), targets: (raw && raw.targets) || [], animations: (raw && raw.animations) || [], timelines: (raw && raw.timelines) || [] };
    c.targetMap = {};
    c.targets.forEach(function (t) { c.targetMap[t.id] = t; });
    return c;
  }
  function build() {
    resolved = {}; instances = []; targetsInfo = {}; hasLines = false;
    reduced = opts.reducedMotion === true ? true : opts.reducedMotion === false ? false : !!(mq && mq.matches);
    bp = breakpointOf(win ? win.innerWidth : 1280);
    var order = 0, defsByDriver = {};
    cfg.animations.forEach(function (raw) {
      order++;
      if (!raw || raw.enabled === false) return;
      var a = normalizeAnim(raw);
      a = applyResponsive(a, bp);
      if (!a) return;
      a = applyReducedMotion(a, raw.reducedMotion || cfg.settings.reducedMotion, reduced);
      if (!a) return;
      var tgt = resolveTarget(a.targetId);
      targetsInfo[a.targetId] = { count: tgt.els.length, error: tgt.error };
      if (tgt.error) { error('"' + (a.name || a.id) + '": ' + tgt.error); }
      if (!tgt.els.length) return;
      var els = tgt.els.slice();
      if (a.text && a.text.split && a.text.split !== 'none' && DRIVERS_TEXT()) {
        var units = [];
        try {
          els.forEach(function (el) { var sp = splitText(el, { mode: a.text.split, mask: !!a.text.mask }); if (splits.indexOf(el) < 0) splits.push(el); units = units.concat(sp.units); });
          if (a.text.split === 'lines') hasLines = true;
        } catch (err) { units = []; error('"' + (a.name || a.id) + '": could not split text (' + (err && err.message ? err.message : err) + ')'); }
        if (units.length) els = units;
      }
      var tracks = cleanTracks(a.tracks, warn, a.name || a.id);
      var n = els.length, st = a.stagger && a.stagger.each !== undefined || a.stagger && a.stagger.amount !== undefined ? a.stagger : null;
      var offsets = st ? staggerOrder(n, st) : els.map(function () { return 0; });
      var each = st ? num(st.each, 0) : 0, amount = st && isNum(st.amount) ? st.amount : each * Math.max(0, n - 1);
      var inst = {
        id: a.id, name: a.name, def: a, driver: a.driver, elements: els, tracks: tracks, timing: a.timing, offsets: offsets, order: order,
        priority: num(a.priority, 0), composition: a.composition, weight: num(a.weight, 1), timelineId: a.timelineId || 'main', lastT: 0,
        spreadMs: a.driver === 'raf' || (a.driver === 'scroll' && a.scroll.mode === 'trigger') ? Math.max(0, amount) : 0,
        spreadFrac: a.driver === 'scroll' && a.scroll.mode !== 'trigger' ? clamp(amount, 0, 0.9) : 0, scroll: a.scroll
      };
      inst.endTime = activeDuration(a.timing) + inst.spreadMs;
      if (a.driver === 'scroll') {
        var sc = a.scroll;
        if (sc.mode === 'horizontal') {
          inst.tracks = tracks.concat([{ channel: 'translateX', unit: 'px', keyframes: [{ t: 0, v: 0 }, { t: 1, v: 0 }], generated: true }]);
        }
        var trg = sc.trigger ? resolveTarget(sc.trigger) : null;
        inst.triggerElements = trg && trg.els.length ? trg.els : (sc.mode === 'horizontal' || sc.mode === 'sticky') && els[0] && els[0].parentElement ? [els[0].parentElement] : null;
        if (trg && trg.error) error('"' + (a.name || a.id) + '" trigger: ' + trg.error);
        var pt = sc.pin && sc.pin.target ? resolveTarget(sc.pin.target) : null;
        inst.pinElements = pt && pt.els.length ? pt.els : null;
      }
      var driverName = a.driver === 'scroll' ? 'scroll' : 'raf';
      if (a.driver === 'scroll' && a.scroll.mode === 'trigger') inst.needsRaf = true;
      (defsByDriver[driverName] = defsByDriver[driverName] || []).push(inst);
      instances.push(inst);
    });
    // drivers
    var names = Object.keys(DRIVERS);
    if (!defsByDriver.raf && (defsByDriver.scroll || []).some(function (i) { return i.needsRaf; }) && DRIVERS.raf) defsByDriver.raf = [];
    var baseCtx = { win: win, doc: doc, root: root, comp: comp, renderer: renderer, scheduler: scheduler, applyInstance: applyInstance, emit: emit, error: error, warn: warn, refreshDelay: 100, timelines: cfg.timelines, autoplay: opts.autoplay };
    drivers = {};
    Object.keys(defsByDriver).forEach(function (name) {
      if (!DRIVERS[name]) { error('This runtime was built without the "' + name + '" driver. Re-export with it included.'); return; }
      var dctx = Object.assign({}, baseCtx, { instances: defsByDriver[name] });
      drivers[name] = DRIVERS[name](dctx);
    });
    if (drivers.raf) drivers.raf.start();
    comp.flush();
    emit('build', { breakpoint: bp, reduced: reduced });
  }
  function DRIVERS_TEXT() { if (typeof splitText !== 'function') { warn('This runtime was built without text splitting.'); return false; } return true; }
  function teardown() {
    Object.keys(drivers).forEach(function (k) { drivers[k].destroy(); });
    drivers = {};
    instances.forEach(function (i) { comp.clearOwner(i.id); });
    comp.flush();
    if (typeof splitText === 'function') splits.forEach(function (el) { if (el.__mfSplit) el.__mfSplit.revert(); });
    splits = [];
    renderer.release();
  }
  /** Remember where the main timeline is, so rebuilding (breakpoint change, update, reduced-motion toggle) never loses the playhead. */
  function capture() { var m = drivers.raf && drivers.raf.main; if (m) saved = { time: m.time, playing: m.playing, dir: m.dir }; }
  function restore() {
    var m = drivers.raf && drivers.raf.main;
    if (!m || !saved) return;
    m.seek(saved.time); m.dir = saved.dir;
    if (saved.playing) m.resume(); else m.pause();
    comp.flush();
  }
  function rebuild() { capture(); teardown(); build(); restore(); }
  function onMq() { if (opts.reducedMotion === undefined || opts.reducedMotion === 'auto') rebuild(); }
  if (mq && mq.addEventListener) mq.addEventListener('change', onMq);
  function onResize() {
    if (resizeTimer) win.clearTimeout(resizeTimer);
    resizeTimer = win.setTimeout(function () {
      resizeTimer = 0;
      var w = win.innerWidth, changed = breakpointOf(w) !== bp;
      if (changed || (hasLines && Math.abs(w - resizeW) > 1)) { resizeW = w; rebuild(); } else resizeW = w;
    }, 150);
  }
  if (win && win.addEventListener) { win.addEventListener('resize', onResize); resizeW = win.innerWidth; }

  cfg = prepare(project);
  build();

  /* ---- public API */
  function raf() { return drivers.raf; }
  var api = {
    version: ENGINE_VERSION,
    play: function (id) { if (raf()) raf().play(id); return api; },
    pause: function (id) { if (raf()) raf().pause(id); return api; },
    resume: function (id) { if (raf()) raf().resume(id); return api; },
    stop: function (id) { if (raf()) raf().stop(id); comp.flush(); return api; },
    restart: function (id) { if (raf()) raf().restart(id); return api; },
    reverse: function (id) { if (raf()) raf().reverse(id); return api; },
    seek: function (ms, id) { if (raf()) raf().seek(ms, id); comp.flush(); return api; },
    setSpeed: function (s, id) { if (raf()) raf().setSpeed(s, id); return api; },
    /** Re-measure the page (scroll ranges, pins) and re-evaluate everything. */
    refresh: function () { if (hasLines) rebuild(); else { renderer.rebase(); comp.markAllDirty(); if (drivers.scroll) drivers.scroll.refresh(); if (drivers.raf) drivers.raf.refresh(); comp.flush(); } return api; },
    /** Scroll the page (or the animation's scroller) to a 0..1 position of the page, or of one animation's range. */
    scrollTo: function (p, animId) { if (drivers.scroll) drivers.scroll.scrollToProgress(p, animId); return api; },
    update: function (next) { cfg = prepare(next); rebuild(); return api; },
    setReducedMotion: function (v) { opts.reducedMotion = v; rebuild(); return api; },
    getScrollRange: function (id) { var d = drivers.scroll; if (!d) return null; for (var i = 0; i < d.entries.length; i++) if (d.entries[i].inst.id === id) { var s = d.entryState(d.entries[i]); return { start: s.start, end: s.end }; } return null; },
    getState: function () {
      var out = { time: 0, duration: 0, playing: false, speed: 1, direction: 1, breakpoint: bp, reducedMotion: reduced, scroll: { y: 0, max: 0, progress: 0 }, animations: {}, targets: targetsInfo, errors: errors.slice(), warnings: warnings.slice() };
      if (drivers.raf) drivers.raf.state(out);
      if (drivers.scroll) drivers.scroll.state(out);
      instances.forEach(function (inst) {
        var s = { driver: inst.driver, elements: inst.elements.length };
        if (inst.driver === 'scroll' && drivers.scroll) {
          var e = drivers.scroll.entries.filter(function (x) { return x.inst === inst; })[0];
          if (e) { var es = drivers.scroll.entryState(e); s.phase = es.phase; s.progress = es.progress; s.range = { start: es.start, end: es.end }; s.inView = es.inView; s.pinned = es.pinned; if (es.error) s.error = es.error; }
        } else {
          var ts = timingState(inst.timing, inst.lastT - (inst.offsets[0] || 0) * inst.spreadMs);
          s.phase = ts.phase; s.progress = ts.progress;
        }
        out.animations[inst.id] = s;
      });
      return out;
    },
    /** Final composed value of a channel on the first element of a target (for tests and the inspector). */
    valueOf: function (targetId, channel) { var t = resolveTarget(targetId); return t.els[0] ? comp.resolve(t.els[0], channel) : undefined; },
    elementsOf: function (targetId) { return resolveTarget(targetId).els.slice(); },
    on: function (type, fn) { (listeners[type] = listeners[type] || []).push(fn); return function () { var l = listeners[type] || []; var i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); }; },
    destroy: function () {
      if (destroyed) return; destroyed = true;
      if (resizeTimer) win.clearTimeout(resizeTimer);
      teardown(); scheduler.destroy();
      doc.removeEventListener('visibilitychange', onVisibility);
      if (win && win.removeEventListener) win.removeEventListener('resize', onResize);
      if (mq && mq.removeEventListener) mq.removeEventListener('change', onMq);
      listeners = {};
    }
  };
  return api;
}

var MF_API = {
  version: ENGINE_VERSION,
  create: createEngine,
  registerEasing: registerEasing,
  easing: resolveEasing,
  channels: CHANNELS,
  /** Internals exposed for tests and tooling. Not a stable API. */
  internals: {
    cubicBezier: cubicBezier, springEase: springEase, bounceEase: bounceEase, elasticEase: elasticEase, inertiaEase: inertiaEase, stepsEase: stepsEase,
    parseColor: parseColor, formatColor: formatColor, sampleTrack: sampleTrack, timingState: timingState, activeDuration: activeDuration, staggerOrder: staggerOrder,
    createCompositor: createCompositor, composeStyle: composeStyle, createScheduler: createScheduler, normalizeAnim: normalizeAnim, applyResponsive: applyResponsive,
    applyReducedMotion: applyReducedMotion, nestedTime: nestedTime, cleanTracks: cleanTracks, channelInfo: channelInfo,
    computeScrollRange: typeof computeScrollRange === 'function' ? computeScrollRange : null, scrollProgress: typeof scrollProgress === 'function' ? scrollProgress : null,
    phaseOfProgress: typeof phaseOfProgress === 'function' ? phaseOfProgress : null, phaseEvents: typeof phaseEvents === 'function' ? phaseEvents : null,
    splitText: typeof splitText === 'function' ? splitText : null
  }
};
