import { useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { Target, TargetKind } from '../project/types';
import * as ops from '../project/ops';
import { PRESETS, blankAnimation } from '../project/presets';
import { Icon, type IconName } from './icons';
import { IconButton, Section } from './controls';
import type { Studio } from './use-studio';

const KIND_ICON: Record<TargetKind, IconName> = { page: 'page', section: 'layers', element: 'box', group: 'group', selector: 'cursor', children: 'layers', component: 'wand' };
const KIND_LABEL: Record<TargetKind, string> = { page: 'Page', section: 'Section', element: 'Element', group: 'Group', selector: 'Selector (all matches)', children: 'Children of…', component: 'Component' };

export function ScenePanel({ studio, children: panelGrip, className = '', style, onSelection }: { studio: Studio; children?: ReactNode; className?: string; style?: CSSProperties; onSelection?: () => void }) {
  const { project, commit, sel, selectTarget, selectAnimation, frame } = studio;
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string; pos: 'before' | 'inside' | 'after' } | null>(null);
  const [adding, setAdding] = useState<{ selector: string; kind: TargetKind; name: string } | null>(null);
  const [multi, setMulti] = useState<Set<string>>(new Set());
  const dragId = useState<{ current: string | null }>(() => ({ current: null }))[0];

  const children = useMemo(() => { const m = new Map<string | null, Target[]>(); project.targets.forEach((t) => { const k = project.targets.some((x) => x.id === t.parentId) ? t.parentId : null; (m.get(k) ?? m.set(k, []).get(k)!).push(t); }); return m; }, [project.targets]);
  const toggle = (id: string) => setCollapsed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const addTarget = () => {
    if (!adding || !adding.selector.trim()) return;
    const parent = sel.targetId && project.targets.find((t) => t.id === sel.targetId)?.kind !== 'group' ? sel.targetId : project.targets.find((t) => t.kind === 'page')?.id ?? null;
    let id = '';
    commit((p) => { const r = ops.addTarget(p, { name: adding.name.trim() || adding.selector.trim(), kind: adding.kind, selector: adding.selector.trim(), parentId: parent }); id = r.id; return r.project; });
    setAdding(null); setTimeout(() => selectTarget(id), 0);
  };
  const dropOn = (targetId: string, pos: 'before' | 'inside' | 'after') => {
    const id = dragId.current; dragId.current = null; setDrop(null);
    if (!id || id === targetId) return;
    commit((p) => {
      const t = p.targets.find((x) => x.id === targetId); if (!t) return p;
      if (pos === 'inside') return ops.moveTarget(p, id, targetId);
      const sibs = p.targets.filter((x) => x.parentId === t.parentId && x.id !== id), i = sibs.findIndex((x) => x.id === targetId);
      return ops.moveTarget(p, id, t.parentId, pos === 'before' ? i : i + 1);
    });
  };
  const resolveInfo = (t: Target) => frame?.targets[t.id];

  const renderTarget = (t: Target, depth: number) => {
    const kids = children.get(t.id) ?? [], anims = project.animations.filter((a) => a.targetId === t.id), open = !collapsed.has(t.id);
    const info = resolveInfo(t), isSel = sel.targetId === t.id && !sel.animationId;
    return (
      <li key={t.id} role="treeitem" aria-expanded={kids.length || anims.length ? open : undefined} aria-selected={isSel}>
        <div className={`ams-node${isSel ? ' sel' : ''}${t.hidden ? ' muted' : ''}${drop?.id === t.id ? ' drop-' + drop.pos : ''}${multi.has(t.id) ? ' multi' : ''}`} style={{ paddingLeft: 6 + depth * 14 }}
          draggable={!t.locked} onDragStart={(e) => { dragId.current = t.id; e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => setDrop(null)}
          onDragOver={(e) => { if (!dragId.current) return; e.preventDefault(); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), y = (e.clientY - r.top) / r.height; setDrop({ id: t.id, pos: y < 0.25 ? 'before' : y > 0.75 ? 'after' : 'inside' }); }}
          onDrop={(e) => { e.preventDefault(); dropOn(t.id, drop?.id === t.id ? drop.pos : 'inside'); }}
          onClick={(e) => { if (e.shiftKey || e.metaKey || e.ctrlKey) setMulti((s) => { const n = new Set(s); if (n.has(t.id)) n.delete(t.id); else n.add(t.id); return n; }); else { setMulti(new Set()); selectTarget(t.id); onSelection?.(); } }}
          onDoubleClick={() => !t.locked && setRenaming(t.id)}>
          <button type="button" className="ams-twist" aria-label={open ? 'Collapse' : 'Expand'} onClick={(e) => { e.stopPropagation(); toggle(t.id); }} style={{ visibility: kids.length || anims.length ? 'visible' : 'hidden' }}><Icon name={open ? 'chevD' : 'chevR'} size={11} /></button>
          <Icon name={KIND_ICON[t.kind]} size={13} />
          {renaming === t.id
            ? <input className="ams-rename" autoFocus defaultValue={t.name} onClick={(e) => e.stopPropagation()} onBlur={(e) => { commit((p) => ops.updateTarget(p, t.id, { name: e.target.value.trim() || t.name })); setRenaming(null); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(null); }} />
            : <span className="ams-node-name">{t.name}</span>}
          {info && info.error && <span className="ams-bad" title={info.error}><Icon name="warn" size={12} /></span>}
          {info && !info.error && info.count > 1 && <em className="ams-count" title={`${info.count} elements`}>{info.count}</em>}
          <span className="ams-node-actions" onClick={(e) => e.stopPropagation()}>
            <IconButton icon="plus" label={`Animate ${t.name}`} size={12} onClick={() => { selectTarget(t.id); studio.setAddMenuFor(t.id); }} />
            <IconButton icon={t.hidden ? 'eyeOff' : 'eye'} label={t.hidden ? 'Show in preview' : 'Hide in preview'} size={12} onClick={() => commit((p) => ops.updateTarget(p, t.id, { hidden: !t.hidden }))} />
            <IconButton icon={t.locked ? 'lock' : 'unlock'} label={t.locked ? 'Unlock' : 'Lock'} size={12} onClick={() => commit((p) => ops.updateTarget(p, t.id, { locked: !t.locked }))} />
          </span>
        </div>
        {open && (
          <ul role="group">
            {anims.map((a) => (
              <li key={a.id} role="treeitem" aria-selected={sel.animationId === a.id}>
                <div className={`ams-node anim${sel.animationId === a.id ? ' sel' : ''}${!a.enabled ? ' muted' : ''}`} style={{ paddingLeft: 24 + depth * 14 }} onClick={() => { selectAnimation(a.id); onSelection?.(); }}>
                  <Icon name={a.driver === 'scroll' ? 'scroll' : 'clock'} size={12} /><span className="ams-node-name">{a.name}</span>
                  {a.text && <Icon name="text" size={11} />}
                  <span className="ams-node-actions" onClick={(e) => e.stopPropagation()}>
                    <IconButton icon={a.enabled ? 'eye' : 'eyeOff'} label={a.enabled ? 'Disable animation' : 'Enable animation'} size={12} onClick={() => commit((p) => ops.updateAnimation(p, a.id, { enabled: !a.enabled }))} />
                    <IconButton icon="dup" label="Duplicate" size={12} onClick={() => { let id = ''; commit((p) => { const r = ops.duplicateAnimation(p, a.id); id = r.id; return r.project; }); setTimeout(() => selectAnimation(id), 0); }} />
                    <IconButton icon="trash" label="Delete animation" size={12} tone="danger" onClick={() => commit((p) => ops.removeAnimation(p, a.id))} />
                  </span>
                </div>
              </li>
            ))}
            {kids.map((k) => renderTarget(k, depth + 1))}
          </ul>
        )}
      </li>
    );
  };

  const roots = children.get(null) ?? [];
  const existing = new Set(project.targets.map((t) => t.selector));
  return (
    <aside id="ams-scene-panel" className={`ams-scene ${className}`} style={style} aria-label="Scene layers">
      <div className="ams-scene-body">
        <Section title="Scene" actions={<>
        <IconButton icon="cursor" label="Pick an element in the preview" active={studio.picking} onClick={() => studio.setPicking(!studio.picking)} />
        <IconButton icon="plus" label="Add a target by CSS selector" onClick={() => setAdding({ selector: '', kind: 'element', name: '' })} />
        <IconButton icon="group" label="Group the selected targets" disabled={multi.size < 2} onClick={() => { commit((p) => ops.groupTargets(p, [...multi], 'Group').project); setMulti(new Set()); }} />
      </>}>
        {adding && (
          <div className="ams-add">
            <input autoFocus className="ams-text mono" placeholder="CSS selector, e.g. .hero h1" value={adding.selector} onChange={(e) => setAdding({ ...adding, selector: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addTarget()} />
            <input className="ams-text" placeholder="Name (optional)" value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addTarget()} />
            <select className="ams-select" value={adding.kind} onChange={(e) => setAdding({ ...adding, kind: e.target.value as TargetKind })}>{(['element', 'section', 'selector', 'children'] as TargetKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>
            <div className="ams-add-actions"><button type="button" className="ams-btn primary" onClick={addTarget} disabled={!adding.selector.trim()}>Add target</button><button type="button" className="ams-btn" onClick={() => setAdding(null)}>Cancel</button></div>
          </div>
        )}
        {studio.picking && <div className="ams-hint pick"><Icon name="cursor" size={12} /> Click an element in the preview to add it.</div>}
        <ul role="tree" className="ams-tree">{roots.map((t) => renderTarget(t, 0))}</ul>
        {!project.targets.length && <div className="ams-empty">No targets yet. Pick an element in the preview or add a CSS selector.</div>}
        </Section>
        {studio.outline.length > 0 && (
        <Section title="Page elements" defaultOpen={false} badge={studio.outline.length}>
          <ul className="ams-outline">
            {studio.outline.map((n, i) => (
              <li key={i} style={{ paddingLeft: n.depth * 10 }}>
                <button type="button" disabled={existing.has(n.selector)} title={n.selector} onClick={() => commit((p) => ops.addTarget(p, { name: n.label, kind: 'element', selector: n.selector, parentId: p.targets.find((t) => t.kind === 'page')?.id ?? null }).project)}>
                  <span>&lt;{n.tag}&gt;</span> {n.label}{existing.has(n.selector) ? ' ✓' : ''}
                </button>
              </li>
            ))}
          </ul>
        </Section>
        )}
        {project.components.length > 0 && (
        <Section title="Components" badge={project.components.length}>
          <ul className="ams-comps">{project.components.map((c) => (
            <li key={c.id}><Icon name="wand" size={12} /><span>{c.name}</span>
              <button type="button" className="ams-btn small" disabled={!sel.targetId} onClick={() => { let id = ''; commit((p) => { const r = ops.applyComponent(p, c.id, sel.targetId!); if (!r) return p; id = r.id; return r.project; }); setTimeout(() => id && selectAnimation(id), 0); }}>Apply to selection</button>
              <IconButton icon="trash" label="Delete component" size={12} tone="danger" onClick={() => commit((p) => ops.removeComponent(p, c.id))} /></li>
          ))}</ul>
        </Section>
        )}
      </div>
      {panelGrip}
    </aside>
  );
}

/** The "add animation" menu: presets grouped by kind, plus blank animations for each driver. */
export function AddAnimationMenu({ studio, targetId, onClose }: { studio: Studio; targetId: string; onClose: () => void }) {
  const cats = ['Entrance', 'Text', 'Scroll', 'Layout', 'Loop'] as const;
  const add = (make: () => ReturnType<typeof blankAnimation>) => {
    let id = '';
    studio.commit((p) => { const r = ops.addAnimation(p, targetId, make()); id = r.id; return r.project; });
    setTimeout(() => studio.selectAnimation(id), 0); onClose();
  };
  return (
    <div className="ams-menu" role="menu">
      <div className="ams-menu-head"><strong>Add animation</strong><IconButton icon="x" label="Close" size={13} onClick={onClose} /></div>
      <div className="ams-menu-blank">
        <button type="button" className="ams-btn" onClick={() => add(() => blankAnimation('raf'))}><Icon name="clock" size={13} /> Blank, time-based</button>
        <button type="button" className="ams-btn" onClick={() => add(() => blankAnimation('scroll'))}><Icon name="scroll" size={13} /> Blank, scroll-driven</button>
      </div>
      {cats.map((c) => (
        <div key={c} className="ams-menu-cat"><h4>{c}</h4>
          {PRESETS.filter((p) => p.category === c).map((p) => (
            <button key={p.id} type="button" role="menuitem" onClick={() => add(() => p.make(targetId))}><Icon name={p.driver === 'scroll' ? 'scroll' : 'clock'} size={12} /><span><b>{p.name}</b><small>{p.description}</small></span></button>
          ))}
        </div>
      ))}
    </div>
  );
}
