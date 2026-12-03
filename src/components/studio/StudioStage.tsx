import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, Repeat, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import type { Project } from '@/lib/model';
import { txKit, type TxConfig, type TxRenderer } from '@/lib/transitions';
import type { TxCompiled } from '@/lib/studio/anim.js';

export type StageProps = {
  live: TxConfig; list: TxCompiled[]; p: number; dir: 1 | -1; project: Project; playing: boolean; loop: boolean; fps: number; duration: number;
  onPlay(d: 1 | -1): void; onToggle(): void; onLoop(): void; onReset(): void; onScrub(p: number): void;
};

/** The live preview: the same GPU renderer the carousel uses, drawn at exactly the progress on the timeline, keyframes included. */
export function StudioStage(props: StageProps) {
  const { live, list, p, dir, project, playing, loop, fps, duration } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const rend = useRef<TxRenderer | null>(null);
  const [scale, setScale] = useState(1), [error, setError] = useState(''), [, bump] = useState(0);
  const slides = project.slides, a = slides[0], b = slides[Math.min(1, slides.length - 1)];

  useEffect(() => {
    const c = canvas.current; if (!c) return;
    const r = txKit.createRenderer(c, { quality: 'balanced', onReady: () => bump((n) => n + 1) });
    rend.current = r; if (!r) setError('WebGL is not available here, so the preview cannot run. Exports fall back to the layout\'s CSS motion.');
    return () => { r?.dispose(); rend.current = null; };
  }, []);

  const draw = useCallback(() => {
    const r = rend.current, c = canvas.current; if (!r || !c || !a || !b) return;
    const w = c.clientWidth || 320, h = Math.round(w * 9 / 16);
    r.resize(w, h, (window.devicePixelRatio || 1) * scale);
    txKit.anim.apply(live, list, p);
    if (!r.prime(live)) { setError(r.error || 'Shader error'); return; }
    setError('');
    const d = txKit.dirOf(live, project.angle ?? 0, dir), from = dir > 0 ? a : b, to = dir > 0 ? b : a;
    r.draw({ cfg: live, a: r.image(from), b: r.image(to), fa: txKit.focalOf(from), fb: txKit.focalOf(to), p, dir: d.dir, ds: d.ds });
  }, [live, list, p, dir, scale, a, b, project.angle]);
  useEffect(() => { draw(); }, [draw]);

  return <section className="st-stage" aria-label="Preview">
    <div className="st-canvas"><canvas ref={canvas} aria-label={`Preview of the ${live.name} transition at ${Math.round(p * 100)}%`} />{error && <p className="st-err" role="alert">{error}</p>}</div>
    <div className="st-transport">
      <button type="button" onClick={() => props.onPlay(-1)} aria-label="Play the previous-slide direction" title="Previous"><SkipBack size={15} /></button>
      <button type="button" className="primary" onClick={props.onToggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={15} /> : <Play size={15} />}</button>
      <button type="button" onClick={() => props.onPlay(1)} aria-label="Play the next-slide direction" title="Next"><SkipForward size={15} /></button>
      <button type="button" className={loop ? 'on' : ''} aria-pressed={loop} onClick={props.onLoop} aria-label="Loop" title="Loop"><Repeat size={15} /></button>
      <button type="button" onClick={props.onReset} aria-label="Back to start" title="Start"><RotateCcw size={15} /></button>
      <input type="range" min={0} max={1} step={0.001} value={p} aria-label="Transition progress" onChange={(e) => props.onScrub(parseFloat(e.target.value))} />
      <output className="st-pct">{Math.round(p * 100)}%</output>
    </div>
    <div className="st-meta">
      <span>{dir > 0 ? 'Next' : 'Previous'} · {duration} ms{fps ? ` · ${fps} fps` : ''}</span>
      <select value={scale} aria-label="Preview resolution" onChange={(e) => setScale(parseFloat(e.target.value))}><option value={0.5}>0.5× resolution</option><option value={1}>1× resolution</option><option value={2}>2× resolution</option></select>
    </div>
  </section>;
}
