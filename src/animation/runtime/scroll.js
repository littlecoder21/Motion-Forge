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

  function alignedRect(container, alignment, elRect, width, height, offsetX, offsetY) {
    var cr = container.getBoundingClientRect();
    var w = isNum(width) && width > 0 ? width : (elRect ? elRect.width : cr.width);
    var h = isNum(height) && height > 0 ? height : (elRect ? elRect.height : cr.height);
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

  function linearMatrix(el) {
    var cs = win.getComputedStyle(el), a = 1, b = 0, c = 0, d = 1;
    var transform = cs.transform || cs.webkitTransform;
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
    var scale = (cs.scale || 'none').trim().split(/\s+/);
    if (scale[0] !== 'none') { a *= parseFloat(scale[0]) || 1; b *= parseFloat(scale[0]) || 1; }
    if (scale.length > 1) { c *= parseFloat(scale[1]) || 1; d *= parseFloat(scale[1]) || 1; }
    var rotate = (cs.rotate || 'none').trim().split(/\s+/), angle = rotate[rotate.length - 1];
    if (rotate[0] !== 'none' && (rotate.length === 1 || rotate[0] === 'z')) {
      var deg = parseFloat(angle) || 0;
      if (/rad$/.test(angle)) deg = deg * 180 / Math.PI;
      if (/turn$/.test(angle)) deg *= 360;
      var rad = deg * Math.PI / 180, co = Math.cos(rad), si = Math.sin(rad);
      var na = co * a - si * b, nb = si * a + co * b, nc = co * c - si * d, nd = si * c + co * d;
      a = na; b = nb; c = nc; d = nd;
    }
    return { a: a, b: b, c: c, d: d };
  }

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

  function restoreContainerEl(s) {
    if (!s || !s.el) return;
    var st = s.el.style;
    ['translate', 'scale', 'rotate', 'z-index', 'visibility', 'opacity', 'filter', 'width', 'height', 'box-sizing'].forEach(function (p) {
      if (s.saved && s.saved[p]) st.setProperty(p, s.saved[p]); else st.removeProperty(p);
    });
  }

  function transitionNode(e, selector, label) {
    if (!selector) return null;
    try { return ctx.root.querySelector ? ctx.root.querySelector(selector) : null; }
    catch (err) {
      e.error = 'Invalid ' + label + ' selector "' + selector + '"';
      ctx.error('"' + (e.inst.name || e.inst.id) + '": ' + e.error);
      return null;
    }
  }

  function measureContainerTransition(e) {
    var def = e.inst.def;
    var ct = def && (!def.method || def.method === 'container') ? def.containerTransition : null;
    if (!ct || ct.enabled === false) { e.containerState = null; return; }
    if (!ct.destination || !ct.destination.container) {
      if (!e.containerWarning) {
        ctx.warn('"' + (e.inst.name || e.inst.id) + '": Container transition needs a destination container selector');
        e.containerWarning = true;
      }
      return;
    }
    var destination = transitionNode(e, ct.destination.container, 'destination container');
    if (!destination) {
      if (!e.error) {
        e.error = 'Container destination "' + ct.destination.container + '" matched nothing';
        ctx.error('"' + (e.inst.name || e.inst.id) + '": ' + e.error);
      }
      return;
    }
    var source = transitionNode(e, ct.source && ct.source.container, 'source container');
    if (ct.source && ct.source.container && !source) {
      if (!e.error) {
        e.error = 'Container source "' + ct.source.container + '" matched nothing';
        ctx.error('"' + (e.inst.name || e.inst.id) + '": ' + e.error);
      }
      return;
    }
    var els = e.inst.elements, states = [];
    els.forEach(function (el) {
      if (!el || !el.getBoundingClientRect) return;
      var r = el.getBoundingClientRect();
      var sourceRect = source
        ? alignedRect(source, ct.source.alignment || 'center', r, ct.source.width, ct.source.height, ct.source.offsetX, ct.source.offsetY)
        : { left: r.left + num(ct.source && ct.source.offsetX, 0), top: r.top + num(ct.source && ct.source.offsetY, 0), width: num(ct.source && ct.source.width, r.width), height: num(ct.source && ct.source.height, r.height) };
      var targetBounds = alignedRect(destination, ct.destination.alignment || 'center', null, ct.destination.width, ct.destination.height, ct.destination.offsetX, ct.destination.offsetY);
      var target = ct.preserveAspectRatio
        ? fitRect(sourceRect, targetBounds, ct.destination.alignment || 'center')
        : targetBounds;
      var start = ct.startTransform || { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotateZ: 0, opacity: 1 };
      var end = ct.endTransform || { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotateZ: 0, opacity: 1 };
      var sourceDelta = localDelta(el, sourceRect.left + sourceRect.width / 2 - (r.left + r.width / 2), sourceRect.top + sourceRect.height / 2 - (r.top + r.height / 2));
      var targetDelta = localDelta(el, target.left + target.width / 2 - (r.left + r.width / 2), target.top + target.height / 2 - (r.top + r.height / 2));
      var computed = win.getComputedStyle(el);
      states.push({
        el: el, originalRect: r, sourceRect: sourceRect, targetRect: target, sourceDelta: sourceDelta, targetDelta: targetDelta, start: start, end: end, clone: null,
        computed: {
          translate: computed.translate,
          scale: computed.scale,
          rotate: computed.rotate,
          opacity: computed.opacity,
          position: computed.position,
          left: computed.left,
          right: computed.right,
          top: computed.top,
          bottom: computed.bottom
        },
        saved: {
          translate: el.style.getPropertyValue('translate'), scale: el.style.getPropertyValue('scale'), rotate: el.style.getPropertyValue('rotate'),
          'z-index': el.style.getPropertyValue('z-index'), visibility: el.style.getPropertyValue('visibility'),
          opacity: el.style.getPropertyValue('opacity'), filter: el.style.getPropertyValue('filter'), 'box-sizing': el.style.getPropertyValue('box-sizing'),
          width: el.style.getPropertyValue('width'), height: el.style.getPropertyValue('height')
        },
        parent: el.parentNode, next: el.nextSibling,
      });
    });
    e.containerState = states.length ? { strategy: ct.strategy || 'flip', states: states } : null;
  }

  function setBaseTranslate(st, base, dx, dy) {
    function add(value, delta) {
      if (!delta) return value && value !== 'none' ? value : '0px';
      return value && value !== 'none' ? 'calc(' + value + ' + ' + delta + 'px)' : delta + 'px';
    }
    var parts = (base || 'none').trim().split(/\s+/);
    var x = parts[0] && parts[0] !== 'none' ? parts[0] : '0px', y = parts[1] || '0px';
    st.setProperty('translate', add(x, dx) + ' ' + add(y, dy) + (parts[2] ? ' ' + parts[2] : ''));
  }

  function resetContainerTransition(e) {
    if (!e.containerState || !e.containerActive) return;
    e.containerState.states.forEach(function (s) {
      restoreContainerEl(s);
      if (s.clone && s.clone.parentNode) s.clone.parentNode.removeChild(s.clone);
      s.clone = null;
    });
    e.containerActive = false;
    ctx.renderer.rebase();
    ctx.comp.markAllDirty();
  }

  function cloneWithComputedStyles(el) {
    var clone = el.cloneNode(true), sources = [el], copies = [clone], i;
    while (sources.length) {
      var source = sources.pop(), copy = copies.pop(), cs = win.getComputedStyle(source);
      for (i = 0; i < cs.length; i++) copy.style.setProperty(cs[i], cs.getPropertyValue(cs[i]));
      var sourceChildren = toArray(source.children), cloneChildren = toArray(copy.children);
      for (i = 0; i < sourceChildren.length && i < cloneChildren.length; i++) { sources.push(sourceChildren[i]); copies.push(cloneChildren[i]); }
    }
    clone.setAttribute('aria-hidden', 'true');
    clone.setAttribute('data-mf-transition-overlay', '');
    return clone;
  }

  function animateOverlay(s, progress, opacity, rotate, tx, ty, sx, sy) {
    var el = s.el;
    if (progress <= 0.001) {
      if (s.clone && s.clone.parentNode) s.clone.parentNode.removeChild(s.clone);
      s.clone = null;
      el.style.setProperty('visibility', s.saved.visibility || '');
      return;
    }
    if (!s.clone) {
      s.clone = cloneWithComputedStyles(el);
      s.clone.style.setProperty('position', 'fixed', 'important');
      s.clone.style.setProperty('margin', '0', 'important');
      s.clone.style.setProperty('pointer-events', 'none', 'important');
      s.clone.style.setProperty('z-index', '2147483647', 'important');
      s.clone.style.setProperty('transform', 'none', 'important');
      s.clone.style.setProperty('translate', 'none', 'important');
      s.clone.style.setProperty('scale', 'none', 'important');
      s.clone.style.setProperty('rotate', 'none', 'important');
      doc.body.appendChild(s.clone);
    }
    s.clone.style.setProperty('left', lerp(s.sourceRect.left, s.targetRect.left, progress) + 'px', 'important');
    s.clone.style.setProperty('top', lerp(s.sourceRect.top, s.targetRect.top, progress) + 'px', 'important');
    s.clone.style.setProperty('width', lerp(s.sourceRect.width, s.targetRect.width, progress) + 'px', 'important');
    s.clone.style.setProperty('height', lerp(s.sourceRect.height, s.targetRect.height, progress) + 'px', 'important');
    s.clone.style.setProperty('box-sizing', 'border-box', 'important');
    s.clone.style.setProperty('opacity', String(opacity), 'important');
    s.clone.style.setProperty('translate', tx + 'px ' + ty + 'px', 'important');
    s.clone.style.setProperty('scale', sx + ' ' + sy, 'important');
    s.clone.style.setProperty('rotate', rotate + 'deg', 'important');
    el.style.setProperty('visibility', 'hidden');
  }

  function applyContainerTransition(e, progress) {
    if (!e.containerState) return;
    if (progress === null) { resetContainerTransition(e); return; }
    var c = e.containerState, p = clamp(progress, 0, 1);
    e.containerActive = true;
    c.states.forEach(function (s, i) {
      var lp = p;
      var spread = e.inst.spreadFrac;
      if (spread > 0) lp = clamp((p - e.inst.offsets[i] * spread) / (1 - spread), 0, 1);
      lp = resolveEasing(e.inst.timing.easing, ctx.warn)(lp);
      lp = clamp(lp, 0, 1);
      var el = s.el, st = el.style;
      var tx = lerp(s.sourceDelta.x + s.start.translateX, s.targetDelta.x + s.end.translateX, lp);
      var ty = lerp(s.sourceDelta.y + s.start.translateY, s.targetDelta.y + s.end.translateY, lp);
      var sx = lerp(s.start.scaleX, s.end.scaleX, lp);
      var sy = lerp(s.start.scaleY, s.end.scaleY, lp);
      var rz = lerp(s.start.rotateZ, s.end.rotateZ, lp);
      var opacity = lerp(s.start.opacity, s.end.opacity, lp);
      if (c.strategy === 'overlay') {
        animateOverlay(s, lp, opacity, rz, lerp(s.start.translateX, s.end.translateX, lp), lerp(s.start.translateY, s.end.translateY, lp), sx, sy);
        return;
      }
      var hasWidthTrack = e.inst.tracks.some(function (t) { return t.channel === 'width'; });
      var hasHeightTrack = e.inst.tracks.some(function (t) { return t.channel === 'height'; });
      var width = lerp(s.sourceRect.width, s.targetRect.width, lp);
      var height = lerp(s.sourceRect.height, s.targetRect.height, lp);
      var isPositioned = s.computed.position === 'absolute' || s.computed.position === 'fixed';
      if (!hasWidthTrack && isPositioned) tx -= (s.computed.left !== 'auto' ? 1 : s.computed.right !== 'auto' ? -1 : 0) * (width - s.originalRect.width) / 2;
      if (!hasHeightTrack && isPositioned) ty -= (s.computed.top !== 'auto' ? 1 : s.computed.bottom !== 'auto' ? -1 : 0) * (height - s.originalRect.height) / 2;
      setBaseTranslate(st, s.computed.translate, tx, ty);
      if (s.computed.scale && s.computed.scale !== 'none') {
        var baseScale = s.computed.scale.trim().split(/\s+/);
        st.setProperty('scale', (parseFloat(baseScale[0]) * sx) + ' ' + (parseFloat(baseScale[1] || baseScale[0]) * sy));
      } else st.setProperty('scale', sx + ' ' + sy);
      var baseRotate = s.computed.rotate;
      var baseAngle = baseRotate && baseRotate !== 'none' ? baseRotate.trim().split(/\s+/).pop() : '';
      var baseDegrees = parseFloat(baseAngle) || 0;
      if (/rad$/.test(baseAngle)) baseDegrees *= 180 / Math.PI;
      if (/turn$/.test(baseAngle)) baseDegrees *= 360;
      st.setProperty('rotate', (baseDegrees + rz) + 'deg');
      if (!e.inst.tracks.some(function (t) { return t.channel === 'opacity'; })) {
        var originalOpacity = parseFloat(s.computed.opacity);
        st.setProperty('opacity', String((isNum(originalOpacity) ? originalOpacity : 1) * opacity));
      }
      if (!hasWidthTrack) {
        st.setProperty('width', width + 'px');
      }
      if (!hasHeightTrack) {
        st.setProperty('height', height + 'px');
      }
      st.setProperty('box-sizing', 'border-box');
      st.setProperty('z-index', '1000');
    });
  }

  /* ---- entries */
  ctx.instances.forEach(function (inst) {
    var cfg = inst.scroll, scroller = scrollerFor(cfg);
    var entry = { inst: inst, cfg: cfg, scroller: scroller, trigger: null, pin: null, start: 0, end: 1, phase: null, p: null, hold: null, pb: null, dist: 0, inView: false, error: null, stickyEl: null, stickySaved: null, containerState: null, containerActive: false, containerWarning: false };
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
    var def = e.inst.def;
    var ct = def && (!def.method || def.method === 'container') ? def.containerTransition : null;
    if (ct && ct.enabled !== false && ct.autoRange && ct.source && ct.destination) {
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
        if (e.containerState) e.containerState.states.forEach(function (s) {
          restoreContainerEl(s);
          if (s.clone && s.clone.parentNode) s.clone.parentNode.removeChild(s.clone);
          s.clone = null;
        });
        e.containerActive = false;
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
        if (e.containerState) e.containerState.states.forEach(function (s) {
          restoreContainerEl(s);
          if (s.clone && s.clone.parentNode) s.clone.parentNode.removeChild(s.clone);
          s.clone = null;
        });
        e.containerActive = false;
        if (e.stickyEl) { e.stickyEl.style.removeProperty('position'); e.stickyEl.style.removeProperty('top'); if (e.stickySaved) { if (e.stickySaved[0]) e.stickyEl.style.setProperty('position', e.stickySaved[0]); if (e.stickySaved[1]) e.stickyEl.style.setProperty('top', e.stickySaved[1]); } }
      });
      task.remove();
    }
  };
};
