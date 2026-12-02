import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import type { Project } from '@/lib/model';
import { txKit, type TxConfig, type TxRenderer } from '@/lib/transitions';

/**
 * Live preview of the transition on the project's own images, rendered by the same engine the carousel uses.
 * Scrub to inspect any frame, play either direction, or hold "Original" to compare with the untouched preset.
 */
export function TxLab({ cfg, original, project }: { cfg: TxConfig; original: TxConfig | null; project: Project }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const rend = useRef<TxRenderer | null>(null);
  const [t, setT] = useState(0.5), [dir, setDir] = useState<1 | -1>(1), [playing, setPlaying] = useState(false), [fps, setFps] = useState(0);
  const [scale, setScale] = useState(1), [error, setError] = useState(''), [holding, setHolding] = useState(false), [, bump] = useState(0);
  const slides = project.slides, a = slides[0], b = slides[Math.min(1, slides.length - 1)];
  const timeRef = useRef(t); timeRef.current = t;

  useEffect(() => {
    const c = canvas.current; if (!c) return;
    const r = txKit.createRenderer(c, { quality: 'balanced', onReady: () => bump((n) => n + 1) });
    rend.current = r; if (!r) setError('WebGL is not available here. Exports fall back to the layout\'s CSS motion.');
    return () => { r?.dispose(); rend.current = null; };
  }, []);

  const shown = holding && original ? original : cfg;
  const draw = useCallback((time: number) => {
    const r = rend.current, c = canvas.current; if (!r || !c || !a || !b) return;
    const w = c.clientWidth || 320, h = Math.round(w * 9 / 16);
    r.resize(w, h, (window.devicePixelRatio || 1) * scale);
    const ok = r.prime(shown); if (!ok) { setError(r.error || 'Shader error'); return; } setError('');
    const d = txKit.dirOf(shown, project.angle ?? 0, dir);
    const ease = txKit.makeCurve(shown.ease);
    const from = dir > 0 ? a : b, to = dir > 0 ? b : a;
    r.draw({ cfg: shown, a: r.image(from), b: r.image(to), fa: txKit.focalOf(from), fb: txKit.focalOf(to), p: ease(time), dir: d.dir, ds: d.ds });
  }, [shown, a, b, dir, scale, project.angle]);

  useEffect(() => { draw(t); }, [draw, t]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = 0, acc = 0, n = 0;
    const tick = (now: number) => {
      if (last) { acc += now - last; n++; if (n === 20) { setFps(Math.round(1000 / (acc / n))); acc = 0; n = 0; } }
      const dt = last ? now - last : 16; last = now;
      const nt = timeRef.current + dt / shown.duration;
      if (nt >= 1) { setT(1); setPlaying(false); return; }
      setT(nt); raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, shown.duration]);

  const play = (d: 1 | -1) => { setDir(d); setT(0); setPlaying(true); };

  return <div className="tx-lab">
    <div className="tx-stage"><canvas ref={canvas} aria-label={`Preview of the ${cfg.name} transition`} />{error && <p className="tx-err" role="alert">{error}</p>}</div>
    <div className="tx-transport">
      <button type="button" onClick={() => play(-1)} aria-label="Play previous direction" title="Previous"><SkipBack size={15} /></button>
      <button type="button" className="primary" onClick={() => (playing ? setPlaying(false) : play(dir))} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={15} /> : <Play size={15} />}</button>
      <button type="button" onClick={() => play(1)} aria-label="Play next direction" title="Next"><SkipForward size={15} /></button>
      <button type="button" onClick={() => { setPlaying(false); setT(0); }} aria-label="Back to start" title="Reset"><RotateCcw size={15} /></button>
      <input type="range" min={0} max={1} step={0.001} value={t} aria-label="Scrub transition progress" onChange={(e) => { setPlaying(false); setT(parseFloat(e.target.value)); }} />
      <span className="tx-pct">{Math.round(t * 100)}%</span>
    </div>
    <div className="tx-lab-meta">
      <span>{dir > 0 ? 'Next' : 'Previous'} · {cfg.duration} ms{fps ? ` · ${fps} fps` : ''}</span>
      <select value={scale} aria-label="Preview resolution" onChange={(e) => setScale(parseFloat(e.target.value))}><option value={0.5}>0.5× res</option><option value={1}>1× res</option><option value={2}>2× res</option></select>
      {original && <button type="button" className="tx-hold" onPointerDown={() => setHolding(true)} onPointerUp={() => setHolding(false)} onPointerLeave={() => setHolding(false)} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') setHolding(true); }} onKeyUp={() => setHolding(false)}>Hold for original</button>}
    </div>
  </div>;
}
