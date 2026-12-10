import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { Target, TargetKind } from '../project/types';
import * as ops from '../project/ops';
import { PRESETS, blankAnimation } from '../project/presets';
import { Icon, type IconName } from './icons';
import { IconButton, Section } from './controls';
import type { Studio } from './use-studio';

const KIND_ICON: Record<TargetKind, IconName> = { page: 'page', section: 'layers', element: 'box', group: 'group', selector: 'cursor', children: 'layers', component: 'wand' };
const KIND_LABEL: Record<TargetKind, string> = { page: 'Whole page', section: 'Section', element: 'One element', group: 'Group', selector: 'Every match', children: 'Children of…', component: 'Component' };
const ADD_KINDS: TargetKind[] = ['element', 'section', 'selector', 'children'];

type Layer = { t: Target; depth: number };
type AddTab = 'pick' | 'selector' | 'page';

/** The layer list in tree order. The page itself is a layer too, but it does not indent what lives inside it. */
function flatten(targets: Target[]): Layer[] {
  const ids = new Set(targets.map((t) => t.id)), kids = new Map<string | null, Target[]>();
  targets.forEach((t) => { const k = t.parentId && ids.has(t.parentId) ? t.parentId : null; (kids.get(k) ?? kids.set(k, []).get(k)!).push(t); });
  const out: Layer[] = [], seen = new Set<string>();
  const walk = (t: Target, depth: number) => {
    if (seen.has(t.id)) return; seen.add(t.id);
    out.push({ t, depth });
    (kids.get(t.id) ?? []).forEach((c) => walk(c, t.kind === 'page' ? depth : Math.min(depth + 1, 3)));
  };
  (kids.get(null) ?? []).forEach((t) => walk(t, 0));
  return out;
}
function selectorError(selector: string): string | null {
  if (!selector.trim()) return null;
  try { document.createDocumentFragment().querySelector(selector.trim()); return null; } catch { return 'That is not a valid CSS selector'; }
}
function Chevron({ dir }: { dir: 'left' | 'right' }) {
  return <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={dir === 'left' ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'} /></svg>;
}

export type ScenePanelProps = {
  studio: Studio;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Phone layout: the panel is a left drawer. */
  compact?: boolean;
  /** Desktop layout: the panel can fold into a narrow rail. */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** Close the drawer (phone). */
  onClose?: () => void;
  /** Called when the user goes to work somewhere else (the preview, the inspector, the animation menu), so a drawer can get out of the way. */
  onLeave?: () => void;
};

/**
 * Scene layers: one flat list of everything that can be animated. Tap a layer to select it; the selected layer opens its own tools
 * (animate, rename, hide, lock, reorder, delete) and its animations right underneath it, all as big touch targets.
 */
export function ScenePanel({ studio, children: panelGrip, className = '', style, compact = false, collapsed = false, onToggleCollapsed, onClose, onLeave }: ScenePanelProps) {
  const { project, commit, sel, selectTarget, selectAnimation, frame } = studio;
  const [renaming, setRenaming] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null);              // layer waiting for a second tap to be deleted
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState<AddTab>('pick');
  const [draft, setDraft] = useState<{ selector: string; name: string; kind: TargetKind }>({ selector: '', name: '', kind: 'element' });
  const [filter, setFilter] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [replace, setReplace] = useState<string | null>(null);          // template waiting for a second tap

  const layers = useMemo(() => flatten(project.targets), [project.targets]);
  const pageId = project.targets.find((t) => t.kind === 'page')?.id ?? null;
  const realLayers = layers.filter((l) => l.t.kind !== 'page').length;
  const existing = useMemo(() => new Map(project.targets.filter((t) => t.selector).map((t) => [t.selector!, t.id])), [project.targets]);
  const draftError = selectorError(draft.selector);

  useEffect(() => { if (!armed) return; const h = setTimeout(() => setArmed(null), 3200); return () => clearTimeout(h); }, [armed]);
  useEffect(() => { setArmed(null); }, [sel.targetId]);                // a pending delete never survives a change of selection
  useEffect(() => { if (!replace) return; const h = setTimeout(() => setReplace(null), 4000); return () => clearTimeout(h); }, [replace]);
  useEffect(() => { if (!realLayers && !collapsed) setAdding(true); }, [realLayers, collapsed]);
  useEffect(() => { setChosen((c) => { const live = new Set([...c].filter((id) => project.targets.some((t) => t.id === id))); return live.size === c.size ? c : live; }); }, [project.targets]);

  const addLayer = (spec: { name: string; kind: TargetKind; selector: string }) => {
    const selector = spec.selector.trim();
    if (!selector) return;
    const have = existing.get(selector);
    if (have) { selectTarget(have); studio.setToast('That element is already a layer'); setAdding(false); return; }
    let id = '';
    commit((p) => { const r = ops.addTarget(p, { name: spec.name.trim() || selector, kind: spec.kind, selector, parentId: pageId }); id = r.id; return r.project; });
    setTimeout(() => selectTarget(id), 0);
    setAdding(false); setDraft({ selector: '', name: '', kind: 'element' }); setFilter('');
  };
  const startPick = () => { studio.setPicking(true); setAdding(false); onLeave?.(); };
  const animate = (id: string) => { selectTarget(id); studio.setAddMenuFor(id); onLeave?.(); };
  const move = (t: Target, dir: -1 | 1) => {
    const sibs = project.targets.filter((x) => x.parentId === t.parentId), i = sibs.findIndex((x) => x.id === t.id);
    if (i < 0 || i + dir < 0 || i + dir >= sibs.length) return;
    setArmed(null);
    commit((p) => ops.moveTarget(p, t.id, t.parentId, i + dir));
  };
  const remove = (t: Target) => {
    if (armed !== t.id) { setArmed(t.id); return; }
    setArmed(null); commit((p) => ops.removeTarget(p, t.id)); studio.setToast(`Deleted “${t.name}” (undo is in the toolbar)`);
  };
  const toggleChosen = (id: string) => setChosen((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const group = () => { let id = ''; commit((p) => { const r = ops.groupTargets(p, [...chosen], 'Group'); id = r.id; return r.project; }); setChosen(new Set()); setSelecting(false); setTimeout(() => selectTarget(id), 0); };
  const template = (name: string, run: () => void) => { if (replace !== name) { setReplace(name); return; } setReplace(null); run(); studio.setToast('Project replaced'); };

  /* ---------------------------------------------------------------- collapsed rail (desktop) */
  if (collapsed && !compact) {
    return (
      <aside id="ams-scene-panel" className={`ams-scene ams-sl rail ${className}`} style={style} aria-label="Scene layers (collapsed)">
        <button type="button" className="ams-sl-rail-btn" onClick={onToggleCollapsed} aria-label="Expand scene layers" title="Expand scene layers"><Chevron dir="right" /></button>
        <span className="ams-sl-rail-count" title={`${realLayers} layers`}><Icon name="layers" size={15} /><b>{realLayers}</b></span>
        <span className="ams-sl-rail-label">Layers</span>
      </aside>
    );
  }

  /* ---------------------------------------------------------------- pieces */
  const renderLayer = ({ t, depth }: Layer) => {
    const isSel = sel.targetId === t.id, info = frame?.targets[t.id], anims = project.animations.filter((a) => a.targetId === t.id);
    const isPage = t.kind === 'page', sibs = project.targets.filter((x) => x.parentId === t.parentId), idx = sibs.findIndex((x) => x.id === t.id);
    const missing = !!info?.error;
    return (
      <li key={t.id} className={`ams-sl-layer${isSel ? ' sel' : ''}${t.hidden ? ' muted' : ''}${chosen.has(t.id) ? ' chosen' : ''}`} style={{ '--depth': depth } as CSSProperties}>
        <div className="ams-sl-row">
          {selecting && !isPage && <input type="checkbox" className="ams-sl-check" aria-label={`Choose ${t.name}`} checked={chosen.has(t.id)} onChange={() => toggleChosen(t.id)} />}
          {renaming === t.id ? (
            <input className="ams-sl-rename" autoFocus defaultValue={t.name} aria-label="Layer name"
              onBlur={(e) => { commit((p) => ops.updateTarget(p, t.id, { name: e.target.value.trim() || t.name })); setRenaming(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(null); }} />
          ) : (
            <button type="button" className="ams-sl-main" aria-pressed={isSel} onClick={() => (selecting && !isPage ? toggleChosen(t.id) : selectTarget(t.id))}>
              <span className="ams-sl-ico"><Icon name={KIND_ICON[t.kind]} size={16} /></span>
              <span className="ams-sl-text">
                <b>{isPage ? 'Whole page' : t.name}</b>
                <small className={missing ? 'bad' : ''}>{missing ? info!.error : isPage ? 'Scroll and page-wide animation' : t.kind === 'group' ? `${t.members?.length ?? 0} layers` : t.selector}</small>
              </span>
              {!missing && info && info.count > 1 && <em className="ams-sl-chip" title={`${info.count} elements match`}>×{info.count}</em>}
              {anims.length > 0 && <em className="ams-sl-chip anim" title={`${anims.length} animation${anims.length > 1 ? 's' : ''}`}><Icon name="diamond" size={9} />{anims.length}</em>}
              {t.locked && <span className="ams-sl-state"><Icon name="lock" size={12} /></span>}
              {missing && <span className="ams-sl-state bad"><Icon name="warn" size={13} /></span>}
            </button>
          )}
          {!isPage && !selecting && <button type="button" className="ams-sl-eye" aria-label={t.hidden ? `Show ${t.name} in the preview` : `Hide ${t.name} in the preview`} aria-pressed={!!t.hidden} onClick={() => { setArmed(null); commit((p) => ops.updateTarget(p, t.id, { hidden: !t.hidden })); }}><Icon name={t.hidden ? 'eyeOff' : 'eye'} size={16} /></button>}
        </div>

        {isSel && !selecting && (
          <div className="ams-sl-open">
            <div className={`ams-sl-primary${compact ? '' : ' solo'}`}>
              <button type="button" className="ams-btn primary" onClick={() => animate(t.id)}><Icon name="plus" size={14} /> Animate</button>
              {compact && <button type="button" className="ams-btn" onClick={() => onLeave?.()} title="Close the layers and edit this layer"><Icon name="chevR" size={14} /> Edit</button>}
            </div>
            {!isPage && (
              <div className="ams-sl-tools" role="toolbar" aria-label={`Tools for ${t.name}`}>
                <IconButton icon="text" label="Rename" size={15} disabled={t.locked} onClick={() => setRenaming(t.id)} />
                <IconButton icon={t.locked ? 'lock' : 'unlock'} label={t.locked ? 'Unlock' : 'Lock'} size={15} active={!!t.locked} onClick={() => { setArmed(null); commit((p) => ops.updateTarget(p, t.id, { locked: !t.locked })); }} />
                <IconButton icon="up" label="Move up" size={15} disabled={t.locked || idx <= 0} onClick={() => move(t, -1)} />
                <IconButton icon="down" label="Move down" size={15} disabled={t.locked || idx < 0 || idx >= sibs.length - 1} onClick={() => move(t, 1)} />
                <button type="button" className={`ams-sl-del${armed === t.id ? ' armed' : ''}`} disabled={t.locked} onClick={() => remove(t)} aria-label={armed === t.id ? `Tap again to delete ${t.name}` : `Delete ${t.name}`}><Icon name="trash" size={15} />{armed === t.id ? 'Tap again to delete' : ''}</button>
              </div>
            )}
            <ul className="ams-sl-anims" aria-label={`Animations on ${isPage ? 'the page' : t.name}`}>
              {anims.map((a) => (
                <li key={a.id} className={`${sel.animationId === a.id ? 'sel' : ''}${!a.enabled ? ' muted' : ''}`}>
                  <button type="button" className="ams-sl-anim" aria-pressed={sel.animationId === a.id} onClick={() => { selectAnimation(a.id); onLeave?.(); }}>
                    <Icon name={a.driver === 'scroll' ? 'scroll' : 'clock'} size={14} /><span>{a.name}</span>
                  </button>
                  <IconButton icon={a.enabled ? 'eye' : 'eyeOff'} label={a.enabled ? 'Turn this animation off' : 'Turn this animation on'} size={14} onClick={() => commit((p) => ops.updateAnimation(p, a.id, { enabled: !a.enabled }))} />
                  <IconButton icon="dup" label="Duplicate animation" size={14} onClick={() => { let id = ''; commit((p) => { const r = ops.duplicateAnimation(p, a.id); id = r.id; return r.project; }); setTimeout(() => selectAnimation(id), 0); }} />
                  <IconButton icon="trash" label="Delete animation" size={14} tone="danger" onClick={() => commit((p) => ops.removeAnimation(p, a.id))} />
                </li>
              ))}
              {!anims.length && <li className="ams-sl-none">Nothing animates this yet. Tap <b>Animate</b>.</li>}
            </ul>
          </div>
        )}
      </li>
    );
  };

  const addSheet = (
    <div className="ams-sl-add">
      <div className="ams-sl-tabs" role="tablist" aria-label="How to add a layer">
        {([['pick', 'Pick'], ['selector', 'Selector'], ['page', 'Page']] as [AddTab, string][]).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === 'pick' && (
        <div className="ams-sl-pane">
          <p>Tap anything in the preview and it becomes a layer.</p>
          <button type="button" className="ams-btn primary big" onClick={startPick}><Icon name="cursor" size={15} /> Pick on the preview</button>
        </div>
      )}
      {tab === 'selector' && (
        <div className="ams-sl-pane">
          <input className="ams-text mono" autoFocus={!compact} placeholder="CSS selector, e.g. .hero h1" value={draft.selector} aria-invalid={!!draftError}
            onChange={(e) => setDraft({ ...draft, selector: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && !draftError && addLayer(draft)} />
          {draftError && <small className="ams-sl-err">{draftError}</small>}
          <input className="ams-text" placeholder="Name (optional)" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && !draftError && addLayer(draft)} />
          <select className="ams-select" aria-label="What the selector means" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as TargetKind })}>{ADD_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>
          <button type="button" className="ams-btn primary big" disabled={!draft.selector.trim() || !!draftError} onClick={() => addLayer(draft)}><Icon name="plus" size={15} /> Add layer</button>
        </div>
      )}
      {tab === 'page' && (
        <div className="ams-sl-pane">
          <input className="ams-text" placeholder="Search the page…" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <ul className="ams-sl-outline">
            {studio.outline.filter((n) => !filter.trim() || `${n.tag} ${n.label} ${n.selector}`.toLowerCase().includes(filter.trim().toLowerCase())).slice(0, 80).map((n, i) => (
              <li key={i} style={{ paddingLeft: Math.min(n.depth, 4) * 8 }}>
                <button type="button" title={n.selector} onClick={() => addLayer({ name: n.label, kind: 'element', selector: n.selector })}>
                  <code>&lt;{n.tag}&gt;</code><span>{n.label}</span>{existing.has(n.selector) && <Icon name="check" size={13} />}
                </button>
              </li>
            ))}
            {!studio.outline.length && <li className="ams-sl-none">The page is still loading.</li>}
          </ul>
        </div>
      )}
      {realLayers > 0 && <button type="button" className="ams-btn small ams-sl-cancel" onClick={() => setAdding(false)}>Close</button>}
    </div>
  );

  return (
    <aside id="ams-scene-panel" className={`ams-scene ams-sl ${className}`} style={style} aria-label="Scene layers">
      <header className="ams-sl-head">
        <Icon name="layers" size={16} /><h2>Layers</h2><em>{realLayers}</em>
        <span className="grow" />
        {realLayers > 1 && <IconButton icon="group" label={selecting ? 'Done choosing' : 'Choose several layers to group'} size={15} active={selecting} onClick={() => { setSelecting(!selecting); setChosen(new Set()); }} />}
        <button type="button" className={`ams-btn small${adding ? ' on' : ''}`} aria-expanded={adding} onClick={() => setAdding(!adding)}><Icon name="plus" size={14} /> Add</button>
        {compact
          ? <IconButton icon="x" label="Close layers" size={16} onClick={onClose} />
          : <button type="button" className="ams-ib" onClick={onToggleCollapsed} aria-label="Collapse scene layers" title="Collapse scene layers"><Chevron dir="left" /></button>}
      </header>

      <div className="ams-sl-body">
        {studio.picking && <div className="ams-hint pick"><Icon name="cursor" size={13} /> Tap an element in the preview to add it.</div>}
        {adding && addSheet}
        {selecting && (
          <div className="ams-sl-groupbar"><span>{chosen.size ? `${chosen.size} chosen` : 'Tap layers to choose them'}</span><button type="button" className="ams-btn primary small" disabled={chosen.size < 2} onClick={group}><Icon name="group" size={13} /> Group</button></div>
        )}
        <ul className="ams-sl-list" aria-label="Layers">{layers.map(renderLayer)}</ul>
        {!realLayers && !adding && <div className="ams-empty">No layers yet. Tap <b>Add</b>.</div>}

        {project.components.length > 0 && (
          <Section title="Saved animations" defaultOpen={false} badge={project.components.length}>
            <ul className="ams-comps">{project.components.map((c) => (
              <li key={c.id}><Icon name="wand" size={12} /><span>{c.name}</span>
                <button type="button" className="ams-btn small" disabled={!sel.targetId} onClick={() => { let id = ''; commit((p) => { const r = ops.applyComponent(p, c.id, sel.targetId!); if (!r) return p; id = r.id; return r.project; }); setTimeout(() => id && selectAnimation(id), 0); }}>Use on selection</button>
                <IconButton icon="trash" label="Delete saved animation" size={12} tone="danger" onClick={() => commit((p) => ops.removeComponent(p, c.id))} /></li>
            ))}</ul>
          </Section>
        )}
        <Section title="Start from a template" defaultOpen={false}>
          <div className="ams-sl-templates">
            {([['Atlas Coffee demo', 'A full demo page with one of every kind of animation', studio.loadSample], ['Image moves between sections', 'One image travelling from section 1 into section 2', studio.loadStarter], ['Blank page', 'An empty page to build on', studio.newBlank]] as [string, string, () => void][]).map(([name, hint, run]) => (
              <button key={name} type="button" className={replace === name ? 'armed' : ''} onClick={() => template(name, run)}>
                <b>{replace === name ? 'Tap again to replace this project' : name}</b><small>{hint}</small>
              </button>
            ))}
          </div>
        </Section>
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
