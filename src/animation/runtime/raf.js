/*
 * MotionForge animation runtime: time-based driver (requestAnimationFrame)
 * ------------------------------------------------------------------------------------------------
 * Timelines are trees: a timeline holds animation instances and child timelines placed at an offset.
 * One central scheduler ticks every playing root timeline; nothing in here owns a requestAnimationFrame loop.
 * Time is accumulated from frame deltas, so playback is frame-rate independent and pauses with the page.
 */

/** Local time inside a nested timeline placed at some offset: handles repeat and yoyo. x is already offset/speed adjusted. */
function nestedTime(x, dur, rep, yoyo) {
  if (!(dur > 0) || x <= 0) return 0;
  var passes = rep === -1 ? Infinity : rep + 1, total = dur * passes;
  if (x >= total) return yoyo && (passes - 1) % 2 === 1 ? 0 : dur;
  var it = Math.floor(x / dur), w = x - it * dur;
  return yoyo && it % 2 === 1 ? dur - w : w;
}

function nodeDuration(node) {
  var d = 0;
  node.instances.forEach(function (inst) { d = Math.max(d, inst.endTime); });
  node.children.forEach(function (ch) {
    var passes = ch.loop === -1 ? Infinity : ch.loop + 1;
    d = Math.max(d, ch.offset + nodeDuration(ch) * passes / Math.max(0.01, ch.speed));
  });
  return d;
}

function evaluateNode(ctx, node, t) {
  node.instances.forEach(function (inst) {
    var spread = inst.spreadMs;
    inst.lastT = t;
    ctx.applyInstance(inst, function (i) { return timingState(inst.timing, t - inst.offsets[i] * spread).progress; });
  });
  node.children.forEach(function (ch) {
    ch.localTime = nestedTime((t - ch.offset) * ch.speed, nodeDuration(ch), ch.loop, ch.yoyo);
    evaluateNode(ctx, ch, ch.localTime);
  });
}

/** Playback controller for one root timeline. */
function createPlayback(ctx, node, o) {
  o = o || {};
  var pb = {
    id: node.id, node: node, time: 0, dir: 1, playing: false, speed: num(o.speed, 1),
    loop: o.loop === -1 ? -1 : Math.max(0, Math.floor(num(o.loop, 0))), yoyo: !!o.yoyo, left: 0, dur: 0, handle: null, listeners: []
  };
  pb.left = pb.loop === -1 ? Infinity : pb.loop;
  function duration() { pb.dur = nodeDuration(node); return pb.dur; }
  function emit(type) { ctx.emit('playback', { id: pb.id, type: type, time: pb.time }); }
  function evaluate() { evaluateNode(ctx, node, pb.time); }
  function tick(dt) {
    if (!pb.playing) return false;
    var d = pb.dur;
    pb.time += dt * pb.speed * pb.dir;
    if (pb.dir > 0 && pb.time >= d) {
      if (pb.left > 0) { pb.left--; if (pb.yoyo) { pb.dir = -1; pb.time = d - (pb.time - d); } else pb.time -= d; if (!(d > 0)) pb.time = 0; }
      else { pb.time = d; pb.playing = false; evaluate(); emit('complete'); return false; }
    } else if (pb.dir < 0 && pb.time <= 0) {
      if (pb.yoyo && pb.left > 0) { pb.left--; pb.dir = 1; pb.time = -pb.time; }
      else { pb.time = 0; pb.playing = false; evaluate(); emit('complete'); return false; }
    }
    evaluate();
    return true;
  }
  pb.handle = ctx.scheduler.add(tick, false);
  pb.duration = duration;
  pb.evaluate = evaluate;
  /** Play forward. At the end it restarts unless keepEnd is true (scroll toggle actions keep a finished animation finished). */
  pb.play = function (keepEnd) {
    duration(); pb.dir = 1;
    if (pb.time >= pb.dur && !keepEnd) { pb.time = 0; pb.left = pb.loop === -1 ? Infinity : pb.loop; }
    if (pb.time >= pb.dur && keepEnd) { evaluate(); return pb; }
    pb.playing = true; pb.handle.wake(); emit('play'); return pb;
  };
  pb.pause = function () { pb.playing = false; pb.handle.sleep(); emit('pause'); return pb; };
  pb.resume = function () { duration(); if (!pb.playing) { pb.playing = true; pb.handle.wake(); emit('play'); } return pb; };
  pb.stop = function () { pb.playing = false; pb.handle.sleep(); pb.time = 0; pb.dir = 1; pb.left = pb.loop === -1 ? Infinity : pb.loop; evaluate(); emit('stop'); return pb; };
  pb.restart = function () { pb.time = 0; pb.dir = 1; pb.left = pb.loop === -1 ? Infinity : pb.loop; return pb.play(); };
  pb.reverse = function () {
    duration(); pb.dir = pb.dir > 0 ? -1 : 1;
    if (pb.dir < 0 && pb.time <= 0 && isFinite(pb.dur)) pb.time = pb.dur;
    if (pb.dir > 0 && pb.time >= pb.dur) pb.time = 0;
    pb.playing = true; pb.handle.wake(); emit('reverse'); return pb;
  };
  pb.seek = function (ms) { duration(); pb.time = clamp(num(ms, 0), 0, isFinite(pb.dur) ? pb.dur : Infinity); evaluate(); emit('seek'); return pb; };
  pb.reset = function () { pb.playing = false; pb.handle.sleep(); pb.time = 0; pb.dir = 1; evaluate(); return pb; };
  pb.complete = function () { duration(); pb.playing = false; pb.handle.sleep(); pb.time = isFinite(pb.dur) ? pb.dur : 0; evaluate(); return pb; };
  pb.setSpeed = function (s) { pb.speed = clamp(num(s, 1), 0.05, 20); return pb; };
  pb.destroy = function () { pb.playing = false; pb.handle.remove(); };
  duration();
  return pb;
}

DRIVERS.raf = function (ctx) {
  var nodes = {}, roots = [], playbacks = {}, order = [];
  (ctx.timelines || []).forEach(function (t) {
    nodes[t.id] = { id: t.id, parentId: t.parentId || null, offset: Math.max(0, num(t.offset, 0)), speed: clamp(num(t.speed, 1), 0.05, 20), loop: t.loop === -1 ? -1 : Math.max(0, Math.floor(num(t.loop, 0))), yoyo: !!t.yoyo, autoplay: t.autoplay !== false, instances: [], children: [], def: t };
    order.push(t.id);
  });
  function reaches(id, target, seen) { // cycle guard
    for (var cur = nodes[id]; cur && !seen[cur.id]; cur = nodes[cur.parentId]) { if (cur.id === target) return true; seen[cur.id] = 1; }
    return false;
  }
  order.forEach(function (id) {
    var n = nodes[id], parent = n.parentId && nodes[n.parentId];
    if (parent && !reaches(parent.id, n.id, {})) parent.children.push(n); else { n.parentId = null; roots.push(n); }
  });
  if (!roots.length) { var main = { id: 'main', parentId: null, offset: 0, speed: 1, loop: 0, yoyo: false, autoplay: true, instances: [], children: [], def: {} }; nodes.main = main; roots.push(main); }
  ctx.instances.forEach(function (inst) { (nodes[inst.timelineId] || roots[0]).instances.push(inst); });
  roots.forEach(function (n) { playbacks[n.id] = createPlayback(ctx, n, n.def); });
  function main0() { return playbacks[roots[0].id]; }
  function each(fn, id) { if (id) { if (playbacks[id]) fn(playbacks[id]); } else roots.forEach(function (n) { fn(playbacks[n.id]); }); }
  return {
    playbacks: playbacks,
    main: main0(),
    start: function () { roots.forEach(function (n) { var pb = playbacks[n.id]; pb.evaluate(); if (n.autoplay && ctx.autoplay !== false && pb.duration() > 0) pb.play(); }); },
    play: function (id) { each(function (pb) { pb.play(); }, id); },
    pause: function (id) { each(function (pb) { pb.pause(); }, id); },
    resume: function (id) { each(function (pb) { pb.resume(); }, id); },
    stop: function (id) { each(function (pb) { pb.stop(); }, id); },
    restart: function (id) { each(function (pb) { pb.restart(); }, id); },
    reverse: function (id) { each(function (pb) { pb.reverse(); }, id); },
    seek: function (ms, id) { each(function (pb) { pb.seek(ms); }, id); },
    setSpeed: function (s, id) { each(function (pb) { pb.setSpeed(s); }, id); },
    refresh: function () { roots.forEach(function (n) { var pb = playbacks[n.id]; pb.duration(); pb.evaluate(); }); },
    state: function (out) {
      var pb = main0();
      out.time = pb.time; out.duration = pb.duration(); out.playing = roots.some(function (n) { return playbacks[n.id].playing; }); out.speed = pb.speed; out.direction = pb.dir;
    },
    destroy: function () { roots.forEach(function (n) { playbacks[n.id].destroy(); }); }
  };
};
