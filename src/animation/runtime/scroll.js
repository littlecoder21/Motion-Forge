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
 *
 * Container transitions ("move this element from that container into this one") have three movement strategies:
 *   flip      the real element stays where it is and is moved with translate / scale / rotate. Cheapest and the most
 *             faithful, but an ancestor with overflow:hidden or a stacking context can hide it on the way.
 *   overlay   a snapshot of the element travels in a flight layer that sits above the page, so nothing can clip it.
 *             The real element stays in place (hidden) so the layout never changes.
 *   reparent  like overlay, and when the journey ends the real element is moved into the destination container
 *             (same node: listeners, form state and identity survive) and moved back when scrolling back.
 *   auto      flip when the path is clear, overlay when an ancestor would clip or cover the element.
 * All geometry is measured once per refresh in one coordinate space (document pixels, or scroller-content pixels for
 * a custom scroller), never mid-animation, so scroll position cannot leak into the numbers.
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
  var entries = [], scrollers = {}, listeners = [], timers = [], refreshing = false, destroyed = false, io = null, mo = null, ro = null, geoRo = null, geoSizes = null;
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

  /* ================================================================ container transitions */

  function alignedRect(container, alignment, elSize, width, height, offsetX, offsetY) {
    var cr = container.getBoundingClientRect();
    var w = isNum(width) && width > 0 ? width : (elSize ? elSize.width : cr.width);
    var h = isNum(height) && height > 0 ? height : (elSize ? elSize.height : cr.height);
    var x = alignment === 'start' ? cr.left : alignment === 'end' ? cr.right - w : cr.left + (cr.width - w) / 2;
    var y = alignment === 'start' ? cr.top : alignment === 'end' ? cr.bottom - h : cr.top + (cr.height - h) / 2;
    return { left: x + num(offsetX, 0), top: y + num(offsetY, 0), width: w, height: h };
  }

  function fitRect(rect, bounds, alignment) {
    if (!(rect.width > 0) || !(rect.height > 0) || !(bounds.width > 0) || !(bounds.height > 0)) return bounds;
    var scale = Math.min(bounds.width / rect.width, bounds.height / rect.height);
    var width = rect.width * scale, height = rect.height * scale;
    return {
      left: alignment === 'start' ? bounds.left : alignment === 'end' ? bounds.left + bounds.width - width : bounds.left + (bounds.width - width) / 2,
      top: alignment === 'start' ? bounds.top : alignment === 'end' ? bounds.top + bounds.height - height : bounds.top + (bounds.height - height) / 2,
      width: width,
      height: height
    };
  }

  function matrixOf(transform) {
    var a = 1, b = 0, c = 0, d = 1;
    if (transform && transform !== 'none') {
      var m = /^matrix\(([^)]+)\)$/.exec(transform);
      if (m) {
        var values = m[1].split(',').map(parseFloat);
        if (values.length === 6 && values.every(isNum)) { a = values[0]; b = values[1]; c = values[2]; d = values[3]; }
      } else {
        m = /^matrix3d\(([^)]+)\)$/.exec(transform);
        if (m) {
          var v = m[1].split(',').map(parseFloat);
          if (v.length === 16 && v.every(isNum)) { a = v[0]; b = v[1]; c = v[4]; d = v[5]; }
        }
      }
    }
    return { a: a, b: b, c: c, d: d };
  }
  function parseAngle(str) {
    var angle = (str || 'none').trim().split(/\s+/).pop();
    if (!angle || angle === 'none') return 0;
    var deg = parseFloat(angle) || 0;
    if (/rad$/.test(angle)) deg = deg * 180 / Math.PI;
    if (/turn$/.test(angle)) deg *= 360;
    return deg;
  }
  function parseScale(str) {
    var p = (str || 'none').trim().split(/\s+/);
    if (p[0] === 'none') return { x: 1, y: 1 };
    var x = parseFloat(p[0]); if (!isNum(x)) x = 1;
    var y = p.length > 1 ? parseFloat(p[1]) : x; if (!isNum(y)) y = x;
    return { x: x, y: y };
  }

  /** The linear part (a, b, c, d) of an element's whole transform, individual properties included. */
  function linearMatrix(el) {
    var cs = win.getComputedStyle(el), m = matrixOf(cs.transform || cs.webkitTransform);
    var sc = parseScale(cs.scale), a = m.a * sc.x, b = m.b * sc.x, c = m.c * sc.y, d = m.d * sc.y;
    var rotate = (cs.rotate || 'none').trim().split(/\s+/);
    if (rotate[0] !== 'none' && (rotate.length === 1 || rotate[0] === 'z')) {
      var rad = parseAngle(cs.rotate) * Math.PI / 180, co = Math.cos(rad), si = Math.sin(rad);
      var na = co * a - si * b, nb = si * a + co * b, nc = co * c - si * d, nd = si * c + co * d;
      a = na; b = nb; c = nc; d = nd;
    }
    return { a: a, b: b, c: c, d: d };
  }

  /** Converts a viewport-space delta into the element's local coordinates (undoes every ancestor transform). */
  function localDelta(el, dx, dy) {
    var total = { a: 1, b: 0, c: 0, d: 1 };
    for (var parent = el.parentElement; parent; parent = parent.parentElement) {
      var m = linearMatrix(parent);
      total = {
        a: m.a * total.a + m.c * total.b,
        b: m.b * total.a + m.d * total.b,
        c: m.a * total.c + m.c * total.d,
        d: m.b * total.c + m.d * total.d
      };
    }
    var det = total.a * total.d - total.b * total.c;
    if (Math.abs(det) < 1e-8) return { x: dx, y: dy };
    return { x: (total.d * dx - total.c * dy) / det, y: (-total.b * dx + total.a * dy) / det };
  }

  function rotVec(deg, x, y) { var a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return { x: c * x - s * y, y: s * x + c * y }; }

  /* ---- coordinate space: one per scroller, measured once per refresh */

  /** Document pixels for the page scroller, scroll-content pixels for a custom one. */
  function spaceFor(e) {
    var sc = e.scroller;
    if (sc.isWindow) {
      var sx = win.pageXOffset || 0, sy = win.pageYOffset || 0;
      return { host: doc.documentElement, toSpace: function (r) { return { left: r.left + sx, top: r.top + sy, width: r.width, height: r.height }; } };
    }
    var host = sc.el, hr = host.getBoundingClientRect(), ox = hr.left + host.clientLeft - host.scrollLeft, oy = hr.top + host.clientTop - host.scrollTop;
    return { host: host, toSpace: function (r) { return { left: r.left - ox, top: r.top - oy, width: r.width, height: r.height }; } };
  }

  /* ---- hazards that make an in-place (FLIP) move unreliable */

  function describeNode(n) {
    var s = (n.tagName || 'node').toLowerCase();
    if (n.id) return s + '#' + n.id;
    var c = n.classList && n.classList[0];
    return c ? s + '.' + c : s;
  }
  function createsStackingContext(cs, parentCs) {
    if (cs.position === 'fixed' || cs.position === 'sticky') return true;
    if (cs.position !== 'static' && cs.zIndex !== 'auto') return true;
    if (parentCs && /flex|grid/.test(parentCs.display || '') && cs.zIndex !== 'auto') return true;
    if (parseFloat(cs.opacity) < 1) return true;
    var none = function (v) { return !v || v === 'none' || v === 'normal'; };
    if (!none(cs.transform) || !none(cs.translate) || !none(cs.scale) || !none(cs.rotate) || !none(cs.filter) || !none(cs.backdropFilter) || !none(cs.perspective) || !none(cs.clipPath)) return true;
    if (!none(cs.maskImage) || !none(cs.webkitMaskImage) || cs.isolation === 'isolate' || !none(cs.mixBlendMode)) return true;
    if (/layout|paint|strict|content/.test(cs.contain || '') || /transform|opacity|filter|perspective|translate|scale|rotate/.test(cs.willChange || '')) return true;
    return false;
  }
  /** Why the real element cannot safely travel along `box` (client px), or null when the path is clear. */
  function findHazard(el, destNode, box) {
    var de = doc.documentElement, htmlOverflow = win.getComputedStyle(de).overflow, parentCs = null, own = win.getComputedStyle(el);
    if (own.position === 'fixed' || own.position === 'sticky') return 'the element is ' + own.position + ' positioned';
    for (var a = el.parentElement; a && a !== de; a = a.parentElement) {
      var cs = win.getComputedStyle(a), ox = cs.overflowX, oy = cs.overflowY;
      var propagated = a === doc.body && htmlOverflow === 'visible';           // body overflow belongs to the viewport then
      var clipsX = ox !== 'visible', clipsY = oy !== 'visible';
      var clipPath = cs.clipPath && cs.clipPath !== 'none', paint = /paint|strict|content/.test(cs.contain || '');
      if (!propagated && (clipsX || clipsY || clipPath || paint)) {
        var ar = a.getBoundingClientRect(), scrollable = /auto|scroll/.test(ox + ' ' + oy);
        var cx = ar.left + a.clientLeft, cy = ar.top + a.clientTop, cw = a.clientWidth, ch = a.clientHeight;
        if (scrollable) { cw = Math.max(cw, a.scrollWidth); ch = Math.max(ch, a.scrollHeight); cx -= a.scrollLeft; cy -= a.scrollTop; }
        var tol = 0.5;
        if (((clipsX || clipPath || paint) && (box.left < cx - tol || box.right > cx + cw + tol)) || ((clipsY || clipPath || paint) && (box.top < cy - tol || box.bottom > cy + ch + tol))) return describeNode(a) + ' clips what overflows it';
      }
      if (cs.position === 'fixed' || cs.position === 'sticky') return describeNode(a) + ' is ' + cs.position + ' positioned';
      if (destNode && !a.contains(destNode) && createsStackingContext(cs, a.parentElement ? win.getComputedStyle(a.parentElement) : null)) return describeNode(a) + ' creates a stacking context that later sections can paint over';
      parentCs = cs;
    }
    return null;
  }

  /* ---- bookkeeping, restore and cleanup */

  var SAVED_PROPS = ['translate', 'scale', 'rotate', 'z-index', 'visibility', 'opacity', 'filter', 'width', 'height', 'box-sizing', 'position'];

  function restoreContainerEl(s) {
    if (!s || !s.el) return;
    var st = s.el.style;
    SAVED_PROPS.forEach(function (p) {
      if (s.saved && s.saved[p]) st.setProperty(p, s.saved[p]); else st.removeProperty(p);
    });
    if (s.hadStyleAttr === false && s.el.getAttribute('style') === '') s.el.removeAttribute('style');
  }
  function flushMutations() { if (mo && mo.takeRecords) mo.takeRecords(); }

  /** Moves a reparented element back to where the author put it and removes its placeholder. */
  function handBack(s) {
    if (!s.handed) return;
    var ph = s.placeholder;
    if (ph && ph.parentNode) { ph.parentNode.insertBefore(s.el, ph); ph.parentNode.removeChild(ph); }
    else if (s.home && s.home.parent) s.home.parent.insertBefore(s.el, s.home.next && s.home.next.parentNode === s.home.parent ? s.home.next : null);
    s.placeholder = null; s.handed = false;
    flushMutations();
  }
  function disposeState(s) {
    if (!s) return;
    handBack(s);
    restoreContainerEl(s);
    if (s.clone && s.clone.parentNode) s.clone.parentNode.removeChild(s.clone);
    s.clone = null;
  }
  function dropLayer(e) {
    if (e.layer && e.layer.parentNode) e.layer.parentNode.removeChild(e.layer);
    e.layer = null;
    if (e.layerHost && e.layerHostPatched) { if (e.layerHostSaved) e.layerHost.style.setProperty('position', e.layerHostSaved); else e.layerHost.style.removeProperty('position'); }
    e.layerHost = null; e.layerHostPatched = false; e.layerHostSaved = '';
    flushMutations();
  }
  function disposeContainer(e) {
    if (e.containerState) e.containerState.states.forEach(disposeState);
    dropLayer(e);
    e.containerActive = false;
  }
  function layerFor(e) {
    if (e.layer) return e.layer;
    var host = e.containerState.space.host, layer = doc.createElement('div');
    layer.setAttribute('class', 'mf-flight-layer');
    layer.setAttribute('aria-hidden', 'true');
    layer.setAttribute('data-mf-flight-layer', '');
    layer.setAttribute('style', 'position:absolute;left:0;top:0;width:0;height:0;overflow:visible;pointer-events:none;z-index:2147483647;margin:0;padding:0;border:0;');
    if (host !== doc.documentElement && win.getComputedStyle(host).position === 'static') {
      e.layerHostSaved = host.style.getPropertyValue('position'); host.style.setProperty('position', 'relative'); e.layerHostPatched = true;
    }
    host.appendChild(layer);
    e.layer = layer; e.layerHost = host;
    flushMutations();
    return layer;
  }

  function transitionNodes(e, selector, label) {
    if (!selector) return [];
    try { return ctx.root.querySelectorAll ? toArray(ctx.root.querySelectorAll(selector)) : []; }
    catch (err) {
      e.error = 'Invalid ' + label + ' selector "' + selector + '"';
      ctx.error('"' + (e.inst.name || e.inst.id) + '": ' + e.error);
      return [];
    }
  }
  function transitionNode(e, selector, label) { return transitionNodes(e, selector, label)[0] || null; }

  function containerConfig(e) {
    var def = e.inst.def;
    var ct = def && (!def.method || def.method === 'container') ? def.containerTransition : null;
    return ct && ct.enabled !== false ? ct : null;
  }

  function measureContainerTransition(e) {
    e.containerState = null;
    var ct = containerConfig(e);
    if (!ct) return;
    var label = '"' + (e.inst.name || e.inst.id) + '": ';
    if (!ct.destination || !ct.destination.container) {
      if (!e.containerWarning) { ctx.warn(label + 'Container transition needs a destination container selector'); e.containerWarning = true; }
      return;
    }
    var dests = transitionNodes(e, ct.destination.container, 'destination container');
    if (!dests.length) {
      if (!e.error) { e.error = 'Container destination "' + ct.destination.container + '" matched nothing'; ctx.error(label + e.error); }
      return;
    }
    var srcs = ct.source && ct.source.container ? transitionNodes(e, ct.source.container, 'source container') : [];
    if (ct.source && ct.source.container && !srcs.length) {
      if (!e.error) { e.error = 'Container source "' + ct.source.container + '" matched nothing'; ctx.error(label + e.error); }
      return;
    }
    var requested = ct.strategy || 'flip', sp = spaceFor(e), start = ct.startTransform || { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotateZ: 0, opacity: 1 };
    var end = ct.endTransform || { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotateZ: 0, opacity: 1 };
    var states = [], hazard = null, nodes = [];
    function remember(n) { if (n && nodes.indexOf(n) < 0) nodes.push(n); }
    e.inst.elements.forEach(function (el, i) {
      if (!el || !el.getBoundingClientRect) return;
      var source = srcs.length ? srcs[Math.min(i, srcs.length - 1)] : null, destination = dests[Math.min(i, dests.length - 1)];
      var r = el.getBoundingClientRect(), computed = win.getComputedStyle(el);
      var lw = el.offsetWidth || r.width, lh = el.offsetHeight || r.height;                  // layout size: author transforms do not count
      var sourceClient = source
        ? alignedRect(source, ct.source.alignment || 'center', { width: lw, height: lh }, ct.source.width, ct.source.height, ct.source.offsetX, ct.source.offsetY)
        : { left: r.left + (r.width - lw) / 2 + num(ct.source && ct.source.offsetX, 0), top: r.top + (r.height - lh) / 2 + num(ct.source && ct.source.offsetY, 0), width: num(ct.source && ct.source.width, lw), height: num(ct.source && ct.source.height, lh) };
      if (!(sourceClient.width > 0)) sourceClient.width = lw; if (!(sourceClient.height > 0)) sourceClient.height = lh;
      var targetClient;
      if (requested === 'reparent') {
        // Reparenting lays the element out by the destination's own CSS, so measure it there (and put it straight back).
        var home = { parent: el.parentNode, next: el.nextSibling };
        destination.appendChild(el);
        var nr = el.getBoundingClientRect();
        targetClient = { left: nr.left + (nr.width - (el.offsetWidth || nr.width)) / 2, top: nr.top + (nr.height - (el.offsetHeight || nr.height)) / 2, width: el.offsetWidth || nr.width, height: el.offsetHeight || nr.height };
        home.parent.insertBefore(el, home.next);
      } else {
        var bounds = alignedRect(destination, ct.destination.alignment || 'center', null, ct.destination.width, ct.destination.height, ct.destination.offsetX, ct.destination.offsetY);
        targetClient = ct.preserveAspectRatio ? fitRect(sourceClient, bounds, ct.destination.alignment || 'center') : bounds;
      }
      var cr = { left: r.left + r.width / 2, top: r.top + r.height / 2 };
      var sourceDelta = localDelta(el, sourceClient.left + sourceClient.width / 2 - cr.left, sourceClient.top + sourceClient.height / 2 - cr.top);
      var targetDelta = localDelta(el, targetClient.left + targetClient.width / 2 - cr.left, targetClient.top + targetClient.height / 2 - cr.top);

      // Rotating or scaling happens about the transform origin, which moves the centre unless the origin is the centre.
      var origin = (computed.transformOrigin || '').split(/\s+/).map(parseFloat), ox = isNum(origin[0]) ? origin[0] : lw / 2, oy = isNum(origin[1]) ? origin[1] : lh / 2;
      var m = matrixOf(computed.transform), vx = lw / 2 - ox, vy = lh / 2 - oy;
      var sc0 = parseScale(computed.scale);
      var s = {
        el: el, sourceClient: sourceClient, targetClient: targetClient, sourceDelta: sourceDelta, targetDelta: targetDelta, start: start, end: end, clone: null,
        sourceRect: sp.toSpace(sourceClient), targetRect: sp.toSpace(targetClient), lw: lw, lh: lh,
        mv: { x: m.a * vx + m.c * vy, y: m.b * vx + m.d * vy },
        base: { rot: parseAngle(computed.rotate), sx: sc0.x, sy: sc0.y },
        computed: { translate: computed.translate, scale: computed.scale, rotate: computed.rotate, opacity: computed.opacity, position: computed.position, display: computed.display, margin: computed.margin },
        saved: {}, handed: false, placeholder: null, home: { parent: el.parentNode, next: el.nextSibling }
      };
      SAVED_PROPS.forEach(function (p) { s.saved[p] = el.style.getPropertyValue(p); });
      s.hadStyleAttr = el.hasAttribute('style');
      states.push(s);
      remember(el); remember(source); remember(destination);

      if (requested === 'flip' || requested === 'auto') {
        // The box the element sweeps through: both ends, grown by the extra scale and offsets the user asked for.
        var grow = Math.max(1, start.scaleX, start.scaleY, end.scaleX, end.scaleY), pad = Math.max(Math.abs(start.translateX), Math.abs(start.translateY), Math.abs(end.translateX), Math.abs(end.translateY));
        var box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
        [sourceClient, targetClient].forEach(function (q) {
          var gw = q.width * (grow - 1) / 2 + pad, gh = q.height * (grow - 1) / 2 + pad;
          box.left = Math.min(box.left, q.left - gw); box.top = Math.min(box.top, q.top - gh);
          box.right = Math.max(box.right, q.left + q.width + gw); box.bottom = Math.max(box.bottom, q.top + q.height + gh);
        });
        if (!hazard) hazard = findHazard(el, destination, box);
      }
    });
    if (!states.length) return;
    var effective = requested;
    if (requested === 'auto') effective = hazard ? 'overlay' : 'flip';
    else if (requested === 'flip' && hazard) {
      effective = 'overlay';
      if (!e.hazardWarned) { ctx.warn(label + 'moving through an overlay instead of in place, because ' + hazard); e.hazardWarned = true; }
    }
    if (effective !== 'flip' && effective !== 'overlay' && effective !== 'reparent') effective = 'flip';
    e.containerState = { requested: requested, effective: effective, reason: effective === 'overlay' && requested !== 'overlay' ? hazard : null, states: states, space: sp, nodes: nodes };
  }

  /* ---- drawing a frame */

  function setBaseTranslate(st, base, dx, dy) {
    function add(value, delta) {
      if (!delta) return value && value !== 'none' ? value : '0px';
      return value && value !== 'none' ? 'calc(' + value + ' + ' + delta + 'px)' : delta + 'px';
    }
    var parts = (base || 'none').trim().split(/\s+/);
    var x = parts[0] && parts[0] !== 'none' ? parts[0] : '0px', y = parts[1] || '0px';
    st.setProperty('translate', add(x, dx) + ' ' + add(y, dy) + (parts[2] ? ' ' + parts[2] : ''));
  }

  /** Writes the pose of the real element: base styles are folded in, so authored translate / scale / rotate / opacity survive. */
  function writePose(e, s, dx, dy, kx, ky, rz, opacity) {
    var st = s.el.style, rot = s.base.rot + rz, sx = s.base.sx * kx, sy = s.base.sy * ky;
    var base = rotVec(s.base.rot, s.base.sx * s.mv.x, s.base.sy * s.mv.y), next = rotVec(rot, sx * s.mv.x, sy * s.mv.y);
    setBaseTranslate(st, s.computed.translate, dx + base.x - next.x, dy + base.y - next.y);
    st.setProperty('scale', sx + ' ' + sy);
    st.setProperty('rotate', rot + 'deg');
    if (!e.inst.tracks.some(function (t) { return t.channel === 'opacity'; })) {
      var original = parseFloat(s.computed.opacity);
      st.setProperty('opacity', String((isNum(original) ? original : 1) * opacity));
    }
  }
  function liftElement(s) {
    var st = s.el.style;
    if (s.computed.position === 'static') st.setProperty('position', 'relative');          // z-index is ignored on static elements
    st.setProperty('z-index', '1000');
  }

  function buildClone(s) {
    var el = s.el, clone = el.cloneNode(true), sources = [el], copies = [clone], i;
    while (sources.length) {
      var source = sources.pop(), copy = copies.pop(), cs = win.getComputedStyle(source);
      for (i = 0; i < cs.length; i++) copy.style.setProperty(cs[i], cs.getPropertyValue(cs[i]));
      copy.style.setProperty('animation', 'none'); copy.style.setProperty('transition', 'none'); copy.style.setProperty('pointer-events', 'none', 'important');
      if (copy.removeAttribute) { copy.removeAttribute('id'); copy.removeAttribute('name'); }
      var tag = (source.tagName || '').toLowerCase();
      if (tag === 'canvas') { try { copy.getContext('2d').drawImage(source, 0, 0); } catch (err) { /* tainted or unsupported: the clone stays blank */ } }
      else if (tag === 'video') { try { copy.muted = true; copy.currentTime = source.currentTime; if (!source.paused) copy.play(); } catch (err2) { /* best effort */ } }
      else if (tag === 'input' || tag === 'textarea' || tag === 'select') { try { copy.value = source.value; if ('checked' in source) copy.checked = source.checked; } catch (err3) { /* best effort */ } }
      var sourceChildren = toArray(source.children), cloneChildren = toArray(copy.children);
      for (i = 0; i < sourceChildren.length && i < cloneChildren.length; i++) { sources.push(sourceChildren[i]); copies.push(cloneChildren[i]); }
    }
    clone.setAttribute('aria-hidden', 'true');
    clone.setAttribute('data-mf-transition-overlay', '');
    clone.classList.add('mf-flight');
    var cx = s.sourceRect.left + s.sourceRect.width / 2, cy = s.sourceRect.top + s.sourceRect.height / 2, imp = 'important';
    var cst = clone.style;
    cst.setProperty('position', 'absolute', imp); cst.setProperty('margin', '0', imp); cst.setProperty('pointer-events', 'none', imp);
    cst.setProperty('left', (cx - s.lw / 2) + 'px', imp); cst.setProperty('top', (cy - s.lh / 2) + 'px', imp);
    cst.setProperty('width', s.lw + 'px', imp); cst.setProperty('height', s.lh + 'px', imp);
    cst.setProperty('box-sizing', 'border-box', imp); cst.setProperty('transform-origin', '50% 50%', imp);
    cst.setProperty('translate', 'none', imp); cst.setProperty('scale', 'none', imp); cst.setProperty('rotate', 'none', imp);
    cst.setProperty('visibility', 'visible', imp); cst.setProperty('inset-block-end', 'auto', imp); cst.setProperty('inset-inline-end', 'auto', imp);
    return clone;
  }

  /** The real element's pose at the end of a reparent, so the hand-over does not move a pixel. */
  function endPose(e, s) {
    var end = s.end;
    writePose(e, s, end.translateX, end.translateY, end.scaleX, end.scaleY, end.rotateZ, end.opacity);
  }
  function handOff(e, s) {
    if (s.handed) return;
    var el = s.el, ph = doc.createElement('div'), inline = /^inline/.test(s.computed.display);
    ph.setAttribute('class', 'mf-reparent-placeholder'); ph.setAttribute('aria-hidden', 'true');
    ph.setAttribute('style', 'visibility:hidden;pointer-events:none;box-sizing:border-box;flex:none;display:' + (inline ? 'inline-block' : 'block') + ';width:' + s.lw + 'px;height:' + s.lh + 'px;margin:' + s.computed.margin + ';');
    el.parentNode.insertBefore(ph, el);
    var dests = transitionNodes(e, containerConfig(e).destination.container, 'destination container');
    var idx = e.inst.elements.indexOf(el), dest = dests[Math.min(Math.max(idx, 0), dests.length - 1)];
    if (!dest) { ph.parentNode.removeChild(ph); return; }
    s.placeholder = ph; s.handed = true;
    dest.appendChild(el);
    flushMutations();
  }

  function applyContainerTransition(e, progress) {
    var c = e.containerState;
    if (!c) return;
    if (progress === null) { disposeContainer(e); ctx.renderer.rebase(); ctx.comp.markAllDirty(); return; }
    var p = clamp(progress, 0, 1), spread = e.inst.spreadFrac, ease = resolveEasing(e.inst.timing.easing, ctx.warn);
    var hasWidth = e.inst.tracks.some(function (t) { return t.channel === 'width'; }), hasHeight = e.inst.tracks.some(function (t) { return t.channel === 'height'; });
    e.containerActive = true;
    c.states.forEach(function (s, i) {
      var lp = p;
      if (spread > 0) lp = clamp((p - e.inst.offsets[i] * spread) / (1 - spread), 0, 1);
      lp = clamp(ease(lp), 0, 1);
      var st = s.start, en = s.end, el = s.el;
      var sx = lerp(st.scaleX, en.scaleX, lp), sy = lerp(st.scaleY, en.scaleY, lp), rz = lerp(st.rotateZ, en.rotateZ, lp), opacity = lerp(st.opacity, en.opacity, lp);
      var w = lerp(s.sourceRect.width, s.targetRect.width, lp), h = lerp(s.sourceRect.height, s.targetRect.height, lp);
      var kx = (hasWidth || !(s.lw > 0) ? 1 : w / s.lw) * sx, ky = (hasHeight || !(s.lh > 0) ? 1 : h / s.lh) * sy;
      var atRest = st.translateX === 0 && st.translateY === 0 && st.scaleX === 1 && st.scaleY === 1 && st.rotateZ === 0 && st.opacity === 1 && Math.abs(s.sourceRect.width - s.lw) < 0.01 && Math.abs(s.sourceRect.height - s.lh) < 0.01 && Math.abs(s.sourceDelta.x) < 0.01 && Math.abs(s.sourceDelta.y) < 0.01;
      if (c.effective === 'flip') {
        if (lp <= 0.0005 && atRest) { restoreContainerEl(s); return; }          // idle at the start: leave the author's element completely untouched
        var dx = lerp(s.sourceDelta.x + st.translateX, s.targetDelta.x + en.translateX, lp), dy = lerp(s.sourceDelta.y + st.translateY, s.targetDelta.y + en.translateY, lp);
        liftElement(s);
        writePose(e, s, dx, dy, kx, ky, rz, opacity);
        return;
      }
      // overlay and reparent: a snapshot travels in the flight layer
      var arrived = c.effective === 'reparent' && lp >= 0.9995;
      if (c.effective === 'reparent' && !arrived && s.handed) { handBack(s); restoreContainerEl(s); }
      if (arrived) {
        if (s.clone && s.clone.parentNode) s.clone.parentNode.removeChild(s.clone);
        handOff(e, s);
        el.style.setProperty('visibility', s.saved.visibility || 'visible');
        if (!s.saved.visibility) el.style.removeProperty('visibility');
        endPose(e, s);
        return;
      }
      if (lp <= 0.0005 && atRest) {
        // idle at the start: show the real element so it stays interactive
        if (s.clone && s.clone.parentNode) s.clone.parentNode.removeChild(s.clone);
        el.style.setProperty('visibility', s.saved.visibility || 'visible');
        if (!s.saved.visibility) el.style.removeProperty('visibility');
        return;
      }
      if (!s.clone) s.clone = buildClone(s);
      if (!s.clone.parentNode) layerFor(e).appendChild(s.clone), flushMutations();
      var scx = s.sourceRect.left + s.sourceRect.width / 2, scy = s.sourceRect.top + s.sourceRect.height / 2;
      var cx = lerp(scx, s.targetRect.left + s.targetRect.width / 2, lp) + lerp(st.translateX, en.translateX, lp), cy = lerp(scy, s.targetRect.top + s.targetRect.height / 2, lp) + lerp(st.translateY, en.translateY, lp);
      var cst = s.clone.style;
      cst.setProperty('transform', 'translate(' + (cx - scx) + 'px,' + (cy - scy) + 'px) rotate(' + rz + 'deg) scale(' + kx + ',' + ky + ')', 'important');
      cst.setProperty('opacity', String(opacity), 'important');
      el.style.setProperty('visibility', 'hidden');
    });
  }

  /* ---- entries */
  ctx.instances.forEach(function (inst) {
    var cfg = inst.scroll, scroller = scrollerFor(cfg);
    var entry = { inst: inst, cfg: cfg, scroller: scroller, trigger: null, pin: null, start: 0, end: 1, phase: null, p: null, hold: null, pb: null, dist: 0, inView: false, error: null, stickyEl: null, stickySaved: null, containerState: null, containerActive: false, containerWarning: false, layer: null, layerHost: null, layerHostPatched: false, layerHostSaved: '', hazardWarned: false };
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
    var ct = containerConfig(e);
    if (ct && ct.autoRange && ct.source && ct.destination) {
      var sourceNode = transitionNode(e, ct.source.container, 'source container');
      var destinationNode = transitionNode(e, ct.destination.container, 'destination container');
      if (e.error) return { start: 0, end: 1 };
      if (destinationNode) {
        var sourceTop = sourceNode ? sc.measure(sourceNode).top : tr.top;
        var destinationTop = destinationNode ? sc.measure(destinationNode).top : tr.top;
        var start = Math.max(0, sourceTop);
        var end = Math.min(destinationTop, sc.max);
        if (!(end > start)) {
          end = Math.max(0, Math.min(end, sc.max));
          start = Math.max(0, end - sc.view);
          if (!(end > start)) { start = 0; end = 1; }
        }
        return { start: start, end: end };
      }
    }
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
      entries.forEach(function (e) {
        if (e.pin) e.pin.revert();
        disposeContainer(e);
        if (e.stickyEl) { e.stickyEl.style.removeProperty('position'); e.stickyEl.style.removeProperty('top'); if (e.stickySaved) { if (e.stickySaved[0]) e.stickyEl.style.setProperty('position', e.stickySaved[0]); if (e.stickySaved[1]) e.stickyEl.style.setProperty('top', e.stickySaved[1]); } }
      });
      ctx.renderer.rebase();                                                // measure the page as the author wrote it, not mid-animation
      // 2. document order
      var order = entries.filter(function (e) { return e.trigger; }).map(function (e) { return { e: e, top: e.scroller.measure(e.trigger).top }; });
      order.sort(function (a, b) { return a.top - b.top; });
      // 3. measure, then pin; each pin reserves its spacer before the next entry is measured
      order.forEach(function (o) {
        var e = o.e, sc2 = e.scroller;
        measureContainerTransition(e);
        if (e.cfg.mode === 'sticky') {
          e.stickyEl = e.inst.elements[0];
          if (e.stickyEl && !e.stickySaved) e.stickySaved = [e.stickyEl.style.getPropertyValue('position'), e.stickyEl.style.getPropertyValue('top')];
          if (e.stickyEl) { e.stickyEl.style.setProperty('position', 'sticky'); e.stickyEl.style.setProperty('top', num(e.cfg.sticky.top, 0) + 'px'); }
        }
        var range = measureEntry(e, sc2);
        e.start = range.start; e.end = range.end;
        if (e.pin) e.pin.build(range);
      });
      // 4. current state. The first measurement snaps; later ones keep an in-flight smoothed value instead of jumping.
      for (var k2 in scrollers) { sc = scrollers[k2]; sc.read(); sc.entries.forEach(function (e) { update(e, sc.pos, 0, !e.measured); e.measured = true; }); }
      observe();
      observeGeometry();
    } catch (err) { ctx.error('Scroll refresh failed: ' + (err && err.message ? err.message : err)); }
    refreshing = false;
    flushMutations();                                                       // our own DOM moves must not trigger another refresh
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
    applyContainerTransition(e, e.p);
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
      for (var i = 0; i < list.length; i++) { var t = list[i].target; if (t && t.className && /mf-pin-spacer|mf-flight|mf-reparent|mf-split|mf-char|mf-word|mf-line/.test(String(t.className))) continue; schedule(); return; }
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
  /** Containers and animated elements can change size without the window changing (late images, dynamic content): re-measure when they do. */
  function observeGeometry() {
    if (typeof win.ResizeObserver !== 'function') return;
    if (!geoRo) {
      geoSizes = new Map();
      geoRo = new win.ResizeObserver(function (list) {
        if (refreshing) return;
        var changed = false;
        list.forEach(function (it) {
          var r = it.contentRect, key = Math.round(r.width) + 'x' + Math.round(r.height), prev = geoSizes.get(it.target);
          geoSizes.set(it.target, key);
          if (prev !== undefined && prev !== key) changed = true;
        });
        if (changed) schedule();
      });
    }
    geoRo.disconnect(); geoSizes.clear();
    entries.forEach(function (e) { if (e.containerState) e.containerState.nodes.forEach(function (n) { geoRo.observe(n); }); });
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
    entryState: function (e) {
      var c = e.containerState;
      return { start: e.start, end: e.end, phase: e.phase, progress: e.p, inView: e.inView, pinned: e.pin ? e.pin.state : null, error: e.error, container: c ? { requested: c.requested, effective: c.effective, reason: c.reason } : null };
    },
    destroy: function () {
      destroyed = true;
      if (pending) win.clearTimeout(pending);
      listeners.forEach(function (l) { l[0].removeEventListener(l[1], l[2], l[3]); });
      for (var k in scrollers) scrollers[k].target.removeEventListener('scroll', scrollers[k].onScroll);
      if (io) io.disconnect(); if (mo) mo.disconnect(); if (ro) ro.disconnect(); if (geoRo) geoRo.disconnect();
      entries.forEach(function (e) {
        if (e.pb) e.pb.destroy();
        if (e.pin) e.pin.revert();
        disposeContainer(e);
        if (e.stickyEl) { e.stickyEl.style.removeProperty('position'); e.stickyEl.style.removeProperty('top'); if (e.stickySaved) { if (e.stickySaved[0]) e.stickyEl.style.setProperty('position', e.stickySaved[0]); if (e.stickySaved[1]) e.stickyEl.style.setProperty('top', e.stickySaved[1]); } }
      });
      task.remove();
    }
  };
};
