/*
 * Runs INSIDE the preview iframe, next to the shared runtime. It is the only preview-specific code, and it only talks
 * to the editor (selection, outlines, state reports). Animation behaviour comes entirely from MotionForgeAnim.
 */
(function () {
  var engine = null, config = null, firstBoot = true, reduced = 'auto', picking = false, highlights = [], keep = { time: 0, playing: false, dir: 1 };
  var overlay = null, hoverBox = null, lastPost = 0, postTimer = 0;

  function post(msg) { try { parent.postMessage(Object.assign({ mf: true }, msg), '*'); } catch (e) { /* detached */ } }
  function esc(s) { return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/[^\w-]/g, '\\$&'); }
  function qsa(sel) { try { return Array.prototype.slice.call(document.querySelectorAll(sel)); } catch (e) { return []; } }

  /* ---- selectors for picked elements */
  function uniqueSelector(el) {
    if (!el || el.nodeType !== 1) return '';
    if (el === document.body) return 'body';
    if (el.id && qsa('#' + esc(el.id)).length === 1) return '#' + esc(el.id);
    var parts = [], node = el;
    while (node && node.nodeType === 1 && node !== document.body && node !== document.documentElement) {
      var seg = node.tagName.toLowerCase();
      if (node.id && qsa('#' + esc(node.id)).length === 1) { parts.unshift('#' + esc(node.id)); break; }
      var cls = (node.getAttribute('class') || '').split(/\s+/).filter(function (c) { return c && !/^mf-/.test(c); });
      if (cls.length) seg += '.' + cls.slice(0, 2).map(esc).join('.');
      parts.unshift(seg);
      var sel = parts.join(' > ');
      if (qsa(sel).length === 1) return sel;
      var sibs = node.parentNode ? Array.prototype.filter.call(node.parentNode.children, function (c) { return c.tagName === node.tagName; }) : [];
      if (sibs.length > 1) { parts[0] = seg + ':nth-of-type(' + (sibs.indexOf(node) + 1) + ')'; if (qsa(parts.join(' > ')).length === 1) return parts.join(' > '); }
      node = node.parentElement;
    }
    return parts.join(' > ');
  }
  function describe(el) {
    var r = el.getBoundingClientRect(), text = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return { selector: uniqueSelector(el), tag: el.tagName.toLowerCase(), id: el.id || '', classes: (el.getAttribute('class') || '').split(/\s+/).filter(Boolean).slice(0, 4), text: text, rect: { x: r.left, y: r.top, w: r.width, h: r.height } };
  }
  function outline() {
    var out = [], max = 90;
    function walk(el, depth) {
      if (out.length >= max || depth > 2) return;
      Array.prototype.forEach.call(el.children, function (c) {
        if (out.length >= max || /^(script|style|link|meta|noscript|br)$/i.test(c.tagName) || /^mf-/.test(c.getAttribute('class') || '') || c.id === 'mf-overlay') return;
        var d = describe(c);
        out.push({ selector: d.selector, tag: d.tag, depth: depth, label: d.id ? '#' + d.id : d.classes.length ? '.' + d.classes[0] : d.text || d.tag });
        walk(c, depth + 1);
      });
    }
    walk(document.body, 0);
    return out;
  }

  /* ---- overlay (outlines and labels). Fixed-position, never affects layout or measurements. */
  function ensureOverlay() {
    if (overlay) return;
    var st = document.createElement('style'); st.id = 'mf-editor-style';
    st.textContent = '#mf-overlay{position:fixed;inset:0;pointer-events:none;z-index:2147483646}#mf-overlay .mf-box{position:fixed;box-sizing:border-box;border:2px solid #4f8cff;border-radius:2px}#mf-overlay .mf-box.sel{border-color:#ff7a1a;background:rgba(255,122,26,.07)}#mf-overlay .mf-box.trig{border-style:dashed;border-color:#26c281}#mf-overlay .mf-tag{position:absolute;left:-2px;top:-20px;background:#4f8cff;color:#fff;font:600 11px/16px system-ui,sans-serif;padding:0 6px;border-radius:3px;white-space:nowrap}#mf-overlay .sel .mf-tag{background:#ff7a1a}#mf-overlay .trig .mf-tag{background:#26c281}html.mf-pick,html.mf-pick *{cursor:crosshair!important}';
    document.head.appendChild(st);
    overlay = document.createElement('div'); overlay.id = 'mf-overlay'; document.body.appendChild(overlay);
    hoverBox = document.createElement('div'); hoverBox.className = 'mf-box'; hoverBox.style.display = 'none'; overlay.appendChild(hoverBox);
  }
  function placeBox(box, el, label) {
    var r = el.getBoundingClientRect();
    box.style.display = r.width === 0 && r.height === 0 ? 'none' : 'block';
    box.style.left = r.left + 'px'; box.style.top = r.top + 'px'; box.style.width = r.width + 'px'; box.style.height = r.height + 'px';
    if (label !== undefined) { var tag = box.firstChild; if (!tag) { tag = document.createElement('span'); tag.className = 'mf-tag'; box.appendChild(tag); } tag.textContent = label; if (r.top < 22) tag.style.top = '2px'; else tag.style.top = '-20px'; }
  }
  function drawHighlights() {
    ensureOverlay();
    var boxes = [];
    highlights.forEach(function (h) { qsa(h.selector).slice(0, 40).forEach(function (el, i) { boxes.push({ el: el, kind: h.kind, label: i === 0 ? h.label : '' }); }); });
    while (overlay.children.length - 1 > boxes.length) overlay.removeChild(overlay.lastChild);
    boxes.forEach(function (b, i) {
      var box = overlay.children[i + 1];
      if (!box) { box = document.createElement('div'); overlay.appendChild(box); }
      box.className = 'mf-box ' + (b.kind || ''); placeBox(box, b.el, b.label || '');
      if (!b.label && box.firstChild) box.firstChild.style.display = 'none'; else if (box.firstChild) box.firstChild.style.display = '';
    });
  }

  /* ---- state reporting */
  function report(force) {
    if (!engine) return;
    var now = Date.now();
    if (!force && now - lastPost < 70) { if (!postTimer) postTimer = setTimeout(function () { postTimer = 0; report(true); }, 80); return; }
    lastPost = now;
    var s = engine.getState();
    post({ type: 'state', state: s, picking: picking });
    drawHighlights();
  }

  /* ---- engine lifecycle */
  function boot(cfg) {
    config = cfg;
    var y = window.pageYOffset || 0;
    if (engine) { var st = engine.getState(); keep = { time: st.time, playing: st.playing, dir: st.direction }; engine.destroy(); engine = null; }
    try {
      engine = MotionForgeAnim.create(cfg, { autoplay: false, reducedMotion: reduced, onError: function (m) { post({ type: 'error', message: m }); } });
      engine.on('frame', function () { report(false); });
      engine.on('refresh', function () { report(true); });
      engine.on('playback', function () { report(true); });
      if (firstBoot) { firstBoot = false; engine.play(); }          // show the page animating once when it opens
      else { if (keep.time > 0) engine.seek(keep.time); if (keep.playing) engine.resume(); }
      window.scrollTo(0, y);
    } catch (e) { post({ type: 'error', message: 'The runtime could not start: ' + (e && e.message ? e.message : e) }); }
    report(true);
  }

  var CMD = {
    play: function () { engine.play(); }, pause: function () { engine.pause(); }, resume: function () { engine.resume(); }, stop: function () { engine.stop(); },
    reverse: function () { engine.reverse(); }, restart: function () { engine.restart(); }, seek: function (a) { engine.pause(); engine.seek(a[0]); },
    speed: function (a) { engine.setSpeed(a[0]); }, refresh: function () { engine.refresh(); },
    scrollTo: function (a) { engine.scrollTo(a[0], a[1]); }, reduced: function (a) { reduced = a[0]; engine.setReducedMotion(a[0]); }
  };

  window.addEventListener('message', function (e) {
    if (e.source !== parent || !e.data || e.data.mf !== true) return;
    var m = e.data;
    if (m.type === 'project') { if (m.reduced !== undefined) reduced = m.reduced; boot(m.config); }
    else if (m.type === 'cmd' && engine && CMD[m.name]) { CMD[m.name](m.args || []); report(true); }
    else if (m.type === 'pick') { picking = !!m.on; document.documentElement.classList.toggle('mf-pick', picking); if (!picking && hoverBox) hoverBox.style.display = 'none'; }
    else if (m.type === 'highlight') { highlights = m.items || []; drawHighlights(); }
    else if (m.type === 'mute') {
      var st = document.getElementById('mf-mute') || document.head.appendChild(Object.assign(document.createElement('style'), { id: 'mf-mute' }));
      st.textContent = (m.selectors || []).filter(function (s) { return qsa(s).length; }).map(function (s) { return s + '{visibility:hidden!important}'; }).join('\n');
    }
    else if (m.type === 'outline') post({ type: 'outline', nodes: outline() });
  });

  /* ---- picking */
  document.addEventListener('mousemove', function (e) {
    if (!picking) return; ensureOverlay();
    var el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || el.closest('#mf-overlay')) return;
    hoverBox.className = 'mf-box'; placeBox(hoverBox, el, el.tagName.toLowerCase() + (el.id ? '#' + el.id : ''));
  }, true);
  document.addEventListener('click', function (e) {
    if (!picking) return;
    e.preventDefault(); e.stopPropagation();
    var el = document.elementFromPoint(e.clientX, e.clientY); if (!el) return;
    post({ type: 'pick', info: describe(el) });
  }, true);
  document.addEventListener('click', function (e) { if (picking) return; var a = e.target && e.target.closest && e.target.closest('a[href]'); if (a) e.preventDefault(); }, true);
  window.addEventListener('scroll', function () { report(false); }, { passive: true });
  window.addEventListener('resize', function () { report(false); });
  window.addEventListener('error', function (e) { post({ type: 'error', message: String(e.message || e.error) }); });

  post({ type: 'hello' });
})();
