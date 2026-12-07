import { useMemo, useRef, useState, type MouseEvent as RME, type PointerEvent as RPE } from 'react';
import type { Animation } from '../project/types';
import { channelMeta } from '../project/channels';
import * as ops from '../project/ops';
import { IconButton, Segmented } from './controls';
import { Icon } from './icons';
import type { Studio } from './use-studio';

const LABEL_W = 190, ROW = 26;
function drag(e: RPE, move: (x: number, y: number, dx: number) => void, end?: () => void) {
  e.preventDefault(); e.stopPropagation();
  const x0 = e.clientX;
  const mv = (ev: PointerEvent) => move(ev.clientX, ev.clientY, ev.clientX - x0);
  const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); end?.(); };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
}

export function TimelinePanel({ studio }: { studio: Studio }) {
  const { project, frame, sel, timelineMode: mode } = studio;
  const [zoom, setZoom] = useState(140);        // px per second
  const [open, setOpen] = useState<Set<string>>(new Set());
  const area = useRef<HTMLDivElement>(null);
  const anims = useMemo(() => project.animations.filter((a) => (mode === 'time' ? a.driver === 'raf' : a.driver === 'scroll')), [project.animations, mode]);

  const total = useMemo(() => {
    let max = 2000;
    for (const a of anims) { const l = ops.animationLength(a, frame?.animations[a.id]?.elements ?? 1); max = Math.max(max, Number.isFinite(l) ? l : a.timing.delay + a.timing.duration * 2); }
    for (const t of project.timelines) max = Math.max(max, t.offset + 1000);
    return Math.ceil((max * 1.12 + 300) / 500) * 500;
  }, [anims, project.timelines, frame]);
  const pxMs = zoom / 1000;
  const widthPx = mode === 'time' ? total * pxMs : 0;

  /** x in the track area -> milliseconds (time) or 0..1 (scroll) */
  const xToValue = (clientX: number) => {
    const r = area.current!.getBoundingClientRect(), x = clientX - r.left + area.current!.scrollLeft;
    return mode === 'time' ? Math.max(0, x / pxMs) : Math.min(1, Math.max(0, x / (area.current!.clientWidth || 1)));
  };
  const toX = (v: number) => (mode === 'time' ? v * pxMs : `${v * 100}%`);

  const selAnim = sel.animationId ? project.animations.find((a) => a.id === sel.animationId) ?? null : null;
  const headMs = frame?.time ?? 0;
  const headScroll = selAnim?.driver === 'scroll' ? (typeof frame?.animations[selAnim.id]?.progress === 'number' ? (frame!.animations[selAnim.id].progress as number) : 0) : (frame?.scroll.progress ?? 0);
  const headStart = (a: Animation) => (mode === 'scroll' && a.scroll ? a.scroll.span[0] : 0);
  void headStart;

  const seek = (clientX: number) => {
    const v = xToValue(clientX);
    if (mode === 'time') studio.stage.current?.cmd('seek', Math.round(v));
    else studio.stage.current?.cmd('scrollTo', v, selAnim?.driver === 'scroll' ? selAnim.id : undefined);
  };
  const ticks = useMemo(() => {
    if (mode === 'scroll') return Array.from({ length: 11 }, (_, i) => ({ v: i / 10, label: `${i * 10}%` }));
    const steps = [0.1, 0.25, 0.5, 1, 2, 5, 10], step = steps.find((s) => s * zoom >= 64) ?? 10;
    return Array.from({ length: Math.floor(total / 1000 / step) + 1 }, (_, i) => ({ v: i * step * 1000, label: `${Math.round(i * step * 100) / 100}s` }));
  }, [mode, zoom, total]);

  const rowsFor = (a: Animation) => {
    const rows: Animation['tracks'] = a.tracks, expanded = open.has(a.id) || sel.animationId === a.id;
    return { rows, expanded };
  };
  // bar geometry in "value" units (ms for time, 0..1 for scroll)
  const bar = (a: Animation) => {
    if (mode === 'scroll') { const s = a.scroll!; return { from: s.span[0], len: s.span[1] - s.span[0], kfLen: s.span[1] - s.span[0], tail: 0 }; }
    const d = a.timing.duration, rep = a.timing.repeat === -1 ? 1 : a.timing.repeat, spread = a.stagger ? (a.stagger.amount ?? a.stagger.each * Math.max(0, (frame?.animations[a.id]?.elements ?? 1) - 1)) : 0;
    return { from: a.timing.delay, len: d * (rep + 1), kfLen: d, tail: spread };
  };
  const px = (v: number) => (mode === 'time' ? v * pxMs : v * (area.current?.clientWidth ?? 600));

  const startBarDrag = (e: RPE, a: Animation, kind: 'move' | 'start' | 'end') => {
    if (a.ui?.locked) return;
    const b = bar(a), startVal = xToValue(e.clientX);
    studio.selectAnimation(a.id);
    drag(e, (x) => {
      const v = xToValue(x), dv = v - startVal;
      if (mode === 'time') {
        if (kind === 'move') studio.commit((p) => ops.updateAnimation(p, a.id, { timing: { delay: Math.max(0, Math.round((b.from + dv) / 10) * 10) } }), `bar:${a.id}`);
        else if (kind === 'end') studio.commit((p) => ops.updateAnimation(p, a.id, { timing: { duration: Math.max(10, Math.round((a.timing.duration + dv / (a.timing.repeat === -1 ? 2 : a.timing.repeat + 1)) / 10) * 10) } }), `bar:${a.id}`);
      } else {
        const [s0, s1] = a.scroll!.span;
        const span: [number, number] = kind === 'move' ? [Math.min(1 - (s1 - s0), Math.max(0, s0 + dv)), 0] : [s0, s1];
        if (kind === 'move') span[1] = span[0] + (s1 - s0); else if (kind === 'start') span[0] = Math.min(s1 - 0.02, Math.max(0, v)); else span[1] = Math.max(s0 + 0.02, Math.min(1, v));
        studio.commit((p) => ops.updateAnimation(p, a.id, { scroll: { span: [Math.round(span[0] * 1000) / 1000, Math.round(span[1] * 1000) / 1000] } }), `bar:${a.id}`);
      }
    });
  };
  const startKfDrag = (e: RPE, a: Animation, property: string, kfId: string) => {
    if (a.ui?.locked) return;
    studio.selectKeyframe({ animId: a.id, property, kfId });
    const b = bar(a);
    drag(e, (x) => {
      const v = xToValue(x), t = mode === 'time' ? (v - b.from) / Math.max(1, b.kfLen) : (v - b.from) / Math.max(0.001, b.kfLen);
      studio.commit((p) => ops.moveKeyframe(p, a.id, property, kfId, Math.round(Math.min(1, Math.max(0, t)) * 1000) / 1000), `kfd:${kfId}`);
    });
  };
  const addKfAt = (e: RME, a: Animation, property: string) => {
    const b = bar(a), v = xToValue(e.clientX), t = Math.min(1, Math.max(0, (v - b.from) / Math.max(0.001, b.kfLen)));
    const val = ops.valueAt(a, property, t);
    if (val === null) return;
    studio.commit((p) => ops.setKeyframe(p, a.id, property, Math.round(t * 1000) / 1000, val).project);
  };

  const headX = mode === 'time' ? headMs * pxMs : undefined;
  return (
    <section className="ams-timeline" aria-label="Timeline">
      <header className="ams-tl-head">
        <Segmented value={mode} onChange={studio.setTimelineMode} options={[{ value: 'time', label: 'Time', icon: 'clock' }, { value: 'scroll', label: 'Scroll', icon: 'scroll' }]} />
        <span className="ams-tl-readout">{mode === 'time' ? `${(headMs / 1000).toFixed(2)}s of ${Number.isFinite(frame?.duration ?? 0) ? ((frame?.duration ?? 0) / 1000).toFixed(2) + 's' : '∞'}` : `scroll ${Math.round(headScroll * 100)}%`}</span>
        {mode === 'time' && <label className="ams-zoom">Zoom <input type="range" min={40} max={400} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Timeline zoom" /></label>}
        <span className="ams-spacer" />
        {selAnim && selAnim.driver === (mode === 'time' ? 'raf' : 'scroll') && sel.kf && <span className="ams-tl-hint">Delete removes the selected keyframe</span>}
        <span className="ams-tl-hint">{mode === 'time' ? 'Drag a bar to move it, its right edge to change duration. Double-click a property row to add a keyframe.' : 'Bars show each animation’s slice of its scroll range. Drag the playhead to scroll the preview.'}</span>
      </header>
      <div className="ams-tl-body">
        <div className="ams-tl-labels" style={{ width: LABEL_W }}>
          <div className="ams-tl-corner" />
          {anims.map((a) => {
            const { rows, expanded } = rowsFor(a);
            return (
              <div key={a.id}>
                <div className={`ams-tl-label${sel.animationId === a.id ? ' sel' : ''}${!a.enabled ? ' muted' : ''}`} style={{ height: ROW }} onClick={() => studio.selectAnimation(a.id)}>
                  <button type="button" className="ams-twist" aria-label={expanded ? 'Collapse' : 'Expand'} onClick={(e) => { e.stopPropagation(); setOpen((s) => { const n = new Set(s); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); return n; }); }}><Icon name={expanded ? 'chevD' : 'chevR'} size={11} /></button>
                  <span className="ams-ellipsis">{a.name}</span><small>{project.targets.find((t) => t.id === a.targetId)?.name}</small>
                  <IconButton icon={a.enabled ? 'eye' : 'eyeOff'} label={a.enabled ? 'Disable' : 'Enable'} size={12} onClick={() => studio.commit((p) => ops.updateAnimation(p, a.id, { enabled: !a.enabled }))} />
                </div>
                {expanded && rows.map((t) => <div key={t.id} className="ams-tl-label prop" style={{ height: ROW }}>{channelMeta(t.property)?.label ?? t.property}</div>)}
              </div>
            );
          })}
          {!anims.length && <div className="ams-empty pad">{mode === 'time' ? 'No time-based animations.' : 'No scroll animations.'}</div>}
        </div>
        <div className="ams-tl-area" ref={area}>
          <div className="ams-tl-inner" style={mode === 'time' ? { width: widthPx } : undefined}>
            <div className="ams-tl-ruler" onPointerDown={(e) => { seek(e.clientX); drag(e, (x) => seek(x)); }}>
              {ticks.map((t) => <span key={t.label} style={{ left: toX(t.v) }}>{t.label}</span>)}
            </div>
            {anims.map((a) => {
              const { rows, expanded } = rowsFor(a), b = bar(a), infinite = mode === 'time' && a.timing.repeat === -1;
              const tone = a.driver === 'scroll' ? 'scroll' : 'time';
              return (
                <div key={a.id} className="ams-tl-group">
                  <div className={`ams-tl-row${sel.animationId === a.id ? ' sel' : ''}`} style={{ height: ROW }}>
                    <div className={`ams-bar ${tone}${!a.enabled ? ' off' : ''}${a.ui?.locked ? ' locked' : ''}`} style={{ left: mode === 'time' ? px(b.from) : `${b.from * 100}%`, width: mode === 'time' ? Math.max(8, px(b.len)) : `${b.len * 100}%` }} onPointerDown={(e) => startBarDrag(e, a, 'move')} title={a.name}>
                      <i className="ams-bar-handle start" onPointerDown={(e) => mode === 'scroll' && startBarDrag(e, a, 'start')} style={{ display: mode === 'scroll' ? undefined : 'none' }} />
                      <span>{a.name}{infinite ? ' ∞' : ''}</span>
                      <i className="ams-bar-handle end" onPointerDown={(e) => startBarDrag(e, a, 'end')} />
                    </div>
                    {b.tail > 0 && <div className="ams-bar-tail" style={{ left: px(b.from + b.len), width: px(b.tail) }} title="Stagger spread" />}
                  </div>
                  {expanded && rows.map((t) => (
                    <div key={t.id} className="ams-tl-row prop" style={{ height: ROW }} onDoubleClick={(e) => addKfAt(e, a, t.property)}>
                      {t.keyframes.map((k) => {
                        const v = b.from + k.t * b.kfLen, isSel = sel.kf?.kfId === k.id;
                        return <button key={k.id} type="button" className={`ams-kf${isSel ? ' sel' : ''}${k.hold ? ' hold' : ''}`} style={{ left: mode === 'time' ? px(v) : `${v * 100}%` }} aria-label={`${channelMeta(t.property)?.label} keyframe at ${mode === 'time' ? Math.round(k.t * a.timing.duration) + ' ms' : Math.round(k.t * 100) + '%'}`} onPointerDown={(e) => startKfDrag(e, a, t.property, k.id)} onDoubleClick={(e) => e.stopPropagation()} />;
                      })}
                    </div>
                  ))}
                </div>
              );
            })}
            <div className="ams-playhead" style={{ left: mode === 'time' ? headX : `${headScroll * 100}%` }}><i /></div>
          </div>
        </div>
      </div>
    </section>
  );
}
