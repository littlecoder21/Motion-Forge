/*
 * MotionForge animation runtime: text splitting
 * ------------------------------------------------------------------------------------------------
 * Splits an element's text into word / character / line units that can be animated individually.
 * Semantics are kept: the original nodes stay in the DOM inside a visually hidden copy that screen readers read,
 * the visual copy is aria-hidden, and revert() puts every original node back exactly where it was.
 */

var SR_ONLY = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0;';

function mfEl(doc, tag, cls, css) {
  var e = doc.createElement(tag);
  if (cls) e.setAttribute('class', cls);
  if (css) e.setAttribute('style', css);
  return e;
}
function splitTextNode(doc, node, mode, mask, out) {
  var parts = node.nodeValue.split(/(\s+)/), frag = doc.createDocumentFragment ? doc.createDocumentFragment() : null, holder = [];
  parts.forEach(function (part) {
    if (part === '') return;
    if (/^\s+$/.test(part)) { holder.push(doc.createTextNode(part)); return; }
    var word = mfEl(doc, 'span', 'mf-word', 'display:inline-block;white-space:nowrap;');
    if (mode === 'chars') {
      var chars = typeof Intl !== 'undefined' && Intl.Segmenter ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(part), function (x) { return x.segment; }) : Array.from(part);
      chars.forEach(function (ch) {
        var c = mfEl(doc, 'span', 'mf-char', 'display:inline-block;');
        c.appendChild(doc.createTextNode(ch));
        if (mask) { var mk = mfEl(doc, 'span', 'mf-mask', 'display:inline-block;overflow:hidden;vertical-align:top;'); mk.appendChild(c); word.appendChild(mk); } else word.appendChild(c);
        out.push(c);
      });
    } else {
      word.appendChild(doc.createTextNode(part));
      if (mask) {
        var mw = mfEl(doc, 'span', 'mf-mask', 'display:inline-block;overflow:hidden;vertical-align:top;');
        mw.appendChild(word); holder.push(mw);
      } else holder.push(word);
      out.push(word); return;
    }
    holder.push(word);
  });
  if (frag) { holder.forEach(function (h) { frag.appendChild(h); }); return frag; }
  return holder;
}
function visitText(doc, node, mode, mask, out) {
  var kids = toArray(node.childNodes);
  kids.forEach(function (kid) {
    if (kid.nodeType === 3) {
      if (!kid.nodeValue || !kid.nodeValue.trim()) return;
      var res = splitTextNode(doc, kid, mode, mask, out);
      if (res && res.nodeType) node.replaceChild(res, kid);
      else { res.forEach(function (r) { node.insertBefore(r, kid); }); node.removeChild(kid); }
    } else if (kid.nodeType === 1) {
      var tag = String(kid.tagName).toLowerCase();
      if (tag === 'script' || tag === 'style' || tag === 'br' || tag === 'svg' || tag === 'img') return;
      if (/^(a|button|input|select|textarea)$/.test(tag) || kid.hasAttribute && kid.hasAttribute('tabindex')) kid.setAttribute('tabindex', '-1');
      visitText(doc, kid, mode, mask, out);
    }
  });
}
function wordEndsWithSpace(word, root) {
  for (var n = word; n && n !== root; n = n.parentNode) {
    if (n.nextSibling) return n.nextSibling.nodeType === 3 && /^\s/.test(n.nextSibling.nodeValue);
  }
  return false;
}
/**
 * Groups already-split words into visual lines by their measured position. Inline wrappers (<em>, <a>, ...) that run across
 * lines are cloned per line, so markup and styling survive. Layout dependent: re-run after the width changes.
 */
function groupLines(doc, root, words, mask) {
  if (!words.length) return words;
  var rows = [], lastTop = null;
  words.forEach(function (w) {
    var top = Math.round(w.getBoundingClientRect().top);
    if (lastTop === null || Math.abs(top - lastTop) > 2) { rows.push([]); lastTop = top; }
    rows[rows.length - 1].push({ w: w, space: wordEndsWithSpace(w, root) });
  });
  var chains = words.map(function (w) { var c = []; for (var n = w.parentNode; n && n !== root; n = n.parentNode) c.unshift(n); return c; });
  var wi = 0, units = [], lineEls = [];
  rows.forEach(function (row) {
    var line = mfEl(doc, 'span', 'mf-line', 'display:block;'), inner = line;
    if (mask) { line.setAttribute('style', 'display:block;overflow:hidden;'); inner = mfEl(doc, 'span', 'mf-line-inner', 'display:block;'); line.appendChild(inner); }
    var open = [];                                                      // the inline wrappers currently open in this line
    row.forEach(function (item, k) {
      var chain = chains[wi++], parent = inner, d;
      for (d = 0; d < chain.length; d++) {
        if (!open[d] || open[d].orig !== chain[d]) {
          open.length = d;
          var clone = chain[d].cloneNode(false); if (clone.removeAttribute) clone.removeAttribute('id');
          parent.appendChild(clone); open[d] = { orig: chain[d], el: clone };
        }
        parent = open[d].el;
      }
      open.length = chain.length;
      parent.appendChild(item.w);
      if (item.space && k < row.length - 1) parent.appendChild(doc.createTextNode(' '));
    });
    lineEls.push(line); units.push(inner);
  });
  while (root.firstChild) root.removeChild(root.firstChild);
  lineEls.forEach(function (l) { root.appendChild(l); });
  return units;
}

/**
 * splitText(el, { mode: 'words'|'chars'|'lines', mask: boolean }) -> { units, revert }
 * Calling it again on an element that is already split returns the existing split.
 */
function splitText(el, opts) {
  var doc = el.ownerDocument, mode = opts.mode === 'chars' || opts.mode === 'lines' ? opts.mode : 'words', mask = !!opts.mask;
  if (el.__mfSplit && el.__mfSplit.mode === mode && el.__mfSplit.mask === mask) return el.__mfSplit;
  if (el.__mfSplit) el.__mfSplit.revert();
  var originals = toArray(el.childNodes);
  var sr = mfEl(doc, 'span', 'mf-sr', SR_ONLY), vis = mfEl(doc, 'span', 'mf-split', 'display:inline;');
  vis.setAttribute('aria-hidden', 'true');
  originals.forEach(function (n) { vis.appendChild(n.cloneNode(true)); });
  var units = [];
  visitText(doc, vis, mode === 'lines' ? 'words' : mode, mask && mode !== 'lines', units);
  originals.forEach(function (n) { sr.appendChild(n); });
  el.appendChild(sr); el.appendChild(vis);
  if (mode === 'lines') units = groupLines(doc, vis, units, mask);
  var split = {
    mode: mode, mask: mask, units: units,
    revert: function () {
      if (el.__mfSplit !== split) return;
      toArray(sr.childNodes).forEach(function (n) { el.insertBefore(n, sr); });
      if (sr.parentNode === el) el.removeChild(sr);
      if (vis.parentNode === el) el.removeChild(vis);
      delete el.__mfSplit;
    }
  };
  el.__mfSplit = split;
  return split;
}
