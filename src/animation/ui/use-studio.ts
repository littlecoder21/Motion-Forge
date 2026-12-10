import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Project } from '../project/types';
import { parseProject, serializeProject } from '../project/schema';
import { blankProject, sampleProject, starterProject } from '../project/samples';
import type { MotionForgeState } from '../runtime/index';
import type { OutlineNode, PickInfo } from '../preview/protocol';
import { createHistory } from './history';
import { collectDiagnostics } from './diagnostics';
import type { StageHandle } from './PreviewStage';

export const STORAGE_KEY = 'motionforge.animation.project.v1';
export type KeyframeRef = { animId: string; property: string; kfId: string };
export type Selection = { targetId: string | null; animationId: string | null; kf: KeyframeRef | null };
export type Viewport = 'fit' | 'desktop' | 'tablet' | 'mobile';

/**
 * The general-purpose demo project is the default experience. The image-between-sections starter is just one template
 * (see `loadStarter`), so it is never forced on anyone who opens the studio.
 */
function load(): Project {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (raw) { const r = parseProject(raw); if (r.ok) return r.project; }
  } catch { /* storage blocked: start from the demo project */ }
  return sampleProject();
}

/** All editor state for the Animation Studio. The project is plain data; every change goes through `commit`. */
export function useStudio() {
  const [project, setProject] = useState<Project>(load);
  const live = useRef(project);
  const history = useRef(createHistory<Project>(project)).current;
  const [, bump] = useState(0);
  const stage = useRef<StageHandle | null>(null);

  const [sel, setSel] = useState<Selection>({ targetId: null, animationId: null, kf: null });
  const [frame, setFrame] = useState<MotionForgeState | null>(null);
  const [picking, setPicking] = useState(false);
  const [outline, setOutline] = useState<OutlineNode[]>([]);
  const [lastPick, setLastPick] = useState<PickInfo | null>(null);
  const [viewport, setViewport] = useState<Viewport>('desktop');
  const [reduced, setReduced] = useState<boolean | 'auto'>('auto');
  const [timelineMode, setTimelineMode] = useState<'time' | 'scroll'>('time');
  const [toast, setToast] = useState<string | null>(null);
  const [addMenuFor, setAddMenuFor] = useState<string | null>(null);

  const commit = useCallback((fn: (p: Project) => Project, key?: string) => {
    const next = fn(live.current);
    if (next === live.current) return;
    live.current = next; history.push(next, key); setProject(next); bump((n) => n + 1);
  }, [history]);
  const replace = useCallback((next: Project) => { live.current = next; history.reset(next); setProject(next); setSel({ targetId: null, animationId: null, kf: null }); bump((n) => n + 1); }, [history]);
  const undo = useCallback(() => { const v = history.undo(); if (v) { live.current = v; setProject(v); bump((n) => n + 1); } }, [history]);
  const redo = useCallback(() => { const v = history.redo(); if (v) { live.current = v; setProject(v); bump((n) => n + 1); } }, [history]);

  // selection never points at something that no longer exists
  useEffect(() => {
    setSel((s) => {
      const t = s.targetId && project.targets.some((x) => x.id === s.targetId) ? s.targetId : null;
      const a = s.animationId && project.animations.some((x) => x.id === s.animationId) ? s.animationId : null;
      const kf = s.kf && project.animations.find((x) => x.id === s.kf!.animId)?.tracks.find((x) => x.property === s.kf!.property)?.keyframes.some((k) => k.id === s.kf!.kfId) ? s.kf : null;
      return t === s.targetId && a === s.animationId && kf === s.kf ? s : { targetId: t, animationId: a, kf };
    });
  }, [project]);

  // persistence
  useEffect(() => {
    const h = setTimeout(() => { try { localStorage.setItem(STORAGE_KEY, serializeProject(project)); } catch { /* quota or blocked */ } }, 400);
    return () => clearTimeout(h);
  }, [project]);

  useEffect(() => { if (!toast) return; const h = setTimeout(() => setToast(null), 3200); return () => clearTimeout(h); }, [toast]);

  const selectTarget = useCallback((id: string | null) => setSel({ targetId: id, animationId: null, kf: null }), []);
  const selectAnimation = useCallback((id: string | null) => {
    setSel((s) => ({ targetId: id ? live.current.animations.find((a) => a.id === id)?.targetId ?? s.targetId : s.targetId, animationId: id, kf: null }));
    const a = id ? live.current.animations.find((x) => x.id === id) : null;
    if (a) setTimelineMode(a.driver === 'scroll' ? 'scroll' : 'time');
  }, []);
  const selectKeyframe = useCallback((kf: KeyframeRef | null) => setSel((s) => ({ ...s, animationId: kf?.animId ?? s.animationId, kf })), []);

  const animation = useMemo(() => project.animations.find((a) => a.id === sel.animationId) ?? null, [project, sel.animationId]);
  const target = useMemo(() => project.targets.find((t) => t.id === sel.targetId) ?? null, [project, sel.targetId]);
  const diagnostics = useMemo(() => collectDiagnostics(project, frame), [project, frame]);

  /** Progress (0..1) of the selected animation at the current playhead, used by auto-key. */
  const playheadProgress = useCallback((a: Project['animations'][number] | null): number => {
    if (!a) return 0;
    if (a.driver === 'scroll') { const s = frame?.animations[a.id]; return typeof s?.progress === 'number' ? s.progress : 0; }
    const time = frame?.time ?? 0, d = a.timing.duration;
    return d > 0 ? Math.min(1, Math.max(0, (time - a.timing.delay) / d)) : 1;
  }, [frame]);

  return {
    project, commit, replace, undo, redo, canUndo: history.canUndo(), canRedo: history.canRedo(),
    sel, setSel, selectTarget, selectAnimation, selectKeyframe, animation, target,
    frame, setFrame, picking, setPicking, outline, setOutline, lastPick, setLastPick, viewport, setViewport, reduced, setReduced,
    timelineMode, setTimelineMode, toast, setToast, addMenuFor, setAddMenuFor, diagnostics, playheadProgress, stage,
    newBlank: () => replace(blankProject()), loadStarter: () => replace(starterProject()), loadSample: () => replace(sampleProject()),
  };
}
export type Studio = ReturnType<typeof useStudio>;
