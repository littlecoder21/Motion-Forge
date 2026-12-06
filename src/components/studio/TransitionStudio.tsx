import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronRight, ChevronUp, Copy, Download, Eye, EyeOff, FolderPlus, Lock, Plus, Redo2, Save, Shuffle, Trash2, Undo2, Unlock, Upload, X } from 'lucide-react';
import { CATEGORIES, MODULES, PRESETS, normalizeTx, presetConfig, txKit, type TxConfig, type TxParamValue } from '@/lib/transitions';
import * as D from '@/lib/studio/doc';
import { estimateCost } from '@/lib/studio/cost-api';
import { insertComposition, loadCompositions, saveCompositions, type Composition } from '@/lib/studio/compose-api';
import { QUALITY_NAMES, addSample, budgetNote, fitCost, predictMs, type QualityName, type Sample } from '@/lib/studio/calibrate';
import { createHistory } from '@/lib/studio/history';
import { loadLibrary, parseFile, saveLibrary, toFile, type LibraryItem } from '@/lib/studio/library';
import type { EditorApi } from '../editor-types';
import { StudioEffectPicker } from './StudioEffectPicker';
import { StudioGraph } from './StudioGraph';
import { StudioGroupPanel } from './StudioGroupPanel';
import { StudioInspector } from './StudioInspector';
import { StudioMarkers } from './StudioMarkers';
import { StudioMasks } from './StudioMasks';
import { StudioQuick } from './StudioQuick';
import { StudioStage } from './StudioStage';
import { StudioTimeline, type KeySel } from './StudioTimeline';
import './studio.css';
import './studio-next.css';

const KIND: Record<string, string> = { reveal: 'Mask', distort: 'Warp', chroma: 'Colour split', chan: 'Colour split', blur: 'Blur', color: 'Colour' };
const MODES = [['timeline', 'Timeline'], ['quick', 'Quick'], ['masks', 'Masks'], ['graph', 'Graph']] as const;
type Mode = (typeof MODES)[number][0];
// v2: the cost estimate now counts noise octaves and texture reads per effect, so frames measured with the old scale must not be mixed in
const SAMPLE_KEY = 'mf.studio.gpu.v2';
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'transition';
const loadSamples = (): Sample[] => { try { const v = JSON.parse(window.localStorage.getItem(SAMPLE_KEY) || '[]'); return (Array.isArray(v) ? v : []).reduce<Sample[]>((l, s) => addSample(l, s as Sample), []); } catch { return []; } };
const media = (q: string) => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(q).matches : false);

/**
 * Transition Studio: a full-screen editor for the project's GPU transition. It edits the same configuration the Transitions panel and the
 * carousel runtime read (layers over the shared effect registry), adds keyframes on every value, and renders with the carousel's own renderer.
 * Four modes look at that one configuration: Timeline (keyframes and markers), Quick (a preset's own controls), Masks (the mask stack) and
 * Graph (the pipeline as nodes); switching between them never changes it. Nothing reaches the project until Apply.
 */
export default function TransitionStudio({ api, onClose }: { api: Pick<EditorApi, 'project' | 'apply' | 'notify'>; onClose: () => void }) {
  const start = useMemo<TxConfig>(() => normalizeTx(api.project.tx) ?? (PRESETS[0] ? presetConfig(PRESETS[0]) : (txKit.normalize({ on: true, layers: [] }) as TxConfig)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const hist = useRef(createHistory<TxConfig>(start)).current;
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const cfg = hist.value, cfgRef = useRef(cfg); cfgRef.current = cfg;
  const applied = useRef<TxConfig>(start);
  const commit = useCallback((next: TxConfig, key?: string, label?: string) => { hist.push(next, key, label); rerender(); }, [hist]);
  const getCfg = useCallback(() => hist.value, [hist]);

  const reduce = useMemo(() => media('(prefers-reduced-motion: reduce)'), []), mobile = useMemo(() => media('(max-width: 860px), (pointer: coarse)'), []);
  const [selId, setSelId] = useState(start.layers[0]?.id ?? '');
  const layer = cfg.layers.find((l) => l.id === selId) ?? cfg.layers[0];
  const [keySel, setKeySel] = useState<KeySel>(null);
  const [p, setP] = useState(0.5), [dir, setDir] = useState<1 | -1>(1), [playing, setPlaying] = useState(false), [loop, setLoop] = useState(!reduce), [fps, setFps] = useState(0);
  const [speed, setSpeed] = useState(1), speedRef = useRef(1); speedRef.current = speed;
  const [solo, setSolo] = useState<string | null>(null), [soloGroup, setSoloGroup] = useState<string | null>(null), [groupSel, setGroupSel] = useState('');
  const [tab, setTab] = useState<'layers' | 'edit' | 'time'>('layers'), [mode, setMode] = useState<Mode>('timeline'), [maskView, setMaskView] = useState(false);
  const [adding, setAdding] = useState(false), [lib, setLib] = useState<LibraryItem[]>(() => loadLibrary()), [fileOpen, setFileOpen] = useState(false);
  const [comps, setComps] = useState<Composition[]>(() => loadCompositions());
  const [quality, setQuality] = useState<QualityName>(() => { const q = txKit.autoQuality(typeof window !== 'undefined' ? window : undefined); return (QUALITY_NAMES as readonly string[]).includes(q) ? (q as QualityName) : 'balanced'; });
  const [autoRes, setAutoRes] = useState(true), [gpuMs, setGpuMs] = useState(0), [samples, setSamples] = useState<Sample[]>(loadSamples);
  const varSeed = useRef(1), tRef = useRef(0.5), root = useRef<HTMLDivElement>(null), fileIn = useRef<HTMLInputElement>(null);

  // Preview configuration: normalised from the document, with keyframes and group timing compiled against it and solo (a layer, else a group) applied.
  const { live, list } = useMemo(() => {
    const l = txKit.normalize(cfg) as TxConfig; l.on = true;
    const tracks = txKit.anim.compile(txKit.anim.clean(cfg.studio?.tracks, l), l, cfg.studio);
    if (solo) l.layers.forEach((x) => { if (x.id !== solo) x.on = false; });
    else if (soloGroup) l.layers.forEach((x) => { if (D.groupOf(cfg, x.id) !== soloGroup) x.on = false; });
    return { live: l, list: tracks };
  }, [cfg, solo, soloGroup]);
  const cost = useMemo(() => estimateCost(cfg, quality), [cfg, quality]);
  const fit = useMemo(() => fitCost(samples), [samples]), predicted = predictMs(cost.score, fit);
  const perfNote = budgetNote({ level: cost.level, mobile, ms: gpuMs || predicted });
  const issues = useMemo(() => D.checkConfig(cfg), [cfg]);
  const dirty = cfg !== applied.current;
  const gpuRef = useRef({ at: 0, samples, score: cost.score, skip: false }); gpuRef.current.score = cost.score; gpuRef.current.skip = !!solo || !!soloGroup; gpuRef.current.samples = samples;
  const onGpuMs = useCallback((ms: number) => {
    const g = gpuRef.current; if (g.skip) return;
    setGpuMs((v) => (v ? v * 0.8 + ms * 0.2 : ms));
    const now = performance.now(); if (now - g.at < 400) return; g.at = now;
    const next = addSample(g.samples, { score: g.score, ms }); if (next === g.samples) return;
    g.samples = next; setSamples(next); try { window.localStorage.setItem(SAMPLE_KEY, JSON.stringify(next)); } catch { /* storage may be unavailable */ }
  }, []);

  // playback
  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = 0, acc = 0, n = 0, holdUntil = 0, wrap = false;
    const tick = (now: number) => {
      if (now < holdUntil) { raf = requestAnimationFrame(tick); return; }
      if (wrap) { wrap = false; tRef.current = 0; }
      if (last) { acc += now - last; n++; if (n === 20) { setFps(Math.round(1000 / (acc / n))); acc = 0; n = 0; } }
      const dt = last ? Math.min(now - last, 64) : 16; last = now;
      tRef.current = Math.min(1, tRef.current + (dt * speedRef.current) / cfgRef.current.duration);
      setP(txKit.makeCurve(cfgRef.current.ease)(tRef.current));
      if (tRef.current >= 1) { if (!loop) { setPlaying(false); return; } holdUntil = now + 450; wrap = true; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, loop]);
  const scrub = (v: number) => { setPlaying(false); setFps(0); tRef.current = v; setP(v); };
  const step = (d: 1 | -1) => scrub(Math.min(1, Math.max(0, Math.round((p + (d * 1000) / 60 / cfg.duration) * 10000) / 10000)));
  const play = (d: 1 | -1) => { setDir(d); tRef.current = 0; setP(0); setPlaying(true); };
  const toggle = () => { if (playing) { setPlaying(false); setFps(0); } else if (p >= 0.999) play(dir); else { tRef.current = p; setPlaying(true); } };

  // dialog behaviour: focus, focus trap, scroll lock, shortcuts
  const requestClose = useCallback(() => { if (!dirty || window.confirm('Close the Studio? Changes that were not applied will be lost.')) onClose(); }, [dirty, onClose]);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; root.current?.focus();
    return () => { document.body.style.overflow = overflow; prev?.focus?.(); };
  }, []);
  const undo = () => { hist.undo(); rerender(); }, redo = () => { hist.redo(); rerender(); };
  const trapTab = (e: ReactKeyboardEvent) => {
    const nodes = [...(root.current?.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? [])].filter((n) => !n.hasAttribute('disabled') && n.offsetParent !== null);
    if (!nodes.length) return; const first = nodes[0], last = nodes[nodes.length - 1], active = document.activeElement;
    if (e.shiftKey && (active === first || active === root.current)) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
  };
  const onKey = (e: ReactKeyboardEvent) => {
    const t = e.target as HTMLElement, type = (t as HTMLInputElement).type, typing = t.tagName === 'INPUT' && type !== 'range' && type !== 'checkbox' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA';
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if (e.key === 'Escape') { e.preventDefault(); requestClose(); }
    else if (e.key === 'Tab') trapTab(e);
    else if (e.key === ' ' && !typing && t.tagName !== 'BUTTON') { e.preventDefault(); toggle(); }
    else if (e.key.toLowerCase() === 'k' && !e.metaKey && !e.ctrlKey && !e.altKey && t.tagName === 'INPUT' && (type === 'range' || type === 'checkbox' || type === 'color')) {
      // K keys the focused value (the same as its ◇ button)
      const btn = t.closest('.st-row')?.querySelector<HTMLButtonElement>('.st-diamond'); if (btn && !btn.disabled) { e.preventDefault(); btn.click(); }
    }
  };

  // actions
  const apply = () => { api.apply((pr) => ({ ...pr, tx: { ...cfg, on: true } })); applied.current = cfg; rerender(); api.notify('Transition applied to the carousel'); };
  const setName = (name: string) => commit(D.patchConfig(cfg, { name }), 'name', 'Rename transition');
  const chosePreset = (id: string) => {
    const pr = PRESETS.find((x) => x.id === id); if (!pr) return;
    commit({ ...(normalizeTx(presetConfig(pr)) as TxConfig), on: true }, undefined, `Preset: ${pr.name}`); setSelId(''); setKeySel(null); setSolo(null); setSoloGroup(null); setGroupSel('');
    if (pr.ctl.length) { setMode('quick'); setTab('time'); }
  };
  const download = () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(toFile(cfg.name, cfg), null, 2)], { type: 'application/json' }));
    a.download = `${slug(cfg.name)}.mftx.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); setFileOpen(false);
  };
  const importFile = async (f: File | undefined) => {
    if (!f) return; const r = parseFile(await f.text());
    if (!r) { api.notify('That file is not a transition MotionForge can read.'); return; }
    commit({ ...r.cfg, on: true }, undefined, 'Import transition'); setSelId(r.cfg.layers[0]?.id ?? ''); setKeySel(null); setFileOpen(false);
  };
  const saveToLibrary = () => { const next = [{ id: Date.now().toString(36), name: cfg.name, cfg, at: Date.now() }, ...lib]; setLib(next); if (!saveLibrary(next)) api.notify('Could not save to this browser\'s storage.'); };
  const dropFromLibrary = (id: string) => { const next = lib.filter((x) => x.id !== id); setLib(next); saveLibrary(next); };

  const addModule = (id: string) => { const next = D.addLayer(cfg, id); if (next !== cfg) { commit(next, undefined, 'Layer: add'); setSelId(next.layers.find((l) => !cfg.layers.some((o) => o.id === l.id))?.id ?? selId); setAdding(false); setTab('edit'); } else api.notify(`A transition can have up to ${txKit.MAXL} layers.`); };
  const locked = layer ? D.isLocked(cfg, layer.id) : false;
  const animatedCount = (id: string) => D.tracksOf(cfg, id).length;

  // compositions: groups saved with their layers and keyframes, insertable into any transition
  const saveComp = (c: Composition) => { const next = [c, ...comps].slice(0, 40); setComps(next); if (!saveCompositions(next)) api.notify('Could not save to this browser\'s storage.'); };
  const dropComp = (id: string) => { const next = comps.filter((c) => c.id !== id); setComps(next); saveCompositions(next); };
  const insertComp = (c: Composition) => {
    const r = insertComposition(cfg, c); if (!r.id) { api.notify(`There is no room for “${c.name}”: a transition can have up to ${txKit.MAXL} layers and 12 groups.`); return; }
    commit(r.cfg, undefined, 'Composition: insert'); setGroupSel(r.id); setAdding(false); setTab('layers');
  };

  // on-canvas handles edit through the same path as the Inspector's sliders, so keyframes and undo behave the same
  const editField = (key: string, v: number | [number, number]) => {
    if (!layer || locked) return;
    const tracked = !!D.trackOf(cfg, layer.id, key);
    commit(tracked ? D.setKey(cfg, layer.id, key, p, v as TxParamValue).cfg : D.setValue(cfg, layer.id, key, v as TxParamValue), `v-${layer.id}-${key}`);
  };
  const addField = (x: number, y: number) => {
    const next = D.addLayer(cfg, 'd_mfield'); if (next === cfg) { api.notify(`A transition can have up to ${txKit.MAXL} layers.`); return; }
    const id = next.layers.find((l) => !cfg.layers.some((o) => o.id === l.id))?.id; if (!id) return;
    commit(D.setValue(next, id, 'c', [Math.round(x * 100) / 100, Math.round(y * 100) / 100]), undefined, 'Layer: add field'); setSelId(id);
  };
  const field = {
    cfg, layer, locked, valueOf: (k: string) => (layer ? (D.currentValue(cfg, layer.id, k, p) as number | [number, number] | string | undefined) : undefined),
    onEdit: editField, onSelect: (id: string) => { setSelId(id); setTab('edit'); }, onAddField: addField,
  };

  // groups and colour tags
  const groups = cfg.studio?.groups ?? [], activeGroup = groups.find((g) => g.id === groupSel);
  const groupName = (id: string) => groups.find((g) => g.id === id)?.name ?? '';
  const folded = (id: string) => { const g = D.groupOf(cfg, id); return !!g && !!groups.find((x) => x.id === g)?.fold && id !== layer?.id; };
  const newGroup = (ids: string[]) => { const r = D.addGroup(cfg, `Group ${groups.length + 1}`, ids); if (!r.id) { api.notify('A transition can have up to 12 groups.'); return; } commit(r.cfg, undefined, 'Group: create'); setGroupSel(r.id); };
  const moveToGroup = (v: string) => {
    if (!layer) return; if (v === '__new') { newGroup([layer.id]); return; }
    commit(D.setLayerGroup(cfg, layer.id, v || undefined), undefined, v ? 'Group: move layer in' : 'Group: move layer out');
  };
  const hue = layer ? cfg.studio?.meta[layer.id]?.hue : undefined;
  const members = activeGroup ? D.groupMembers(cfg, activeGroup.id) : [], allOn = members.length > 0 && members.every((id) => cfg.layers.find((l) => l.id === id)?.on);

  return createPortal(<div className="st-root" ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Transition Studio" data-tab={tab} onKeyDown={onKey}>
    <header className="st-top">
      <input className="st-name" value={cfg.name} aria-label="Transition name" maxLength={60} onChange={(e) => setName(e.target.value)} />
      <select aria-label="Start from a preset" value="" onChange={(e) => chosePreset(e.target.value)}>
        <option value="">Start from…</option>
        {CATEGORIES.map((c) => { const items = PRESETS.filter((x) => x.cat === c.id); return items.length ? <optgroup key={c.id} label={c.label}>{items.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup> : null; })}
      </select>
      <label className="st-num">Duration<input type="number" min={200} max={4000} step={50} value={cfg.duration} onChange={(e) => commit(D.patchConfig(cfg, { duration: parseFloat(e.target.value) || 800 }), 'dur', 'Duration')} /><span>ms</span></label>
      <label className="st-num">Curve<select value={cfg.ease.t} onChange={(e) => commit(D.patchConfig(cfg, { ease: txKit.normEase({ ...cfg.ease, t: e.target.value }, true, 'cubicInOut') }), undefined, 'Curve')}>{txKit.CURVE_IDS.filter((c) => txKit.MONO.has(c)).map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
      <button type="button" className="st-btn" onClick={() => commit(D.mutate(cfg, varSeed.current++, 0.25), undefined, 'Vary')} title="A related variation of this transition" aria-label="Vary: a related variation of this transition"><Shuffle size={15} /><span>Vary</span></button>
      <span className="st-sp" />
      <button type="button" className="st-icon" onClick={undo} disabled={!hist.canUndo} aria-label={hist.undoLabel ? `Undo ${hist.undoLabel}` : 'Undo'} title={hist.undoLabel ? `Undo: ${hist.undoLabel}` : 'Undo'}><Undo2 size={16} /></button>
      <button type="button" className="st-icon" onClick={redo} disabled={!hist.canRedo} aria-label={hist.redoLabel ? `Redo ${hist.redoLabel}` : 'Redo'} title={hist.redoLabel ? `Redo: ${hist.redoLabel}` : 'Redo'}><Redo2 size={16} /></button>
      <div className="st-file">
        <button type="button" className="st-btn" aria-expanded={fileOpen} onClick={() => setFileOpen((v) => !v)} aria-label="Library"><Save size={15} /><span>Library</span></button>
        {fileOpen && <div className="st-pop" role="menu">
          <button type="button" onClick={saveToLibrary}><Save size={14} />Save to library</button>
          <button type="button" onClick={download}><Download size={14} />Export file</button>
          <button type="button" onClick={() => fileIn.current?.click()}><Upload size={14} />Import file</button>
          {lib.length > 0 && <ul>{lib.map((it) => <li key={it.id}><button type="button" onClick={() => { commit({ ...it.cfg, on: true }, undefined, 'Load from library'); setSelId(it.cfg.layers[0]?.id ?? ''); setKeySel(null); setFileOpen(false); }}>{it.name}</button><button type="button" aria-label={`Delete ${it.name}`} onClick={() => dropFromLibrary(it.id)}><X size={13} /></button></li>)}</ul>}
        </div>}
        <input ref={fileIn} type="file" accept=".json,application/json" hidden onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <button type="button" className="st-btn primary" onClick={apply}>Apply</button>
      <button type="button" className="st-icon" onClick={requestClose} aria-label="Close the Studio"><X size={17} /></button>
    </header>

    <div className="st-body">
      <aside className="st-layers" aria-label="Layers">
        <div className="st-sec-head"><b>Layers</b><small title={`${cost.notes.join(' ')} ${fit ? `Calibrated from ${fit.n} frames measured on this device.` : 'A rough estimate: play the preview to calibrate it on this device.'}`}>{cost.level} · cost {cost.score}{gpuMs ? ` · ${gpuMs.toFixed(1)} ms` : predicted ? ` · ~${predicted} ms` : ''}</small>
          <button type="button" className="st-btn" onClick={() => setAdding((v) => !v)} aria-expanded={adding} aria-label="Add a layer"><Plus size={14} /><span>Add</span></button></div>
        {perfNote && <p className="st-note" role="note">{perfNote}</p>}
        {cost.notes.length > 0 && !perfNote && cost.level !== 'light' && <p className="st-note" role="note">{cost.notes[0]}</p>}
        {adding && <StudioEffectPicker stackIds={cfg.layers.map((l) => l.m)} selectedModule={layer?.m} compositions={comps} onAdd={addModule} onInsert={insertComp} onDeleteComposition={dropComp} />}
        <div className="st-groups" role="group" aria-label="Groups">
          {groups.map((g) => <span className="st-gchip" key={g.id} data-on={groupSel === g.id}>
            <button type="button" aria-expanded={!g.fold} aria-label={`${g.fold ? 'Unfold' : 'Fold'} group ${g.name}`} onClick={() => commit(D.toggleGroupFold(cfg, g.id), undefined, `Group: ${g.fold ? 'unfold' : 'fold'}`)}>{g.fold ? <ChevronRight size={13} /> : <ChevronDown size={13} />}</button>
            <button type="button" aria-pressed={groupSel === g.id} onClick={() => setGroupSel(groupSel === g.id ? '' : g.id)}>{g.name}<small>{D.groupMembers(cfg, g.id).length}</small></button>
          </span>)}
          <button type="button" className="st-small" onClick={() => newGroup(layer ? [layer.id] : [])} aria-label="New group from the selected layer"><FolderPlus size={13} aria-hidden /><span>Group</span></button>
        </div>
        {activeGroup && <div className="st-group-edit">
          <input type="text" key={activeGroup.id + activeGroup.name} defaultValue={activeGroup.name} maxLength={40} aria-label="Group name"
            onBlur={(e) => { if (e.target.value.trim() && e.target.value !== activeGroup.name) commit(D.renameGroup(cfg, activeGroup.id, e.target.value), undefined, 'Group: rename'); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
          <button type="button" className="st-icon sm" disabled={!members.length} onClick={() => commit(D.setGroupVisible(cfg, activeGroup.id, !allOn), undefined, `Group: ${allOn ? 'hide' : 'show'}`)} aria-label={allOn ? `Hide all of ${activeGroup.name}` : `Show all of ${activeGroup.name}`}>{allOn ? <Eye size={14} /> : <EyeOff size={14} />}</button>
          <button type="button" className={`st-icon sm ${soloGroup === activeGroup.id ? 'on' : ''}`} aria-pressed={soloGroup === activeGroup.id} aria-label={`Solo group ${activeGroup.name}`} title="Preview only this group" onClick={() => { setSolo(null); setSoloGroup(soloGroup === activeGroup.id ? null : activeGroup.id); }}>S</button>
          <button type="button" className="st-small danger" onClick={() => { commit(D.removeGroup(cfg, activeGroup.id), undefined, 'Group: ungroup'); setGroupSel(''); if (soloGroup === activeGroup.id) setSoloGroup(null); }}>Ungroup</button>
        </div>}
        <ol className="st-list">
          {cfg.layers.map((l, i) => { if (folded(l.id)) return null; const h = cfg.studio?.meta[l.id]?.hue, g = D.groupOf(cfg, l.id);
            return <li key={l.id} className={`${l.id === layer?.id ? 'on' : ''} ${l.on ? '' : 'off'}`} data-hue={h} style={h !== undefined ? ({ '--st-hue': `hsl(${h} 70% 58%)` } as CSSProperties) : undefined}>
              <button type="button" className="st-lname" onClick={() => { setSelId(l.id); setTab('edit'); }} aria-current={l.id === layer?.id}><b>{l.name}</b><small>{KIND[MODULES[l.m]?.kind] ?? ''}{g ? ` · ${groupName(g)}` : ''}{animatedCount(l.id) ? ` · ${animatedCount(l.id)} animated` : ''}{D.isLocked(cfg, l.id) ? ' · locked' : ''}</small></button>
              <button type="button" className="st-icon sm" onClick={() => commit(D.patchLayer(cfg, l.id, { on: !l.on }), undefined, `Layer: ${l.on ? 'hide' : 'show'}`)} aria-label={l.on ? `Hide ${l.name}` : `Show ${l.name}`}>{l.on ? <Eye size={14} /> : <EyeOff size={14} />}</button>
              <button type="button" className={`st-icon sm ${solo === l.id ? 'on' : ''}`} onClick={() => { setSoloGroup(null); setSolo(solo === l.id ? null : l.id); }} aria-pressed={solo === l.id} aria-label={`Solo ${l.name}`} title="Preview only this layer">S</button>
              <button type="button" className="st-icon sm" disabled={i === 0} onClick={() => commit(D.moveLayer(cfg, l.id, i - 1), undefined, 'Layer: move up')} aria-label={`Move ${l.name} up`}><ChevronUp size={14} /></button>
              <button type="button" className="st-icon sm" disabled={i === cfg.layers.length - 1} onClick={() => commit(D.moveLayer(cfg, l.id, i + 1), undefined, 'Layer: move down')} aria-label={`Move ${l.name} down`}><ChevronDown size={14} /></button>
            </li>; })}
        </ol>
        {activeGroup && <StudioGroupPanel cfg={cfg} group={activeGroup} members={members.length} commit={commit} onSave={saveComp} onNew={setGroupSel} notify={api.notify} />}
        {!cfg.layers.length && <p className="st-empty">No layers. Add a mask to decide when the next picture appears, then warps and colour on top.</p>}
        {layer && <div className="st-layer-actions">
          <button type="button" className="st-btn" onClick={() => { const n = D.duplicateLayer(cfg, layer.id); commit(n, undefined, 'Layer: duplicate'); setSelId(n.layers[n.layers.findIndex((x) => x.id === layer.id) + 1]?.id ?? selId); }} aria-label="Duplicate layer"><Copy size={14} /><span>Duplicate</span></button>
          <button type="button" className="st-btn" onClick={() => commit(D.setMeta(cfg, layer.id, { lock: locked ? undefined : 1 }), undefined, locked ? 'Layer: unlock' : 'Layer: lock')} aria-pressed={locked} aria-label={locked ? 'Unlock layer' : 'Lock layer'}>{locked ? <Unlock size={14} /> : <Lock size={14} />}<span>{locked ? 'Unlock' : 'Lock'}</span></button>
          <button type="button" className="st-btn danger" disabled={locked} onClick={() => { commit(D.removeLayer(cfg, layer.id), undefined, 'Layer: delete'); setKeySel(null); }} aria-label="Delete layer"><Trash2 size={14} /><span>Delete</span></button>
        </div>}
        {layer && <div className="st-layer-meta">
          <label>Group<select value={D.groupOf(cfg, layer.id) ?? ''} onChange={(e) => moveToGroup(e.target.value)}><option value="">None</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}<option value="__new">New group…</option></select></label>
          <label>Tag<input type="range" min={0} max={360} step={5} value={hue ?? 0} aria-label="Colour tag" onChange={(e) => commit(D.setMeta(cfg, layer.id, { hue: parseInt(e.target.value, 10) }), `hue-${layer.id}`, 'Layer: colour tag')} /></label>
          {hue !== undefined && <button type="button" className="st-small" onClick={() => commit(D.setMeta(cfg, layer.id, { hue: undefined }), undefined, 'Layer: clear colour tag')}>Clear tag</button>}
        </div>}
        {issues.length > 0 && <ul className="st-issues" aria-label="Notes">{issues.map((s) => <li key={s}>{s}</li>)}</ul>}
      </aside>

      <main className="st-center">
        <StudioStage live={live} list={list} p={p} dir={dir} project={api.project} playing={playing} loop={loop} fps={fps} duration={cfg.duration}
          onPlay={play} onToggle={toggle} onLoop={() => setLoop((v) => !v)} onReset={() => scrub(0)} onScrub={scrub}
          quality={quality} onQuality={setQuality} maskView={maskView} onMaskView={setMaskView} autoRes={autoRes} onAutoRes={setAutoRes} gpuMs={gpuMs} onGpuMs={onGpuMs}
          speed={speed} onSpeed={setSpeed} onStep={step} field={field} />
        <div className="st-modes" role="tablist" aria-label="Editing mode">
          {MODES.map(([id, name]) => <button type="button" role="tab" key={id} aria-selected={mode === id} onClick={() => { setMode(id); setTab('time'); }}>{name}</button>)}
        </div>
        {mode === 'timeline' && <>
          <StudioTimeline cfg={cfg} getCfg={getCfg} p={p} layer={layer} keySel={keySel} setKeySel={setKeySel} onScrub={scrub} commit={commit} onSelectLayer={setSelId} />
          <StudioMarkers cfg={cfg} p={p} commit={commit} onScrub={scrub} />
        </>}
        {mode === 'quick' && <StudioQuick cfg={cfg} commit={commit} onLayers={() => setMode('timeline')} />}
        {mode === 'masks' && <StudioMasks cfg={cfg} selId={layer?.id ?? ''} onSelect={setSelId} commit={commit} maskView={maskView} onMaskView={setMaskView} notify={api.notify} />}
        {mode === 'graph' && <StudioGraph cfg={cfg} getCfg={getCfg} selId={layer?.id ?? ''} onSelect={setSelId} commit={commit} />}
      </main>

      <aside className="st-inspect" aria-label="Layer settings"><StudioInspector cfg={cfg} layer={layer} p={p} commit={commit} /></aside>
    </div>

    <nav className="st-tabs" aria-label="Studio sections">
      {([['layers', 'Layers'], ['edit', 'Edit'], ['time', 'Timeline']] as const).map(([id, name]) => <button type="button" key={id} className={tab === id ? 'on' : ''} aria-current={tab === id} onClick={() => setTab(id)}>{name}</button>)}
    </nav>
  </div>, document.body);
}
