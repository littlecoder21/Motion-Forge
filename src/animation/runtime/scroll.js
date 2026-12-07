/*
 * MotionForge animation runtime: scroll driver
 * ------------------------------------------------------------------------------------------------
 * Scroll positions are read once per frame (read phase), every entry is evaluated from its cached, measured range,
 * and all DOM writes go through the compositor + renderer (write phase), batched in the scheduler.
 *
 * Trigger detection is computed from the measured ranges, not from IntersectionObserver, because ranges carry offsets,
 * pin distances and scrub spans that an intersection test cannot express. IntersectionObserver is used for the
 * `inView` flag that the editor shows. Pinning has its own layout manager (spacer + fixed/transform positioning),
 * and entries are measured in document order so a pin above pushes down everything after it.
 */

/* ---------------------------------------------------------------- pure maths (unit tested) */

function scrollPosOf(spec, tr, vh) { return tr.top + spec.trigger * tr.size - spec.viewport * vh + spec.offset; }

/** Scroll range of an entry: { start, end } in scroll pixels. */
function computeScrollRange(sc, tr, vh, maxScroll) {
  if (sc.mode === 'progress') return { start: 0, end: Math.max(1, maxScroll) };
  var start = scrollPosOf(sc.start, tr, vh), end;
  if (sc.end.mode === 'distance') {
    var d = num(sc.end.distance, 100), u = sc.end.unit;
    end = start + (u === 'px' ? d : u === 'vh' ? d * vh / 100 : d * tr.size / 100);
  } else end = scrollPosOf(sc.end, tr, vh);
  if (!(end > start)) end = start + 1;
  return { start: start, end: end };
}
/** Raw (unclamped) progress through a range, remapped by an optional [from, to] span of that range. */
function scrollProgress(pos, start, end, span) {
  var raw = (pos - start) / (end - start);
  if (!span) return raw;
  var a = span[0], b = span[1];
  return b > a ? (raw - a) / (b - a) : (raw >= a ? 1 : 0);
}
function phaseOfProgress(raw) { return raw < 0 ? 'before' : raw > 1 ? 'after' : 'inside'; }

/** Events fired when moving between phases, in order. */
function phaseEvents(prev, next) {
  if (prev === next) return [];
  if (prev === 'before' && next === 'inside') return ['enter'];
  if (prev === 'inside' && next === 'after') return ['leave'];
  if (prev === 'before' && next === 'after') return ['enter', 'leave'];
  if (prev === 'after' && next === 'inside') return ['enterBack'];
  if (prev === 'inside' && next === 'before') return ['leaveBack'];
  return ['enterBack', 'leaveBack'];
}

/* ---------------------------------------------------------------- scrollers */

function createScroller(ctx, selector, axis) {
  var win = ctx.win, doc = ctx.doc, el = selector ? ctx.root.querySelector ? ctx.root.querySelector(selector) : null : null;
  var s = { el: el, isWindow: !el, axis: axis, key: (selector || '') + '|' + axis, pos: 0, prev: 0, dir: 1, view: 0, max: 0, entries: [], onScroll: null };
  s.read = function () {
    var vertical = axis === 'y', de = doc.documentElement;
    if (s.isWindow) {
      s.view = vertical ? win.innerHeight : win.innerWidth;
      s.max = Math.max(0, (vertical ? de.scrollHeight : de.scrollWidth) - s.view);
      s.pos = vertical ? (win.pageYOffset || de.scrollTop || 0) : (win.pageXOffset || de.scrollLeft || 0);
    } else {
      s.view = vertical ? el.clientHeight : el.clientWidth;
      s.max = Math.max(0, (vertical ? el.scrollHeight : el.scrollWidth) - s.view);
      s.pos = vertical ? el.scrollTop : el.scrollLeft;
    }
    if (s.pos !== s.prev) { s.dir = s.pos > s.prev ? 1 : -1; s.prev = s.pos; }
    return s.pos;
  };
  /** Position and size of an element along the scroll axis, in scroll coordinates. */
  s.measure = function (node) {
    var r = node.getBoundingClientRect(), vertical = axis === 'y';
    var start = vertical ? r.top : r.left, size = vertical ? r.height : r.width;
    if (s.isWindow) return { top: start + (vertical ? (win.pageYOffset || 0) : (win.pageXOffset || 0)), size: size, cross: vertical ? r.left : r.top, crossSize: vertical ? r.width : r.height };
    var sr = el.getBoundingClientRect();
    return { top: start - (vertical ? sr.top : sr.left) + (vertical ? el.scrollTop : el.scrollLeft), size: size, cross: vertical ? r.left : r.top, crossSize: vertical ? r.width : r.height };
  };
  s.scrollTo = function (p) {
    if (s.isWindow) { if (axis === 'y') win.scrollTo(win.pageXOffset || 0, p); else win.scrollTo(p, win.pageYOffset || 0); }
    else if (axis === 'y') el.scrollTop = p; else el.scrollLeft = p;
  };
  s.target = s.isWindow ? win : el;
  return s;
}

/* ---------------------------------------------------------------- pin layout manager */

var PIN_PROPS = ['position', 'top', 'left', 'width', 'height', 'margin', 'box-sizing', 'translate', 'z-index'];

function hasContainingBlockAncestor(win, el) {
  var de = win.document.documentElement;
  for (var n = el.parentElement; n && n !== de; n = n.parentElement) {
    var cs = win.getComputedStyle(n);
    if ((cs.transform && cs.transform !== 'none') || (cs.perspective && cs.perspective !== 'none') || (cs.filter && cs.filter !== 'none') ||
      /transform|perspective|filter/.test(cs.willChange || '') || /paint|layout|strict|content/.test(cs.contain || '')) return true;
  }
  return false;
}

/**
 * Pins one element for a scroll range. The element lives inside a spacer that reserves the pinned distance, and is
 * switched between three states: before (normal flow), active (fixed to the viewport, or translated inside a custom
 * scroller) and after (parked at the bottom of the spacer).
 */
function createPin(ctx, el, cfg, scroller) {
  var win = ctx.win, doc = ctx.doc, pin = { el: el, spacer: null, state: '', saved: null, built: false, type: 'fixed', start: 0, end: 0, top: 0, left: 0, w: 0, h: 0 };
  function save() { pin.saved = {}; PIN_PROPS.forEach(function (p) { pin.saved[p] = el.style.getPropertyValue(p); }); }
  function restoreProps() { if (!pin.saved) return; PIN_PROPS.forEach(function (p) { if (pin.saved[p]) el.style.setProperty(p, pin.saved[p]); else el.style.removeProperty(p); }); }
  pin.revert = function () {
    if (!pin.built) return;
    restoreProps();
    if (pin.spacer && pin.spacer.parentNode) { pin.spacer.parentNode.insertBefore(el, pin.spacer); pin.spacer.parentNode.removeChild(pin.spacer); }
    pin.spacer = null; pin.built = false; pin.state = ''; pin.saved = null;
  };
  /** Measure the element in its natural place and wrap it. `range` = { start, end } in scroll pixels. */
  pin.build = function (range) {
    pin.revert();
    var cs = win.getComputedStyle(el), r = el.getBoundingClientRect(), m = scroller.measure(el), parent = el.parentNode;
    var dist = Math.max(0, range.end - range.start), pos = cs.position;
    save();
    pin.start = range.start; pin.end = range.end;
    pin.w = r.width; pin.h = r.height;
    pin.type = cfg.type === 'transform' || !scroller.isWindow || (cfg.type !== 'fixed' && hasContainingBlockAncestor(win, el)) ? 'transform' : 'fixed';
    pin.top = m.top - range.start;                                        // where the element sits in the viewport when pinned
    pin.left = r.left;
    var sp = doc.createElement('div');
    sp.setAttribute('class', 'mf-pin-spacer');
    var inline = cs.display === 'inline-block' || cs.display === 'inline';
    var css = 'position:relative;box-sizing:border-box;display:' + (inline ? 'inline-block' : 'block') + ';width:' + r.width + 'px;margin:' + cs.margin + ';';
    var extra = cfg.spacing === 'none' ? 0 : dist;
    css += cfg.spacing === 'padding' ? 'height:' + r.height + 'px;padding-bottom:' + extra + 'px;box-sizing:content-box;' : 'height:' + (r.height + extra) + 'px;';
    if (cs.flexGrow !== undefined && parent && parent.nodeType === 1 && /flex|grid/.test(win.getComputedStyle(parent).display)) css += 'flex:' + (cs.flex || '0 0 auto') + ';align-self:' + (cs.alignSelf || 'auto') + ';order:' + (cs.order || '0') + ';';
    sp.setAttribute('style', css);
    parent.insertBefore(sp, el);
    sp.appendChild(el);
    el.style.setProperty('margin', '0');
    if (pos === 'static') el.style.setProperty('position', 'relative');
    pin.spacer = sp; pin.built = true; pin.state = '';
    pin.update(scroller.pos, true);
    return pin;
  };
  pin.update = function (pos, force) {
    if (!pin.built) return;
    var dist = Math.max(0, pin.end - pin.start);
    var state = pos < pin.start ? 'before' : pos > pin.end ? 'after' : 'active';
    if (pin.type === 'transform') {
      var y = clamp(pos - pin.start, 0, dist), key = state === 'before' ? 'before' : state + ':' + y;
      if (key === pin.state && !force) return;
      pin.state = key;
      var v = scroller.axis === 'y' ? '0px ' + y + 'px' : y + 'px 0px';
      if (state === 'before') el.style.removeProperty('translate'); else el.style.setProperty('translate', v);
      return;
    }
    if (state === pin.state && !force) return;
    pin.state = state;
    var st = el.style;
    if (state === 'before') {
      ['top', 'left', 'width', 'height', 'box-sizing', 'z-index'].forEach(function (p) { if (pin.saved[p]) st.setProperty(p, pin.saved[p]); else st.removeProperty(p); });
      if (pin.saved['position']) st.setProperty('position', pin.saved['position']); else if (win.getComputedStyle(pin.spacer).position) st.removeProperty('position');
      if (scroller.axis === 'y') st.removeProperty('translate');
    } else if (state === 'active') {
      st.setProperty('position', 'fixed'); st.setProperty('top', pin.top + 'px'); st.setProperty('left', pin.left + 'px');
      st.setProperty('width', pin.w + 'px'); st.setProperty('height', pin.h + 'px'); st.setProperty('box-sizing', 'border-box');
    } else {
      st.setProperty('position', 'absolute'); st.setProperty('top', dist + 'px'); st.setProperty('left', '0px');
      st.setProperty('width', pin.w + 'px'); st.setProperty('height', pin.h + 'px'); st.setProperty('box-sizing', 'border-box');
    }
  };
  return pin;
}

/* ---------------------------------------------------------------- driver */

DRIVERS.scroll = function (ctx) {
  var win = ctx.win, doc = ctx.doc;
  var entries = [], scrollers = {}, listeners = [], timers = [], refreshing = false, destroyed = false, io = null, mo = null, ro = null;
  var task = null;

  function scrollerFor(cfg) {
    var key = (cfg.container || '') + '|' + cfg.axis;
    if (!scrollers[key]) {
      var s = createScroller(ctx, cfg.container, cfg.axis);
      if (cfg.container && !s.el) ctx.error('Scroll container "' + cfg.container + '" matched nothing; using the page scroll instead.');
      s.onScroll = function () { task && task.wake(); };
      s.target.addEventListener('scroll', s.onScroll, { passive: true });
      scrollers[key] = s;
    }
    return scrollers[key];
  }

  /* ---- entries */
  ctx.instances.forEach(function (inst) {
    var cfg = inst.scroll, scroller = scrollerFor(cfg);
    var entry = { inst: inst, cfg: cfg, scroller: scroller, trigger: null, pin: null, start: 0, end: 1, phase: null, p: null, hold: null, pb: null, dist: 0, inView: false, error: null, stickyEl: null, stickySaved: null };
    entry.trigger = (inst.triggerElements && inst.triggerElements[0]) || inst.elements[0] || null;
    if (cfg.mode === 'trigger') {
      var node = { id: inst.id + ':trigger', parentId: null, offset: 0, speed: 1, loop: 0, yoyo: false, instances: [inst], children: [] };
      entry.pb = createPlayback(ctx, node, {});
    }
    if (!entry.trigger) entry.error = 'No element to trigger from';
    if ((cfg.mode === 'pin' || cfg.mode === 'horizontal' || cfg.pin.enabled) && entry.trigger) {
      var pinEl = (inst.pinElements && inst.pinElements[0]) || entry.trigger;
      entry.pin = createPin(ctx, pinEl, cfg.pin, scroller);
    }
    scrollers[scroller.key].entries.push(entry);
    entries.push(entry);
  });

  /* ---- measurement and layout (the only place that reads layout) */
  function measureEntry(e, sc) {
    var tr = e.trigger ? sc.measure(e.trigger) : { top: 0, size: 0 };
    if (e.cfg.mode === 'horizontal' && e.trigger) {
      var track = e.inst.elements[0], viewW = e.pin ? e.pin.el.clientWidth || sc.view : sc.view;
      e.dist = Math.max(0, (track ? track.scrollWidth : 0) - viewW) + num(e.cfg.horizontal.extra, 0);
      var tk = e.inst.tracks.filter(function (t) { return t.generated; })[0];
      if (tk) tk.keyframes[1].v = -e.dist;
      var r0 = computeScrollRange(Object.assign({}, e.cfg, { end: { mode: 'distance', distance: e.dist, unit: 'px' } }), tr, sc.view, sc.max);
      return r0;
    }
    if (e.cfg.mode === 'sticky' && e.trigger) {
      var el = e.inst.elements[0], top = num(e.cfg.sticky.top, 0), h = el ? el.getBoundingClientRect().height : 0;
      return { start: tr.top - top, end: Math.max(tr.top - top + 1, tr.top + tr.size - h - top) };
    }
    return computeScrollRange(e.cfg, tr, sc.view, sc.max);
  }
  function refreshAll() {
    if (destroyed || refreshing) return;
    refreshing = true;
    try {
      var sc;
      for (var k in scrollers) { sc = scrollers[k]; sc.read(); }
      // 1. back to natural layout
      entries.forEach(function (e) { if (e.pin) e.pin.revert(); if (e.stickyEl) { e.stickyEl.style.removeProperty('position'); e.stickyEl.style.removeProperty('top'); if (e.stickySaved) { if (e.stickySaved[0]) e.stickyEl.style.setProperty('position', e.stickySaved[0]); if (e.stickySaved[1]) e.stickyEl.style.setProperty('top', e.stickySaved[1]); } } });
      ctx.renderer.rebase();                                                // measure the page as the author wrote it, not mid-animation
      // 2. document order
      var order = entries.filter(function (e) { return e.trigger; }).map(function (e) { return { e: e, top: e.scroller.measure(e.trigger).top }; });
      order.sort(function (a, b) { return a.top - b.top; });
      // 3. measure, then pin; each pin reserves its spacer before the next entry is measured
      order.forEach(function (o) {
        var e = o.e, sc2 = e.scroller;
        if (e.cfg.mode === 'sticky') {
          e.stickyEl = e.inst.elements[0];
          if (e.stickyEl && !e.stickySaved) e.stickySaved = [e.stickyEl.style.getPropertyValue('position'), e.stickyEl.style.getPropertyValue('top')];
          if (e.stickyEl) { e.stickyEl.style.setProperty('position', 'sticky'); e.stickyEl.style.setProperty('top', num(e.cfg.sticky.top, 0) + 'px'); }
        }
        var range = measureEntry(e, sc2);
        e.start = range.start; e.end = range.end;
        if (e.pin) e.pin.build(range);
        if (e.inst.elements.length && (e.cfg.mode === 'horizontal')) { /* range already includes distance */ }
      });
      // 4. current state. The first measurement snaps; later ones keep an in-flight smoothed value instead of jumping.
      for (var k2 in scrollers) { sc = scrollers[k2]; sc.read(); sc.entries.forEach(function (e) { update(e, sc.pos, 0, !e.measured); e.measured = true; }); }
      observe();
    } catch (err) { ctx.error('Scroll refresh failed: ' + (err && err.message ? err.message : err)); }
    refreshing = false;
    ctx.comp.markAllDirty(); ctx.comp.flush();
    ctx.emit('refresh', {});
  }

  /* ---- per-frame evaluation */
  function runAction(e, name) {
    var pb = e.pb, a = e.cfg.actions[name];
    if (!pb || !a || a === 'none') return;
    if (a === 'play') pb.play(true); else if (a === 'pause') pb.pause(); else if (a === 'resume') pb.resume();
    else if (a === 'reverse') pb.reverse(); else if (a === 'restart') pb.restart(); else if (a === 'reset') pb.reset(); else if (a === 'complete') pb.complete();
  }
  function update(e, pos, dt, instant) {
    if (e.error || !e.inst.elements.length && !e.pb) return false;
    var cfg = e.cfg, raw = scrollProgress(pos, e.start, e.end, cfg.span), phase = phaseOfProgress(raw);
    if (e.pin) e.pin.update(pos);
    if (cfg.mode === 'trigger') {
      var prev = e.phase; e.phase = phase;
      if (prev === null) {
        e.pb.seek(0);
        if (phase !== 'before') { runAction(e, 'enter'); if (phase === 'after') runAction(e, 'leave'); }
        return false;
      }
      phaseEvents(prev, phase).forEach(function (ev) {
        var back = ev === 'enterBack' || ev === 'leaveBack';
        if ((back && cfg.direction === 'down') || (!back && cfg.direction === 'up')) return;
        runAction(e, ev);
      });
      return false;
    }
    e.phase = phase;
    var fill = e.inst.timing.fill, P;
    if (phase === 'before') P = fill === 'backwards' || fill === 'both' ? 0 : null;
    else if (phase === 'after') P = fill === 'forwards' || fill === 'both' ? 1 : null;
    else P = raw;
    if (P !== null && cfg.direction !== 'both') {
      if (e.hold === null) e.hold = P;
      e.hold = cfg.direction === 'down' ? Math.max(e.hold, P) : Math.min(e.hold, P);
      P = e.hold;
    }
    var more = false;
    if (P === null) e.p = null;
    else if (e.p === null || instant || !(cfg.smooth > 0)) e.p = P;
    else {
      e.p += (P - e.p) * (1 - Math.exp(-dt / (cfg.smooth * 1000 / 3)));
      if (Math.abs(P - e.p) < 0.0005) e.p = P; else more = true;
    }
    var inst = e.inst, spread = inst.spreadFrac;
    ctx.applyInstance(inst, e.p === null ? null : function (i) { return spread > 0 ? clamp((e.p - inst.offsets[i] * spread) / (1 - spread), 0, 1) : e.p; });
    return more;
  }
  function tick(dt) {
    var more = false;
    for (var k in scrollers) {
      var sc = scrollers[k]; sc.read();
      for (var i = 0; i < sc.entries.length; i++) if (update(sc.entries[i], sc.pos, dt, false)) more = true;
    }
    return more;
  }
  task = ctx.scheduler.add(tick, false);

  /* ---- keeping measurements honest */
  var firstRefresh = true, pending = 0;
  function schedule(delay) {
    if (destroyed) return;
    if (pending) win.clearTimeout(pending);
    pending = win.setTimeout(function () { pending = 0; refreshAll(); task.wake(); }, delay === undefined ? ctx.refreshDelay : delay);
  }
  var rc = entries.length ? entries[0].cfg.refresh : { resize: true, fonts: true, images: true, mutations: false };
  function on(target, type, fn, opt) { target.addEventListener(type, fn, opt); listeners.push([target, type, fn, opt]); }
  var anyRefresh = function (k) { return entries.some(function (e) { return e.cfg.refresh[k]; }); };
  if (anyRefresh('resize')) {
    on(win, 'resize', function () { schedule(); });
    on(win, 'orientationchange', function () { schedule(); });
    if (typeof win.ResizeObserver === 'function') {
      var lastW = 0, lastH = 0;
      ro = new win.ResizeObserver(function () {
        if (refreshing) return;
        var b = doc.body && doc.body.getBoundingClientRect ? doc.body.getBoundingClientRect() : null;
        if (b && (Math.round(b.width) !== lastW || Math.round(b.height) !== lastH)) { lastW = Math.round(b.width); lastH = Math.round(b.height); schedule(); }
      });
      if (doc.body) { ro.observe(doc.body); var bb = doc.body.getBoundingClientRect(); lastW = Math.round(bb.width); lastH = Math.round(bb.height); }
    }
  }
  on(win, 'load', function () { schedule(0); });
  if (anyRefresh('fonts') && doc.fonts && doc.fonts.ready && doc.fonts.ready.then) doc.fonts.ready.then(function () { schedule(); });
  if (anyRefresh('images') && doc.images) toArray(doc.images).forEach(function (img) { if (!img.complete) on(img, 'load', function () { schedule(); }, { once: true }); });
  if (anyRefresh('mutations') && typeof win.MutationObserver === 'function' && doc.body) {
    mo = new win.MutationObserver(function (list) {
      if (refreshing) return;
      for (var i = 0; i < list.length; i++) { var t = list[i].target; if (t && t.className && /mf-pin-spacer|mf-split|mf-char|mf-word|mf-line/.test(String(t.className))) continue; schedule(); return; }
    });
    mo.observe(doc.body, { childList: true, subtree: true, characterData: true });
  }
  function observe() {
    if (io || typeof win.IntersectionObserver !== 'function') return;
    io = new win.IntersectionObserver(function (list) {
      list.forEach(function (it) { entries.forEach(function (e) { if ((e.trigger === it.target) || (e.pin && e.pin.spacer === it.target)) e.inView = it.isIntersecting; }); });
    }, { rootMargin: '0px' });
    entries.forEach(function (e) { if (e.trigger) io.observe(e.trigger); });
  }
  doc.addEventListener('visibilitychange', function () { if (!doc.hidden) schedule(0); });

  refreshAll();
  task.wake();

  return {
    entries: entries,
    refresh: function () { refreshAll(); task.wake(); },
    scrollToProgress: function (p, id) {
      var e = id ? entries.filter(function (x) { return x.inst.id === id; })[0] : null, sc = e ? e.scroller : scrollers[Object.keys(scrollers)[0]];
      if (!sc) { var w = createScroller(ctx, '', 'y'); w.read(); sc = w; }
      sc.read();
      var target = e ? e.start + clamp(p, 0, 1) * (e.end - e.start) : clamp(p, 0, 1) * sc.max;
      sc.scrollTo(target); sc.read(); task.wake();
    },
    state: function (out) {
      out.scroll = { y: 0, max: 0, progress: 0 };
      var first = scrollers[Object.keys(scrollers)[0]];
      if (first) { first.read(); out.scroll = { y: first.pos, max: first.max, progress: first.max > 0 ? first.pos / first.max : 0 }; }
    },
    entryState: function (e) { return { start: e.start, end: e.end, phase: e.phase, progress: e.p, inView: e.inView, pinned: e.pin ? e.pin.state : null, error: e.error }; },
    destroy: function () {
      destroyed = true;
      if (pending) win.clearTimeout(pending);
      listeners.forEach(function (l) { l[0].removeEventListener(l[1], l[2], l[3]); });
      for (var k in scrollers) scrollers[k].target.removeEventListener('scroll', scrollers[k].onScroll);
      if (io) io.disconnect(); if (mo) mo.disconnect(); if (ro) ro.disconnect();
      entries.forEach(function (e) {
        if (e.pb) e.pb.destroy();
        if (e.pin) e.pin.revert();
        if (e.stickyEl) { e.stickyEl.style.removeProperty('position'); e.stickyEl.style.removeProperty('top'); if (e.stickySaved) { if (e.stickySaved[0]) e.stickyEl.style.setProperty('position', e.stickySaved[0]); if (e.stickySaved[1]) e.stickyEl.style.setProperty('top', e.stickySaved[1]); } }
      });
      task.remove();
    }
  };
};
