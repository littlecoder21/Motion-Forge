import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import './animation-studio.css';
import './scene-layers.css';
import { useSheet } from '../../components/mobile/useSheet';
import { ExportPanel } from './ExportPanel';
import { Inspector } from './Inspector';
import { PreviewStage } from './PreviewStage';
import { AddAnimationMenu, ScenePanel } from './ScenePanel';
import { TimelinePanel } from './TimelinePanel';
import { Toolbar } from './Toolbar';
import { useStudio } from './use-studio';
import * as ops from '../project/ops';
import type { HighlightItem } from '../preview/protocol';

const WIDTH = { fit: null, desktop: 1280, tablet: 820, mobile: 390 } as const;
const COLLAPSE_KEY = 'mf-animation-scene-collapsed';
const EDGE_PX = 22, OPEN_DX = 46, CLOSE_DX = 56;

function readCollapsed(): boolean { try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; } }

/** Time- and scroll-driven animation editor. Self-contained: it shares nothing with the carousel builder except the page it lives in. */
export default function AnimationStudio({ onBack }: { onBack?: () => void }) {
  const studio = useStudio();
  const { project, sel, picking } = studio;
  const [exporting, setExporting] = useState(false);
  /** Phone: the scene layers are a drawer on the left. Desktop: they are a column that can fold into a rail. */
  const [sceneOpen, setSceneOpen] = useState(false);
  const [sceneCollapsed, setSceneCollapsed] = useState(readCollapsed);
  const [tabPulse, setTabPulse] = useState(false);
  // Seeded from the real window so a phone never paints the desktop layout for a frame before the drawer takes over.
  const [layout, setLayout] = useState(() => ({ viewportH: typeof window === 'undefined' ? 0 : window.visualViewport?.height ?? window.innerHeight, toolbarH: 0, compact: typeof window !== 'undefined' && window.innerWidth <= 820 }));
  const wasOpen = useRef(false);

  useEffect(() => {
    const toolbar = document.querySelector<HTMLElement>('.ams-toolbar');
    const measure = () => setLayout({
      viewportH: window.visualViewport?.height ?? window.innerHeight,
      toolbarH: toolbar?.offsetHeight ?? 0,
      compact: window.innerWidth <= 820,
    });
    measure();
    const observer = toolbar ? new ResizeObserver(measure) : null;
    if (toolbar && observer) observer.observe(toolbar);
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, []);
  const panelAvail = Math.max(260, layout.viewportH - layout.toolbarH);
  const inspectorSheet = useSheet(panelAvail, { storageKey: 'mf-animation-inspector-frac', initialFrac: 0.28 });

  const toggleCollapsed = useCallback(() => setSceneCollapsed((c) => { const next = !c; try { localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0'); } catch { /* storage unavailable */ } return next; }), []);
  const closeScene = useCallback(() => setSceneOpen(false), []);
  const leaveScene = useCallback(() => { if (layout.compact) setSceneOpen(false); }, [layout.compact]);

  // Going from a phone-size window to a desktop one must not leave a drawer "open".
  useEffect(() => { if (!layout.compact) setSceneOpen(false); }, [layout.compact]);

  // Focus moves into the drawer when it opens and back to the toggle when it closes.
  useEffect(() => {
    if (!layout.compact) { wasOpen.current = false; return; }
    if (sceneOpen) {
      wasOpen.current = true;
      const raf = requestAnimationFrame(() => document.querySelector<HTMLElement>('#ams-scene-panel .ams-sl-layer.sel .ams-sl-main, #ams-scene-panel .ams-sl-main')?.focus({ preventScroll: true }));
      return () => cancelAnimationFrame(raf);
    }
    if (wasOpen.current) {
      wasOpen.current = false;
      const active = document.activeElement as HTMLElement | null;
      if (!active || active === document.body || document.getElementById('ams-scene-panel')?.contains(active)) document.querySelector<HTMLElement>('.ams-scene-tab, .ams-scene-toggle')?.focus({ preventScroll: true });
    }
  }, [sceneOpen, layout.compact]);

  // Swipe in from the left edge to open the layers, swipe left on them (or on the dimmed preview) to close them.
  useEffect(() => {
    if (!layout.compact) return;
    let x0 = 0, y0 = 0, mode: 'open' | 'close' | null = null;
    const start = (e: TouchEvent) => {
      mode = null;
      if (e.touches.length !== 1) return;
      const t = e.touches[0], target = e.target as HTMLElement | null;
      x0 = t.clientX; y0 = t.clientY;
      if (!sceneOpen && x0 <= EDGE_PX) mode = 'open';
      else if (sceneOpen && target && (target.closest('#ams-scene-panel') || target.closest('.ams-scene-backdrop'))) mode = 'close';
    };
    const move = (e: TouchEvent) => {
      if (!mode || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
      if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx) * 1.2) { mode = null; return; }      // a vertical scroll, not a swipe
      if (mode === 'open' && dx > OPEN_DX) { setSceneOpen(true); mode = null; }
      else if (mode === 'close' && dx < -CLOSE_DX) { setSceneOpen(false); mode = null; }
    };
    const end = () => { mode = null; };
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchmove', move, { passive: true });
    document.addEventListener('touchend', end, { passive: true });
    document.addEventListener('touchcancel', end, { passive: true });
    return () => {
      document.removeEventListener('touchstart', start); document.removeEventListener('touchmove', move);
      document.removeEventListener('touchend', end); document.removeEventListener('touchcancel', end);
    };
  }, [layout.compact, sceneOpen]);

  const highlights = useMemo<HighlightItem[]>(() => {
    const list: HighlightItem[] = [];
    const t = project.targets.find((x) => x.id === sel.targetId);
    const add = (id: string | null | undefined, kind: HighlightItem['kind'], label: string) => {
      const tg = project.targets.find((x) => x.id === id); if (!tg || tg.kind === 'page' || tg.hidden) return;
      const sels = tg.kind === 'group' ? (tg.members ?? []).map((m) => project.targets.find((x) => x.id === m)).filter(Boolean).map((m) => m!.kind === 'children' ? `${m!.selector} > *` : m!.selector!) : [tg.kind === 'children' ? `${tg.selector} > *` : tg.selector!];
      sels.filter(Boolean).forEach((s) => list.push({ selector: s, kind, label }));
    };
    if (studio.animation) {
      add(studio.animation.targetId, 'sel', project.targets.find((x) => x.id === studio.animation!.targetId)?.name ?? '');
      if (studio.animation.scroll?.trigger) add(studio.animation.scroll.trigger, 'trig', 'trigger');
    } else if (t) add(t.id, 'sel', t.name);
    return list;
  }, [project.targets, sel.targetId, studio.animation]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null, typing = !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) studio.redo(); else studio.undo(); return; }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); studio.redo(); return; }
      if (typing) { if (e.key === 'Escape' && sceneOpen && layout.compact && el?.closest('#ams-scene-panel')) { (el as HTMLElement).blur(); } return; }
      if (e.key === ' ') { e.preventDefault(); const f = studio.frame; studio.stage.current?.cmd(f?.playing ? 'pause' : f && f.time >= f.duration - 1 ? 'restart' : 'resume'); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && studio.sel.kf) { const k = studio.sel.kf; studio.commit((p) => ops.removeKeyframe(p, k.animId, k.property, k.kfId)); }
      else if (e.key === 'Escape') { if (exporting) setExporting(false); else if (studio.addMenuFor) studio.setAddMenuFor(null); else if (studio.picking) studio.setPicking(false); else if (sceneOpen) setSceneOpen(false); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const onPick = (info: { selector: string; tag: string; id: string; classes: string[]; text: string }) => {
    studio.setLastPick(info as never);
    const existing = project.targets.find((t) => t.selector === info.selector);
    const nudge = () => { if (layout.compact) { setTabPulse(true); setTimeout(() => setTabPulse(false), 1900); } };
    if (existing) { studio.selectTarget(existing.id); studio.setToast(`Selected “${existing.name}”`); nudge(); return; }
    const name = info.id ? `#${info.id}` : info.classes[0] ? `.${info.classes[0]}` : info.text || info.tag;
    let id = '';
    studio.commit((p) => { const r = ops.addTarget(p, { name, kind: 'element', selector: info.selector, parentId: p.targets.find((t) => t.kind === 'page')?.id ?? null }); id = r.id; return r.project; });
    setTimeout(() => studio.selectTarget(id), 0);
    studio.setToast(layout.compact ? `Added ${info.selector}. Open Layers to animate it.` : `Added ${info.selector}`);
    nudge();
  };

  const layerCount = project.targets.filter((t) => t.kind !== 'page').length;
  const sceneState = layout.compact ? (sceneOpen ? 'open' : 'closed') : (sceneCollapsed ? 'collapsed' : 'expanded');

  return (
    <div className="ams" data-testid="animation-studio" style={{ '--ams-toolbar-h': `${layout.toolbarH}px` } as CSSProperties}>
      <Toolbar studio={studio} onExport={() => setExporting(true)} onBack={onBack} sceneOpen={sceneOpen} onToggleScene={() => setSceneOpen((open) => !open)} />
      {layout.compact && sceneOpen && <button type="button" className="ams-scene-backdrop" aria-label="Close scene layers" onClick={closeScene} />}
      {layout.compact && (
        <>
          <div className={`ams-edge-zone${sceneOpen ? ' off' : ''}`} aria-hidden="true" />
          <button type="button" className={`ams-scene-tab${sceneOpen ? ' hide' : ''}${tabPulse ? ' pulse' : ''}`} aria-label="Open Layers drawer" aria-expanded={sceneOpen} aria-controls="ams-scene-panel" tabIndex={sceneOpen ? -1 : 0} onClick={() => setSceneOpen(true)}>
            <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
            <span>Layers</span><b>{layerCount}</b>
          </button>
        </>
      )}
      <div className="ams-main" data-scene={sceneState}>
        <ScenePanel
          studio={studio}
          compact={layout.compact}
          collapsed={!layout.compact && sceneCollapsed}
          onToggleCollapsed={toggleCollapsed}
          onClose={closeScene}
          onLeave={leaveScene}
          className={layout.compact ? `mobile-drawer${sceneOpen ? ' open' : ' closed'}` : ''}
        />
        <div className="ams-center">
          <PreviewStage project={project} reduced={studio.reduced} width={WIDTH[studio.viewport]} picking={picking} highlights={highlights}
            onState={studio.setFrame} onPick={onPick} onOutline={studio.setOutline} onError={(m) => studio.setToast(m)} handle={studio.stage} />
          <TimelinePanel studio={studio} />
        </div>
        <Inspector
          studio={studio}
          style={layout.compact ? { height: inspectorSheet.heightPx } : undefined}
          className={layout.compact && inspectorSheet.dragging ? 'dragging' : ''}
        >
          {layout.compact && <PanelResizeGrip label="Inspector panel" sheet={inspectorSheet} />}
        </Inspector>
      </div>
      {studio.addMenuFor && <div className="ams-popover" onClick={() => studio.setAddMenuFor(null)}><div onClick={(e) => e.stopPropagation()}><AddAnimationMenu studio={studio} targetId={studio.addMenuFor} onClose={() => studio.setAddMenuFor(null)} /></div></div>}
      {exporting && <ExportPanel studio={studio} onClose={() => setExporting(false)} />}
      {studio.toast && <div className="ams-toast" role="status">{studio.toast}</div>}
    </div>
  );
}

function PanelResizeGrip({ label, className = '', sheet }: { label: string; className?: string; sheet: ReturnType<typeof useSheet> }) {
  return <div
    className={`ams-resize-grip ${className}`}
    role="separator"
    aria-orientation="horizontal"
    aria-label={`Resize ${label}. Drag, or use arrow keys.`}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={Math.round(sheet.frac * 100)}
    tabIndex={0}
    {...sheet.handleProps}
  ><i /><span>Resize {label.toLowerCase()}</span></div>;
}
