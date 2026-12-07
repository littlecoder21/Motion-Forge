// A tiny DOM, just enough for the animation engine's time-based paths. Layout-dependent behaviour (scroll, pin, text) is
// verified in a real browser by tests/browser/animation-browser.mjs.
export function fakeStyle() {
  const map = new Map();
  return {
    setProperty(k, v) { map.set(k, String(v)); }, getPropertyValue(k) { return map.get(k) ?? ''; }, removeProperty(k) { map.delete(k); },
    get map() { return map; }, getPropertyPriority() { return ''; },
  };
}
export function fakeEl(name = 'div') {
  const listeners = {};
  return {
    nodeType: 1, tagName: name.toUpperCase(), style: fakeStyle(), children: [], parentElement: null, __name: name,
    getBoundingClientRect() { return { top: 0, left: 0, width: 100, height: 100 }; },
    addEventListener(t, f) { (listeners[t] ||= []).push(f); }, removeEventListener(t, f) { listeners[t] = (listeners[t] || []).filter((x) => x !== f); },
    setAttribute() {}, getAttribute() { return null; }, hasAttribute() { return false; },
  };
}
/** A document whose querySelectorAll looks selectors up in a table, with a manual frame loop. */
export function fakeWorld(selectors = {}, opts = {}) {
  let now = 0, nextId = 1;
  const queue = new Map();
  const winListeners = {}, docListeners = {};
  const win = {
    innerWidth: opts.width ?? 1280, innerHeight: opts.height ?? 800, pageYOffset: 0, pageXOffset: 0,
    getComputedStyle: () => ({ transform: 'none', filter: 'none', position: 'static' }),
    matchMedia: () => ({ matches: !!opts.reduced, addEventListener() {}, removeEventListener() {} }),
    addEventListener(t, f) { (winListeners[t] ||= []).push(f); }, removeEventListener(t, f) { winListeners[t] = (winListeners[t] || []).filter((x) => x !== f); },
    setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (h) => clearTimeout(h),
    scrollTo() {}, performance: { now: () => now },
  };
  const doc = {
    nodeType: 9, hidden: false, defaultView: win, body: fakeEl('body'), documentElement: Object.assign(fakeEl('html'), { scrollHeight: 4000, scrollWidth: 1280, scrollTop: 0 }), images: [],
    querySelectorAll(sel) { if (sel === '!!bad') throw new Error('bad selector'); return selectors[sel] ?? []; },
    querySelector(sel) { return (selectors[sel] ?? [])[0] ?? null; },
    addEventListener(t, f) { (docListeners[t] ||= []).push(f); }, removeEventListener(t, f) { docListeners[t] = (docListeners[t] || []).filter((x) => x !== f); },
  };
  win.document = doc;
  const env = {
    document: doc, window: win,
    raf: (cb) => { const id = nextId++; queue.set(id, cb); return id; }, caf: (id) => queue.delete(id), now: () => now,
  };
  /** Advance the clock by `ms`, in frames of `frame` ms (default 16). */
  function advance(ms, frame = 16) {
    let left = ms;
    while (left > 0) {
      const step = Math.min(frame, left); now += step; left -= step;
      const cbs = [...queue.entries()]; queue.clear(); cbs.forEach(([, cb]) => cb(now));
    }
  }
  return { env, win, doc, advance, pending: () => queue.size, fire: (type, ev = {}) => (winListeners[type] || []).forEach((f) => f(ev)), docFire: (type) => (docListeners[type] || []).forEach((f) => f({})), listenerCount: () => Object.values(winListeners).concat(Object.values(docListeners)).reduce((n, l) => n + l.length, 0) };
}
