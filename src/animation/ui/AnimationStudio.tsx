import { useEffect, useMemo, useRef, useState } from 'react';
import './animation-studio.css';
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

/** Time- and scroll-driven animation editor. Self-contained: it shares nothing with the carousel builder except the page it lives in. */
export default function AnimationStudio({ onBack }: { onBack?: () => void }) {
  const studio = useStudio();
  const { project, sel, picking } = studio;
  const [exporting, setExporting] = useState(false);
  const [sceneDrawerOpen, setSceneDrawerOpen] = useState(false);
  const [layout, setLayout] = useState({ viewportH: 0, toolbarH: 0, compact: false });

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
      if (typing) return;
      if (e.key === ' ') { e.preventDefault(); const f = studio.frame; studio.stage.current?.cmd(f?.playing ? 'pause' : f && f.time >= f.duration - 1 ? 'restart' : 'resume'); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && studio.sel.kf) { const k = studio.sel.kf; studio.commit((p) => ops.removeKeyframe(p, k.animId, k.property, k.kfId)); }
      else if (e.key === 'Escape') { if (exporting) setExporting(false); else if (studio.addMenuFor) studio.setAddMenuFor(null); else if (studio.picking) studio.setPicking(false); else if (sceneDrawerOpen) setSceneDrawerOpen(false); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const onPick = (info: { selector: string; tag: string; id: string; classes: string[]; text: string }) => {
    studio.setLastPick(info as never);
    const existing = project.targets.find((t) => t.selector === info.selector);
    if (existing) { studio.selectTarget(existing.id); studio.setToast(`Selected “${existing.name}”`); return; }
    const name = info.id ? `#${info.id}` : info.classes[0] ? `.${info.classes[0]}` : info.text || info.tag;
    let id = '';
    studio.commit((p) => { const r = ops.addTarget(p, { name, kind: 'element', selector: info.selector, parentId: p.targets.find((t) => t.kind === 'page')?.id ?? null }); id = r.id; return r.project; });
    setTimeout(() => studio.selectTarget(id), 0);
    studio.setToast(`Added ${info.selector}`);
  };

  return (
    <div className="ams" data-testid="animation-studio">
      <Toolbar studio={studio} onExport={() => setExporting(true)} onBack={onBack} sceneOpen={sceneDrawerOpen} onToggleScene={() => setSceneDrawerOpen((open) => !open)} />
      {layout.compact && sceneDrawerOpen && <button type="button" className="ams-scene-backdrop" aria-label="Close scene layers" onClick={() => setSceneDrawerOpen(false)} />}
      <div className="ams-main">
        <ScenePanel
          studio={studio}
          className={layout.compact ? `mobile-drawer${sceneDrawerOpen ? ' open' : ' closed'}` : ''}
          onSelection={() => { if (layout.compact) setSceneDrawerOpen(false); }}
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
