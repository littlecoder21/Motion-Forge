import { useEffect, useRef, useState } from 'react';
import type { Project } from '@/lib/model';
import { txKit, presetConfig, type TxPreset, type TxRenderer } from '@/lib/transitions';

/** One shared offscreen renderer draws every thumbnail (browsers limit WebGL contexts), one at a time, only for visible cards. */
let shared: { r: TxRenderer; c: HTMLCanvasElement } | null = null;
const cache = new Map<string, string>();
let queue: Promise<void> = Promise.resolve();
const getShared = () => {
  if (shared) return shared;
  const c = document.createElement('canvas'); c.width = 240; c.height = 135;
  const r = txKit.createRenderer(c, { quality: 'performance', keep: true, maxImages: 6 }); if (!r) return null;
  r.resize(240, 135, 1); shared = { r, c }; return shared;
};
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));

async function render(preset: TxPreset, project: Project): Promise<string> {
  const key = `${preset.id}|${project.slides[0]?.image}|${project.slides[1]?.image}`;
  const hit = cache.get(key); if (hit !== undefined) return hit;
  const s = getShared(); if (!s) return '';
  const A = project.slides[0], B = project.slides[Math.min(1, project.slides.length - 1)];
  const hA = s.r.image(A), hB = s.r.image(B);
  for (let i = 0; i < 40 && (hA.state === 'loading' || hB.state === 'loading'); i++) await wait(50);
  const cfg = txKit.normalize(presetConfig(preset)); if (!cfg || !s.r.prime(cfg)) return '';
  const d = txKit.dirOf(cfg, 0, 1);
  s.r.draw({ cfg, a: hA, b: hB, fa: txKit.focalOf(A), fb: txKit.focalOf(B), p: 0.5, dir: d.dir, ds: d.ds });
  const url = s.c.toDataURL('image/jpeg', 0.7); cache.set(key, url); return url;
}

export function TxThumb({ preset, project }: { preset: TxPreset; project: Project }) {
  const host = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState('');
  useEffect(() => {
    const el = host.current; if (!el) return; let dead = false;
    const go = () => { queue = queue.then(async () => { if (dead) return; try { const u = await render(preset, project); if (!dead) setSrc(u); } catch { /* thumbnails are optional */ } }); };
    if (!('IntersectionObserver' in window)) { go(); return () => { dead = true; }; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: '80px' }); io.observe(el);
    return () => { dead = true; io.disconnect(); };
  }, [preset, project.slides[0]?.image, project.slides[1]?.image]);
  return <span ref={host} className="tx-thumb" aria-hidden="true">{src ? <img src={src} alt="" /> : <i />}</span>;
}
