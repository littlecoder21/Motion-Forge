import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize, Minimize, Pause, Play, Repeat, RotateCcw, SkipBack, SkipForward, StepBack, StepForward } from 'lucide-react';
import type { Project } from '@/lib/model';
import { MODULES, txKit, type TxConfig, type TxRenderer } from '@/lib/transitions';
import type { TxSlide } from '@/lib/transitions/kit.js';
import type { TxCompiled } from '@/lib/studio/anim.js';
import { createGpuTimer, type GpuTimer } from '@/lib/studio/gpu-timer';
import { QUALITY_NAMES, nextScale, type QualityName } from '@/lib/studio/calibrate';
import { StudioFieldOverlay, type FieldProps } from './StudioFieldOverlay';

export type StageProps = {
  live: TxConfig; list: TxCompiled[]; p: number; dir: 1 | -1; project: Project; playing: boolean; loop: boolean; fps: number; duration: number;
  onPlay(d: 1 | -1): void; onToggle(): void; onLoop(): void; onReset(): void; onScrub(p: number): void;
  /** Preview quality (how many noise octaves and blur taps the shader uses). It does not change the transition's own quality setting. */
  quality: QualityName; onQuality(q: QualityName): void;
  /** Draw only the combined mask: black is the outgoing picture, white the incoming one. */
  maskView: boolean; onMaskView(v: boolean): void;
  /** Lower the preview resolution on its own while playing slower than 30 fps. */
  autoRes: boolean; onAutoRes(v: boolean): void;
  gpuMs?: number; onGpuMs?(ms: number): void;
  /** Playback speed (a multiplier of the transition's duration) and single-frame stepping. */
  speed: number; onSpeed(v: number): void; onStep(d: 1 | -1): void;
  /** What the on-canvas handles need: the selected layer and how to edit it. */
  field: Omit<FieldProps, 'vectors'>;
};

const BLACK: TxSlide = { color: '#000000', accent: '#000000' }, WHITE: TxSlide = { color: '#ffffff', accent: '#ffffff' };
const QUALITY_LABEL: Record<QualityName, string> = { performance: 'Performance', balanced: 'Balanced', high: 'High' };
const ASPECTS: [string, number][] = [['16:9', 16 / 9], ['4:3', 4 / 3], ['1:1', 1], ['9:16', 9 / 16], ['21:9', 21 / 9]];
const SPEEDS = [0.1, 0.25, 0.5, 1, 2];

/** The live preview: the same GPU renderer the carousel uses, drawn at exactly the progress on the timeline, keyframes included. */
export function StudioStage(props: StageProps) {
  const { live, list, p, dir, project, playing, loop, fps, duration, quality, maskView, autoRes, gpuMs } = props;
  const canvas = useRef<HTMLCanvasElement>(null), section = useRef<HTMLElement>(null);
  const rend = useRef<TxRenderer | null>(null), timer = useRef<GpuTimer | null>(null), onGpu = useRef(props.onGpuMs); onGpu.current = props.onGpuMs;
  const [scale, setScale] = useState(1), [error, setError] = useState(''), [, bump] = useState(0);
  const [aspectName, setAspectName] = useState('16:9'), [handles, setHandles] = useState(false), [vectors, setVectors] = useState(false), [full, setFull] = useState(false);
  const aspect = ASPECTS.find((x) => x[0] === aspectName)?.[1] ?? 16 / 9;
  const slides = project.slides, a = slides[0], b = slides[Math.min(1, slides.length - 1)];
  // the mask view draws only the reveal layers (the same layer objects, so keyframes still apply): the result is the mask itself
  const maskCfg = useMemo(() => ({ ...live, layers: live.layers.filter((l) => l.on && MODULES[l.m]?.kind === 'reveal') }) as TxConfig, [live]);

  useEffect(() => {
    const c = canvas.current; if (!c) return;
    const r = txKit.createRenderer(c, { quality: 'balanced', onReady: () => bump((n) => n + 1) });
    rend.current = r; timer.current = r ? createGpuTimer(r.gl) : null;
    if (!r) setError('WebGL is not available here, so the preview cannot run. Exports fall back to the layout\'s CSS motion.');
    return () => { timer.current?.dispose(); timer.current = null; r?.dispose(); rend.current = null; };
  }, []);
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === section.current);
    document.addEventListener('fullscreenchange', on); return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  const toggleFull = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void section.current?.requestFullscreen?.(); };

  const draw = useCallback(() => {
    const r = rend.current, c = canvas.current; if (!r || !c || !a || !b) return;
    const w = c.clientWidth || 320, h = Math.max(2, Math.round(w / aspect));
    r.quality = quality;
    r.resize(w, h, (window.devicePixelRatio || 1) * scale);
    txKit.anim.apply(live, list, p);
    const cfg = maskView ? maskCfg : live;
    if (!r.prime(cfg)) { setError(r.error || 'Shader error'); return; }
    setError('');
    const d = txKit.dirOf(live, project.angle ?? 0, dir), from = maskView ? BLACK : dir > 0 ? a : b, to = maskView ? WHITE : dir > 0 ? b : a;
    const tm = timer.current;
    if (tm) { const ms = tm.poll(); if (ms !== undefined && !maskView) onGpu.current?.(ms / (scale * scale)); tm.begin(); } // normalised to 1x resolution so samples from different resolutions compare
    r.draw({ cfg, a: r.image(from), b: r.image(to), fa: txKit.focalOf(from), fb: txKit.focalOf(to), p, dir: d.dir, ds: d.ds });
    tm?.end();
  }, [live, maskCfg, maskView, list, p, dir, scale, quality, a, b, project.angle, aspect, full]);
  useEffect(() => { draw(); }, [draw]);
  useEffect(() => { if (autoRes && playing && fps > 0) setScale((s) => nextScale(s, fps)); }, [autoRes, playing, fps]);

  const scales = [0.5, 1, 2].includes(scale) ? [0.5, 1, 2] : [0.5, scale, 1, 2].sort((x, y) => x - y);
  const speeds = SPEEDS.includes(props.speed) ? SPEEDS : [...SPEEDS, props.speed].sort((x, y) => x - y);
  return <section ref={section} className={`st-stage ${full ? 'st-stage-full' : ''}`} aria-label="Preview">
    <div className="st-canvas">
      <canvas ref={canvas} style={{ aspectRatio: String(aspect) }} aria-label={`${maskView ? 'Mask of' : 'Preview of'} the ${live.name} transition at ${Math.round(p * 100)}%`} />
      {handles && <StudioFieldOverlay {...props.field} vectors={vectors} aspect={aspect} />}
      {error && <p className="st-err" role="alert">{error}</p>}
    </div>
    <div className="st-transport">
      <button type="button" onClick={() => props.onPlay(-1)} aria-label="Play the previous-slide direction" title="Previous"><SkipBack size={15} /></button>
      <button type="button" onClick={() => props.onStep(-1)} aria-label="Back one frame" title="Back one frame"><StepBack size={15} /></button>
      <button type="button" className="primary" onClick={props.onToggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={15} /> : <Play size={15} />}</button>
      <button type="button" onClick={() => props.onStep(1)} aria-label="Forward one frame" title="Forward one frame"><StepForward size={15} /></button>
      <button type="button" onClick={() => props.onPlay(1)} aria-label="Play the next-slide direction" title="Next"><SkipForward size={15} /></button>
      <button type="button" className={loop ? 'on' : ''} aria-pressed={loop} onClick={props.onLoop} aria-label="Loop" title="Loop"><Repeat size={15} /></button>
      <button type="button" onClick={props.onReset} aria-label="Back to start" title="Start"><RotateCcw size={15} /></button>
      <input type="range" min={0} max={1} step={0.001} value={p} aria-label="Transition progress" onChange={(e) => props.onScrub(parseFloat(e.target.value))} />
      <output className="st-pct">{Math.round(p * 100)}%</output>
    </div>
    <div className="st-meta">
      <span>{dir > 0 ? 'Next' : 'Previous'} · {duration} ms{fps ? ` · ${fps} fps` : ''}{gpuMs ? ` · GPU ${gpuMs.toFixed(1)} ms` : ''}</span>
      <div className="st-perf">
        <button type="button" className={`st-small st-toggle ${maskView ? 'on' : ''}`} aria-pressed={maskView} onClick={() => props.onMaskView(!maskView)} title="Show only the combined mask">Mask view</button>
        <select value={quality} aria-label="Preview quality" onChange={(e) => props.onQuality(e.target.value as QualityName)}>{QUALITY_NAMES.map((q) => <option key={q} value={q}>{QUALITY_LABEL[q]} quality</option>)}</select>
        <select value={scale} aria-label="Preview resolution" onChange={(e) => setScale(parseFloat(e.target.value))}>{scales.map((s) => <option key={s} value={s}>{s}× resolution</option>)}</select>
        <label className="st-check" title="Step the preview resolution down while playing below 30 fps"><input type="checkbox" checked={autoRes} onChange={(e) => props.onAutoRes(e.target.checked)} />Auto</label>
      </div>
      <div className="st-stage-extra">
        <select value={aspectName} aria-label="Preview aspect ratio" onChange={(e) => setAspectName(e.target.value)}>{ASPECTS.map(([n]) => <option key={n} value={n}>{n}</option>)}</select>
        <select value={props.speed} aria-label="Playback speed" onChange={(e) => props.onSpeed(parseFloat(e.target.value))}>{speeds.map((s) => <option key={s} value={s}>{s}× speed</option>)}</select>
        <button type="button" className={`st-small st-toggle ${handles ? 'on' : ''}`} aria-pressed={handles} onClick={() => setHandles((v) => !v)} title="Show drag handles for the selected effect on the preview. Double-click the preview to add a motion field there.">Handles</button>
        {handles && <button type="button" className={`st-small st-toggle ${vectors ? 'on' : ''}`} aria-pressed={vectors} onClick={() => setVectors((v) => !v)} title="Draw the direction of the placed field or vortex">Vectors</button>}
        <button type="button" className="st-small" onClick={toggleFull} aria-pressed={full} aria-label={full ? 'Leave full screen' : 'Full-screen preview'} title={full ? 'Leave full screen' : 'Full-screen preview'}>{full ? <Minimize size={13} /> : <Maximize size={13} />}</button>
      </div>
    </div>
  </section>;
}
