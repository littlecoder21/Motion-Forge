// A minimal DOM + manual clock: just enough for createCarousel to run under plain Node, so engine output can be asserted.
class ClassList {
  constructor() { this.set = new Set(); }
  add(...c) { c.forEach((x) => this.set.add(x)); }
  remove(...c) { c.forEach((x) => this.set.delete(x)); }
  toggle(c, f) { const on = f === undefined ? !this.set.has(c) : !!f; on ? this.set.add(c) : this.set.delete(c); return on; }
  contains(c) { return this.set.has(c); }
}
export class El {
  constructor(tag, doc) {
    this.tag = tag; this.ownerDocument = doc; this.children = []; this.attrs = {}; this.dataset = {}; this.listeners = {};
    this.classList = new ClassList(); this.parent = null; this.tabIndex = 0; this._text = '';
    const store = {};
    this.style = new Proxy(store, { get: (t, p) => (p === 'setProperty' ? (k, v) => { t[k] = v; } : t[p]), set: (t, p, v) => { t[p] = v; return true; } });
    this.clientWidth = 0; this.clientHeight = 0;
  }
  set className(v) { this.classList.set = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get className() { return [...this.classList.set].join(' '); }
  set textContent(v) { this._text = v; if (v === '') this.children.forEach((c) => { c.parent = null; }), (this.children = []); }
  get textContent() { return this._text; }
  get firstChild() { return this.children[0]; }
  appendChild(c) { c.parent = this; this.children.push(c); return c; }
  append(...cs) { cs.forEach((c) => this.appendChild(typeof c === 'string' ? new El('#text', this.ownerDocument) : c)); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  getAttribute(k) { return this.attrs[k]; }
  addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }
  removeEventListener(t, f) { this.listeners[t] = (this.listeners[t] || []).filter((x) => x !== f); }
  emit(t, ev) { (this.listeners[t] || []).forEach((f) => f(ev)); }
  closest() { return null; }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; }
  setPointerCapture() {}
  releasePointerCapture() {}
}
/** A rig: one carousel, a controllable clock, and style snapshots of every card. */
export function makeRig(createCarousel, config, { W = 1000, H = 600, hooks = {}, reduced = false, setup } = {}) {
  let now = 1000; const queue = []; let timers = [];
  const docListeners = {};
  const doc = {
    createElement: (t) => new El(t, doc), createTextNode: () => new El('#text', doc), hidden: false,
    addEventListener: (t, f) => { (docListeners[t] ||= []).push(f); }, removeEventListener: (t, f) => { docListeners[t] = (docListeners[t] || []).filter((x) => x !== f); },
  };
  const mq = { matches: reduced, addEventListener() {}, removeEventListener() {} };
  const win = {
    requestAnimationFrame: (f) => { queue.push(f); return queue.length; }, cancelAnimationFrame: () => { queue.length = 0; },
    performance: { now: () => now }, setTimeout: (f, ms) => { timers.push({ f, at: now + (ms || 0) }); return timers.length; }, clearTimeout: () => {},
    matchMedia: () => mq, ResizeObserver: undefined, IntersectionObserver: undefined,
  };
  doc.defaultView = win;
  const root = new El('div', doc); root.clientWidth = W; root.clientHeight = H;
  if (setup) setup(win, doc);
  const api = createCarousel(root, config, hooks);
  const stage = () => root.children[0].children[0], viewport = () => root.children[0];
  const frames = (ms, dtMs = 1000 / 60) => {
    const n = Math.max(1, Math.round(ms / dtMs));
    for (let i = 0; i < n; i++) {
      now += dtMs; const q = queue.splice(0); q.forEach((f) => f(now));
      const due = timers.filter((x) => x.at <= now); timers = timers.filter((x) => x.at > now); due.forEach((x) => x.f());
    }
  };
  const snap = () => stage().children.map((c) => ({ transform: c.style.transform, opacity: c.style.opacity, filter: c.style.filter, clip: c.style.clipPath, z: c.style.zIndex, vis: c.style.visibility, mask: c.style.maskImage, origin: c.style.transformOrigin, w: c.style.width, h: c.style.height }));
  return { api, root, win, doc, docListeners, stage, viewport, frames, snap, now: () => now, setSize(w, h) { root.clientWidth = w; root.clientHeight = h; }, pending: () => queue.length };
}
