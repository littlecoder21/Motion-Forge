import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, Copy, Download, Eye, EyeOff, Lock, Plus, Redo2, Save, Shuffle, Trash2, Undo2, Unlock, Upload, X } from 'lucide-react';
import { CATEGORIES, MODULE_LIST, MODULES, PRESETS, normalizeTx, presetConfig, txKit, type TxConfig } from '@/lib/transitions';
import { STUDIO_MODULES } from '@/lib/studio/modules-studio.js';
import * as D from '@/lib/studio/doc';
import { createHistory } from '@/lib/studio/history';
import { loadLibrary, parseFile, saveLibrary, toFile, type LibraryItem } from '@/lib/studio/library';
import type { EditorApi } from '../editor-types';
import { StudioInspector } from './StudioInspector';
import { StudioStage } from './StudioStage';
import { StudioTimeline, type KeySel } from './StudioTimeline';
import './studio.css';

const KIND: Record<string, string> = { reveal: 'Mask', distort: 'Warp', chroma: 'Colour split', blur: 'Blur', color: 'Colour' };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'transition';

/**
 * Transition Studio: a full-screen editor for the project's GPU transition. It edits the same configuration the Transitions panel and the
 * carousel runtime read (layers over the shared effect registry), adds keyframes on every value, and renders with the carousel's own renderer.
 * Nothing reaches the project until Apply.
 */
export default function TransitionStudio({ api, onClose }: { api: Pick<EditorApi, 'project' | 'apply' | 'notify'>; onClose: () => void }) {
  const start = useMemo<TxConfig>(() => normalizeTx(api.project.tx) ?? (PRESETS[0] ? presetConfig(PRESETS[0]) : (txKit.normalize({ on: true, layers: [] }) as TxConfig)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const hist = useRef(createHistory<TxConfig>(start)).current;
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const cfg = hist.value, cfgRef = useRef(cfg); cfgRef.current = cfg;
  const applied = useRef<TxConfig>(start);
  const commit = useCallback((next: TxConfig, key?: string) => { hist.push(next, key); rerender(); }, [hist]);
  const getCfg = useCallback(() => hist.value, [hist]);

  const [selId, setSelId] = useState(start.layers[0]?.id ?? '');
  const layer = cfg.layers.find((l) => l.id === selId) ?? cfg.layers[0];
  const [keySel, setKeySel] = useState<KeySel>(null);
  const [p, setP] = useState(0.5), [dir, setDir] = useState<1 | -1>(1), [playing, setPlaying] = useState(false), [loop, setLoop] = useState(true), [fps, setFps] = useState(0);
  const [solo, setSolo] = useState<string | null>(null), [tab, setTab] = useState<'layers' | 'edit' | 'time'>('layers');
  const [adding, setAdding] = useState(false), [query, setQuery] = useState(''), [lib, setLib] = useState<LibraryItem[]>(() => loadLibrary()), [fileOpen, setFileOpen] = useState(false);
  const varSeed = useRef(1), tRef = useRef(0.5), root = useRef<HTMLDivElement>(null), fileIn = useRef<HTMLInputElement>(null);

  // Preview configuration: normalised from the document, with keyframes compiled against it and solo applied.
  const { live, list } = useMemo(() => {
    const l = txKit.normalize(cfg) as TxConfig; l.on = true;
    const tracks = txKit.anim.compile(txKit.anim.clean(cfg.studio?.tracks, l), l);
    if (solo) l.layers.forEach((x) => { if (x.id !== solo) x.on = false; });
    return { live: l, list: tracks };
  }, [cfg, solo]);
  const cost = useMemo(() => D.estimateCost(cfg), [cfg]);
  const issues = useMemo(() => D.checkConfig(cfg), [cfg]);
  const dirty = cfg !== applied.current;

  // playback
  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = 0, acc = 0, n = 0, holdUntil = 0, wrap = false;
    const tick = (now: number) => {
      if (now < holdUntil) { raf = requestAnimationFrame(tick); return; }
      if (wrap) { wrap = false; tRef.current = 0; }
      if (last) { acc += now - last; n++; if (n === 20) { setFps(Math.round(1000 / (acc / n))); acc = 0; n = 0; } }
      const dt = last ? Math.min(now - last, 64) : 16; last = now;
      tRef.current = Math.min(1, tRef.current + dt / cfgRef.current.duration);
      setP(txKit.makeCurve(cfgRef.current.ease)(tRef.current));
      if (tRef.current >= 1) { if (!loop) { setPlaying(false); return; } holdUntil = now + 450; wrap = true; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, loop]);
  const scrub = (v: number) => { setPlaying(false); setFps(0); tRef.current = v; setP(v); };
  const play = (d: 1 | -1) => { setDir(d); tRef.current = 0; setP(0); setPlaying(true); };
  const toggle = () => { if (playing) { setPlaying(false); setFps(0); } else if (p >= 0.999) play(dir); else { tRef.current = p; setPlaying(true); } };

  // dialog behaviour: focus, scroll lock, shortcuts
  const requestClose = useCallback(() => { if (!dirty || window.confirm('Close the Studio? Changes that were not applied will be lost.')) onClose(); }, [dirty, onClose]);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; root.current?.focus();
    return () => { document.body.style.overflow = overflow; prev?.focus?.(); };
  }, []);
  const undo = () => { hist.undo(); rerender(); }, redo = () => { hist.redo(); rerender(); };
  const onKey = (e: ReactKeyboardEvent) => {
    const t = e.target as HTMLElement, typing = t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'range' && (t as HTMLInputElement).type !== 'checkbox' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA';
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if (e.key === 'Escape') { e.preventDefault(); requestClose(); }
    else if (e.key === ' ' && !typing && t.tagName !== 'BUTTON') { e.preventDefault(); toggle(); }
  };

  // actions
  const apply = () => { api.apply((pr) => ({ ...pr, tx: { ...cfg, on: true } })); applied.current = cfg; rerender(); api.notify('Transition applied to the carousel'); };
  const setName = (name: string) => commit(D.patchConfig(cfg, { name }), 'name');
  const chosePreset = (id: string) => { const pr = PRESETS.find((x) => x.id === id); if (!pr) return; commit({ ...(normalizeTx(presetConfig(pr)) as TxConfig), on: true }); setSelId(''); setKeySel(null); setSolo(null); };
  const download = () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(toFile(cfg.name, cfg), null, 2)], { type: 'application/json' }));
    a.download = `${slug(cfg.name)}.mftx.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); setFileOpen(false);
  };
  const importFile = async (f: File | undefined) => {
    if (!f) return; const r = parseFile(await f.text());
    if (!r) { api.notify('That file is not a transition MotionForge can read.'); return; }
    commit({ ...r.cfg, on: true }); setSelId(r.cfg.layers[0]?.id ?? ''); setKeySel(null); setFileOpen(false);
  };
  const saveToLibrary = () => { const next = [{ id: Date.now().toString(36), name: cfg.name, cfg, at: Date.now() }, ...lib]; setLib(next); if (!saveLibrary(next)) api.notify('Could not save to this browser\'s storage.'); };
  const dropFromLibrary = (id: string) => { const next = lib.filter((x) => x.id !== id); setLib(next); saveLibrary(next); };

  const modules = useMemo(() => {
    const q = query.trim().toLowerCase(), groups = new Map<string, typeof MODULE_LIST>();
    MODULE_LIST.filter((m) => !q || `${m.name} ${m.desc} ${m.cat} ${KIND[m.kind]}`.toLowerCase().includes(q)).forEach((m) => { const g = KIND[m.kind] ?? m.kind; groups.set(g, [...(groups.get(g) ?? []), m]); });
    return [...groups.entries()];
  }, [query]);
  const addModule = (id: string) => { const next = D.addLayer(cfg, id); if (next !== cfg) { commit(next); setSelId(next.layers.find((l) => !cfg.layers.some((o) => o.id === l.id))?.id ?? selId); setAdding(false); setQuery(''); setTab('edit'); } else api.notify(`A transition can have up to ${txKit.MAXL} layers.`); };
  const locked = layer ? D.isLocked(cfg, layer.id) : false;
  const animatedCount = (id: string) => D.tracksOf(cfg, id).length;

  return createPortal(<div className="st-root" ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Transition Studio" data-tab={tab} onKeyDown={onKey}>
    <header className="st-top">
      <input className="st-name" value={cfg.name} aria-label="Transition name" maxLength={60} onChange={(e) => setName(e.target.value)} />
      <select aria-label="Start from a preset" value="" onChange={(e) => chosePreset(e.target.value)}>
        <option value="">Start from…</option>
        {CATEGORIES.map((c) => { const items = PRESETS.filter((x) => x.cat === c.id); return items.length ? <optgroup key={c.id} label={c.label}>{items.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup> : null; })}
      </select>
      <label className="st-num">Duration<input type="number" min={200} max={6000} step={50} value={cfg.duration} onChange={(e) => commit(D.patchConfig(cfg, { duration: parseFloat(e.target.value) || 800 }), 'dur')} /><span>ms</span></label>
      <label className="st-num">Curve<select value={cfg.ease.t} onChange={(e) => commit(D.patchConfig(cfg, { ease: txKit.normEase({ ...cfg.ease, t: e.target.value }, true, 'cubicInOut') }))}>{txKit.CURVE_IDS.filter((c) => txKit.MONO.has(c)).map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
      <button type="button" className="st-btn" onClick={() => commit(D.mutate(cfg, varSeed.current++, 0.25))} title="A related variation of this transition"><Shuffle size={15} /><span>Vary</span></button>
      <span className="st-sp" />
      <button type="button" className="st-icon" onClick={undo} disabled={!hist.canUndo} aria-label="Undo"><Undo2 size={16} /></button>
      <button type="button" className="st-icon" onClick={redo} disabled={!hist.canRedo} aria-label="Redo"><Redo2 size={16} /></button>
      <div className="st-file">
        <button type="button" className="st-btn" aria-expanded={fileOpen} onClick={() => setFileOpen((v) => !v)}><Save size={15} /><span>Library</span></button>
        {fileOpen && <div className="st-pop" role="menu">
          <button type="button" onClick={saveToLibrary}><Save size={14} />Save to library</button>
          <button type="button" onClick={download}><Download size={14} />Export file</button>
          <button type="button" onClick={() => fileIn.current?.click()}><Upload size={14} />Import file</button>
          {lib.length > 0 && <ul>{lib.map((it) => <li key={it.id}><button type="button" onClick={() => { commit({ ...it.cfg, on: true }); setSelId(it.cfg.layers[0]?.id ?? ''); setKeySel(null); setFileOpen(false); }}>{it.name}</button><button type="button" aria-label={`Delete ${it.name}`} onClick={() => dropFromLibrary(it.id)}><X size={13} /></button></li>)}</ul>}
        </div>}
        <input ref={fileIn} type="file" accept=".json,application/json" hidden onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <button type="button" className="st-btn primary" onClick={apply}>Apply</button>
      <button type="button" className="st-icon" onClick={requestClose} aria-label="Close the Studio"><X size={17} /></button>
    </header>

    <div className="st-body">
      <aside className="st-layers" aria-label="Layers">
        <div className="st-sec-head"><b>Layers</b><small title={cost.notes.join(' ')}>{cost.level} · est. cost {cost.score}</small>
          <button type="button" className="st-btn" onClick={() => setAdding((v) => !v)} aria-expanded={adding}><Plus size={14} /><span>Add</span></button></div>
        {adding && <div className="st-add-panel">
          <input type="search" placeholder="Search effects" aria-label="Search effects" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
          {modules.map(([g, items]) => <section key={g}><h4>{g}</h4>{items.map((m) => <button type="button" key={m.id} onClick={() => addModule(m.id)}><b>{m.name}{STUDIO_MODULES[m.id] ? <em>Studio</em> : null}</b><small>{m.desc}</small></button>)}</section>)}
          {!modules.length && <p className="st-empty">No effect matches “{query}”.</p>}
        </div>}
        <ol className="st-list">
          {[...cfg.layers].map((l, i) => <li key={l.id} className={`${l.id === layer?.id ? 'on' : ''} ${l.on ? '' : 'off'}`}>
            <button type="button" className="st-lname" onClick={() => { setSelId(l.id); setTab('edit'); }} aria-current={l.id === layer?.id}><b>{l.name}</b><small>{KIND[MODULES[l.m]?.kind] ?? ''}{animatedCount(l.id) ? ` · ${animatedCount(l.id)} animated` : ''}{D.isLocked(cfg, l.id) ? ' · locked' : ''}</small></button>
            <button type="button" className="st-icon sm" onClick={() => commit(D.patchLayer(cfg, l.id, { on: !l.on }))} aria-label={l.on ? `Hide ${l.name}` : `Show ${l.name}`}>{l.on ? <Eye size={14} /> : <EyeOff size={14} />}</button>
            <button type="button" className={`st-icon sm ${solo === l.id ? 'on' : ''}`} onClick={() => setSolo(solo === l.id ? null : l.id)} aria-pressed={solo === l.id} aria-label={`Solo ${l.name}`} title="Preview only this layer">S</button>
            <button type="button" className="st-icon sm" disabled={i === 0} onClick={() => commit(D.moveLayer(cfg, l.id, i - 1))} aria-label={`Move ${l.name} up`}><ChevronUp size={14} /></button>
            <button type="button" className="st-icon sm" disabled={i === cfg.layers.length - 1} onClick={() => commit(D.moveLayer(cfg, l.id, i + 1))} aria-label={`Move ${l.name} down`}><ChevronDown size={14} /></button>
          </li>)}
        </ol>
        {!cfg.layers.length && <p className="st-empty">No layers. Add a mask to decide when the next picture appears, then warps and colour on top.</p>}
        {layer && <div className="st-layer-actions">
          <button type="button" className="st-btn" onClick={() => { const n = D.duplicateLayer(cfg, layer.id); commit(n); setSelId(n.layers[n.layers.findIndex((x) => x.id === layer.id) + 1]?.id ?? selId); }}><Copy size={14} /><span>Duplicate</span></button>
          <button type="button" className="st-btn" onClick={() => commit(D.setMeta(cfg, layer.id, { lock: locked ? undefined : 1 }))} aria-pressed={locked}>{locked ? <Unlock size={14} /> : <Lock size={14} />}<span>{locked ? 'Unlock' : 'Lock'}</span></button>
          <button type="button" className="st-btn danger" disabled={locked} onClick={() => { commit(D.removeLayer(cfg, layer.id)); setKeySel(null); }}><Trash2 size={14} /><span>Delete</span></button>
        </div>}
        {issues.length > 0 && <ul className="st-issues" aria-label="Notes">{issues.map((s) => <li key={s}>{s}</li>)}</ul>}
      </aside>

      <main className="st-center">
        <StudioStage live={live} list={list} p={p} dir={dir} project={api.project} playing={playing} loop={loop} fps={fps} duration={cfg.duration}
          onPlay={play} onToggle={toggle} onLoop={() => setLoop((v) => !v)} onReset={() => scrub(0)} onScrub={scrub} />
        <StudioTimeline cfg={cfg} getCfg={getCfg} p={p} layer={layer} keySel={keySel} setKeySel={setKeySel} onScrub={scrub} commit={commit} onSelectLayer={setSelId} />
      </main>

      <aside className="st-inspect" aria-label="Layer settings"><StudioInspector cfg={cfg} layer={layer} p={p} commit={commit} /></aside>
    </div>

    <nav className="st-tabs" aria-label="Studio sections">
      {([['layers', 'Layers'], ['edit', 'Edit'], ['time', 'Keyframes']] as const).map(([id, name]) => <button type="button" key={id} className={tab === id ? 'on' : ''} aria-current={tab === id} onClick={() => setTab(id)}>{name}</button>)}
    </nav>
  </div>, document.body);
}
