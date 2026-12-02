import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Copy, Download, Heart, Plus, RotateCcw, Search, Shuffle, Trash2, Upload } from 'lucide-react';
import type { EditorApi } from '../editor-types';
import { CATEGORIES, MODULE_LIST, MODULES, PRESETS, PRESET_MAP, presetConfig, txKit, type TxConfig, type TxLayer, type TxParamValue, type TxPreset } from '@/lib/transitions';
import { ParamField, Range, Select, Switch } from './TxPrimitives';
import { TxLab } from './TxLab';
import { TxThumb } from './TxThumb';
import './transitions.css';

type Tab = 'library' | 'controls' | 'layers' | 'timing' | 'custom';
type Custom = { id: string; name: string; cfg: TxConfig };
const TABS: [Tab, string][] = [['library', 'Library'], ['controls', 'Controls'], ['layers', 'Layers'], ['timing', 'Timing'], ['custom', 'Custom']];
const PAGED = ['standard', 'hero', 'vertical'];

/** Per-browser UI state (favourites, recents, saved custom transitions). Never part of the project file. */
function useStored<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => { try { const s = localStorage.getItem(key); return s ? (JSON.parse(s) as T) : init; } catch { return init; } });
  return [v, (n) => { setV(n); try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* storage may be unavailable */ } }];
}
const download = (name: string, data: unknown) => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

export function TransitionPanel({ api }: { api: Pick<EditorApi, 'project' | 'apply'> }) {
  const { project } = api;
  const cfg: TxConfig | null = useMemo(() => (project.tx ? txKit.normalize(project.tx) : null), [project.tx]);
  const [tab, setTab] = useState<Tab>('library'), [sel, setSel] = useState(0), [q, setQ] = useState(''), [cat, setCat] = useState('all'), [favOnly, setFavOnly] = useState(false);
  const [favs, setFavs] = useStored<string[]>('mf-tx-favs', []), [recent, setRecent] = useStored<string[]>('mf-tx-recent', []), [customs, setCustoms] = useStored<Custom[]>('mf-tx-custom', []);
  const [name, setName] = useState(''), [note, setNote] = useState('');
  useEffect(() => { if (cfg && sel >= cfg.layers.length) setSel(Math.max(0, cfg.layers.length - 1)); }, [cfg, sel]);

  const paged = PAGED.includes(project.layout);
  const set = (next: TxConfig) => api.apply((p) => ({ ...p, tx: txKit.normalize(next) ?? p.tx }));
  const edit = (fn: (c: TxConfig) => void) => { if (!cfg) return; const n = clone(cfg); fn(n); set(n); };
  const preset = cfg ? PRESET_MAP[cfg.preset] ?? null : null;
  const original = useMemo(() => (preset && cfg ? txKit.normalize({ ...presetConfig(preset), duration: cfg.duration, ease: cfg.ease, quality: cfg.quality, dir: cfg.dir, seed: cfg.seed, edge: cfg.edge, text: cfg.text }) : null), [preset, cfg]);

  const choose = (p: TxPreset) => {
    set(presetConfig(p, { quality: cfg?.quality ?? 'auto', text: cfg?.text ?? 'fade' }));
    setRecent([p.id, ...recent.filter((x) => x !== p.id)].slice(0, 6)); setNote(`${p.name} applied.`);
  };
  const chooseCustom = (c: Custom) => { set({ ...clone(c.cfg), on: true, preset: `custom:${c.id}`, name: c.name }); setNote(`${c.name} applied.`); };
  const toggle = () => { if (!cfg) choose(PRESET_MAP['liquid-flow']); else edit((c) => { c.on = !c.on; }); };

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return PRESETS.filter((p) => (cat === 'all' || p.cat === cat) && (!favOnly || favs.includes(p.id)) && (!s || `${p.name} ${p.desc} ${p.tags.join(' ')} ${p.cat}`.toLowerCase().includes(s)));
  }, [q, cat, favOnly, favs]);
  const toggleFav = (id: string) => setFavs(favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id]);

  const lay: TxLayer | undefined = cfg?.layers[sel];
  const mod = lay ? MODULES[lay.m] : undefined;
  const setLayer = (fn: (l: TxLayer) => void) => edit((c) => { if (c.layers[sel]) fn(c.layers[sel]); });
  const move = (d: number) => edit((c) => { const j = sel + d; if (j < 0 || j >= c.layers.length) return; [c.layers[sel], c.layers[j]] = [c.layers[j], c.layers[sel]]; setSel(j); });
  const addLayer = (id: string) => { const l = txKit.newLayer(id); if (!l || !cfg) return; edit((c) => { if (c.layers.length < txKit.MAXL) { c.layers.push(l); setSel(c.layers.length - 1); } }); };

  const importFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const j = JSON.parse(await f.text()); const c = txKit.normalize(j.cfg ?? j);
      if (!c) throw new Error('not a transition');
      const id = Math.random().toString(36).slice(2, 8); setCustoms([...customs, { id, name: String(j.name ?? c.name ?? 'Imported'), cfg: c }]); setNote('Imported.');
    } catch { setNote('That file is not a valid transition.'); }
  };

  return <div className="tx-panel">
    <div className="tx-head">
      <label className="tx-master"><input type="checkbox" role="switch" checked={!!cfg?.on} onChange={toggle} aria-label="Enable GPU transitions" /><span><b>GPU transitions</b><small>{cfg?.on ? cfg.name : 'Off — the layout\'s CSS motion is used'}</small></span></label>
    </div>
    {cfg?.on && !paged && <p className="tx-note" role="status">GPU transitions apply to the Standard, Hero and Vertical layouts. “{project.layout}” keeps its own motion.</p>}
    {cfg && <TxLab cfg={cfg} original={original} project={project} />}
    {cfg && <div className="tx-tabs" role="tablist" aria-label="Transition sections">{TABS.map(([id, l]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{l}</button>)}</div>}
    <div className="tx-body" role="tabpanel">
      {(!cfg || tab === 'library') && <>
        <div className="tx-search"><Search size={14} /><input type="search" placeholder="Search transitions" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search transitions" />
          <button type="button" className={favOnly ? 'on' : ''} onClick={() => setFavOnly(!favOnly)} aria-pressed={favOnly} aria-label="Favourites only"><Heart size={14} /></button></div>
        <div className="tx-chips" role="group" aria-label="Categories">{[{ id: 'all', label: 'All' }, ...CATEGORIES].map((c) => <button type="button" key={c.id} className={cat === c.id ? 'on' : ''} onClick={() => setCat(c.id)}>{c.label}</button>)}</div>
        {recent.length > 0 && cat === 'all' && !q && <div className="tx-recent"><small>Recent</small>{recent.map((id) => PRESET_MAP[id]).filter(Boolean).map((p) => <button type="button" key={p.id} onClick={() => choose(p)}>{p.name}</button>)}</div>}
        <div className="tx-grid">{list.map((p) => <div key={p.id} className={`tx-card${cfg?.preset === p.id ? ' on' : ''}`}>
          <button type="button" className="tx-pick" onClick={() => choose(p)} aria-label={`Use ${p.name}. ${p.desc}`}><TxThumb preset={p} project={project} /><b>{p.name}</b><small>{p.desc}</small></button>
          <button type="button" className={`tx-fav${favs.includes(p.id) ? ' on' : ''}`} onClick={() => toggleFav(p.id)} aria-pressed={favs.includes(p.id)} aria-label={`Favourite ${p.name}`}><Heart size={13} /></button>
        </div>)}{!list.length && <p className="tx-empty">No transitions match.</p>}</div>
        {customs.length > 0 && <><h4 className="tx-h">Your transitions</h4><div className="tx-list">{customs.map((c) => <button type="button" key={c.id} className="tx-item" onClick={() => chooseCustom(c)}>{c.name}</button>)}</div></>}
      </>}

      {cfg && tab === 'controls' && <>
        {preset && <p className="tx-desc">{preset.desc}</p>}
        {preset ? preset.ctl.filter((c) => cfg.layers[c.layer]).map((c) => {
          const l = cfg.layers[c.layer], P = MODULES[l.m]?.p.find((x) => x.k === c.param); if (!P) return null;
          return <ParamField key={c.id} P={{ ...P, label: c.label }} value={l.p[c.param]} onChange={(v) => edit((n) => { n.layers[c.layer].p[c.param] = v; (c.also ?? []).forEach(([li, pk]) => { if (n.layers[li]) n.layers[li].p[pk] = v; }); })} />;
        }) : <p className="tx-empty">This is a custom composition. Edit its effects in the Layers tab.</p>}
        <h4 className="tx-h">Direction</h4>
        <Select label="Travel" value={cfg.dir.m} options={[['auto', 'Follow layout'], ['left', 'Right → left'], ['right', 'Left → right'], ['up', 'Bottom → top'], ['down', 'Top → bottom'], ['custom', 'Custom angle']]} onChange={(m) => edit((c) => { c.dir.m = m; })} />
        {cfg.dir.m === 'custom' && <Range label="Angle" value={cfg.dir.ang} min={-180} max={180} step={1} unit="°" onChange={(v) => edit((c) => { c.dir.ang = v; })} />}
        <Select label="Previous" value={cfg.dir.nav} options={[['mirror', 'Reverses Next'], ['same', 'Same as Next']]} hint="Directional effects flip on Previous unless this is set to Same." onChange={(v) => edit((c) => { c.dir.nav = v; })} />
        <Row2 label="Seed"><input type="number" min={0} max={999} value={cfg.seed} aria-label="Seed" onChange={(e) => edit((c) => { c.seed = parseInt(e.target.value || '0', 10); })} /><button type="button" onClick={() => edit((c) => { c.seed = Math.floor(Math.random() * 999); })} aria-label="Randomise seed"><Shuffle size={14} /></button></Row2>
        {preset && <button type="button" className="tx-btn" onClick={() => choose(preset)}><RotateCcw size={14} /> Reset to preset</button>}
      </>}

      {cfg && tab === 'layers' && <>
        <ol className="tx-layers">{cfg.layers.map((l, i) => <li key={l.id + i} className={i === sel ? 'on' : ''}>
          <input type="checkbox" checked={l.on} aria-label={`Enable ${l.name}`} onChange={(e) => edit((c) => { c.layers[i].on = e.target.checked; })} />
          <button type="button" className="tx-lname" onClick={() => setSel(i)} aria-current={i === sel}><b>{l.name}</b><small>{MODULES[l.m]?.cat ?? ''} · {MODULES[l.m]?.kind}</small></button>
        </li>)}</ol>
        <div className="tx-bar">
          <select aria-label="Add effect" value="" onChange={(e) => { if (e.target.value) addLayer(e.target.value); }}><option value="">+ Add effect…</option>
            {[...new Set(MODULE_LIST.map((m) => m.cat))].map((g) => <optgroup key={g} label={g}>{MODULE_LIST.filter((m) => m.cat === g).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</optgroup>)}</select>
          <button type="button" onClick={() => move(-1)} aria-label="Move layer up"><ChevronUp size={15} /></button><button type="button" onClick={() => move(1)} aria-label="Move layer down"><ChevronDown size={15} /></button>
          <button type="button" aria-label="Duplicate layer" onClick={() => edit((c) => { if (c.layers[sel] && c.layers.length < txKit.MAXL) { const d = clone(c.layers[sel]); d.id = 'l' + Math.random().toString(36).slice(2, 6); d.name += ' copy'; c.layers.splice(sel + 1, 0, d); setSel(sel + 1); } })}><Copy size={14} /></button>
          <button type="button" aria-label="Delete layer" onClick={() => edit((c) => { c.layers.splice(sel, 1); })}><Trash2 size={14} /></button>
        </div>
        {lay && mod && <div className="tx-editor">
          <p className="tx-desc">{mod.desc}</p>
          {mod.p.map((P) => <ParamField key={P.k} P={P} value={lay.p[P.k] as TxParamValue} onChange={(v) => setLayer((l) => { l.p[P.k] = v; })} />)}
          <h4 className="tx-h">Influence</h4>
          <Range label="Strength" value={lay.str} min={0} max={3} onChange={(v) => setLayer((l) => { l.str = v; })} />
          {(mod.kind === 'distort' || mod.kind === 'blur') && <><Range label="Outgoing image" value={lay.o} min={-2} max={2} onChange={(v) => setLayer((l) => { l.o = v; })} /><Range label="Incoming image" value={lay.n} min={-2} max={2} onChange={(v) => setLayer((l) => { l.n = v; })} /></>}
          {mod.kind === 'color' && <Select label="Applies to" value={lay.tgt} options={[['result', 'Final result'], ['both', 'Both images'], ['out', 'Outgoing only'], ['in', 'Incoming only']]} onChange={(v) => setLayer((l) => { l.tgt = v; })} />}
          {mod.kind === 'reveal' && <><Select label="Blend with previous masks" value={lay.bl} options={txKit.BLENDS.map((b) => [b, b] as [string, string])} onChange={(v) => setLayer((l) => { l.bl = v; })} />
            <Switch label="Invert mask" value={!!lay.mk?.inv} onChange={(v) => setLayer((l) => { if (l.mk) l.mk.inv = v ? 1 : 0; })} /><Range label="Offset (erode / dilate)" value={lay.mk?.off ?? 0} min={-1} max={1} onChange={(v) => setLayer((l) => { if (l.mk) l.mk.off = v; })} /><Range label="Contrast" value={lay.mk?.cont ?? 1} min={0.2} max={6} onChange={(v) => setLayer((l) => { if (l.mk) l.mk.cont = v; })} /></>}
          <h4 className="tx-h">Timing</h4>
          <Range label="Starts at" value={lay.win[0]} min={0} max={0.98} onChange={(v) => setLayer((l) => { l.win = [Math.min(v, l.win[1] - 0.02), l.win[1]]; })} />
          <Range label="Ends at" value={lay.win[1]} min={0.02} max={1} onChange={(v) => setLayer((l) => { l.win = [l.win[0], Math.max(v, l.win[0] + 0.02)]; })} />
          <Select label="Curve" value={lay.shape.t} options={txKit.CURVE_IDS.map((x) => [x, x] as [string, string])} onChange={(v) => setLayer((l) => { l.shape.t = v; })} />
          {mod.kind !== 'reveal' && <><Select label="Intensity over time" value={lay.env.t} options={[['none', 'Constant'], ['bell', 'Rise and settle'], ['rise', 'Build up'], ['fall', 'Fade out']]} onChange={(v) => setLayer((l) => { l.env.t = v as TxLayer['env']['t']; })} />
            {lay.env.t === 'bell' && <Range label="Peak at" value={lay.env.pk} min={0.05} max={0.95} onChange={(v) => setLayer((l) => { l.env.pk = v; })} />}
            {lay.env.t !== 'none' && <Range label="Sharpness" value={lay.env.pw} min={0.3} max={4} onChange={(v) => setLayer((l) => { l.env.pw = v; })} />}</>}
          <Switch label="Reverse layer progress" value={lay.rev} onChange={(v) => setLayer((l) => { l.rev = v; })} />
        </div>}
      </>}

      {cfg && tab === 'timing' && <>
        <Range label="Duration" value={cfg.duration} min={200} max={4000} step={10} unit=" ms" onChange={(v) => edit((c) => { c.duration = v; })} />
        <Select label="Easing" value={cfg.ease.t} options={txKit.CURVE_IDS.filter((x) => txKit.MONO.has(x)).map((x) => [x, x] as [string, string])} hint="Global easing of the whole transition. Overshooting curves are available per layer." onChange={(v) => edit((c) => { c.ease.t = v; })} />
        {cfg.ease.t === 'bezier' && (['x1', 'y1', 'x2', 'y2'] as const).map((k, i) => <Range key={k} label={`Bézier ${k}`} value={cfg.ease.b[i]} min={0} max={1} onChange={(v) => edit((c) => { c.ease.b[i] = v; })} />)}
        <Select label="Text" value={cfg.text} options={[['fade', 'Crossfade'], ['rise', 'Fade and rise'], ['cut', 'Cut at halfway']]} onChange={(v) => edit((c) => { c.text = v; })} />
        <Select label="Outside the image" value={cfg.edge} options={[['clamp', 'Stretch edge'], ['mirror', 'Mirror']]} onChange={(v) => edit((c) => { c.edge = v; })} />
        <Select label="Quality" value={cfg.quality} options={[['auto', 'Automatic'], ['performance', 'Performance'], ['balanced', 'Balanced'], ['high', 'High']]} hint="Automatic picks Performance on touch and low-power devices and lowers resolution (never the look) if frames run slow." onChange={(v) => edit((c) => { c.quality = v; })} />
      </>}

      {cfg && tab === 'custom' && <>
        <Row2 label="Save as"><input type="text" value={name} placeholder={cfg.name} aria-label="Name for the custom transition" onChange={(e) => setName(e.target.value)} />
          <button type="button" onClick={() => { const nm = (name || cfg.name).slice(0, 40); setCustoms([...customs, { id: Math.random().toString(36).slice(2, 8), name: nm, cfg: clone(cfg) }]); setName(''); setNote(`Saved “${nm}”.`); }}><Plus size={14} /> Save</button></Row2>
        <div className="tx-list">{customs.map((c) => <div className="tx-item row" key={c.id}><button type="button" onClick={() => chooseCustom(c)}>{c.name}</button>
          <button type="button" aria-label={`Duplicate ${c.name}`} onClick={() => setCustoms([...customs, { id: Math.random().toString(36).slice(2, 8), name: c.name + ' copy', cfg: clone(c.cfg) }])}><Copy size={13} /></button>
          <button type="button" aria-label={`Export ${c.name}`} onClick={() => download(`${c.name.replace(/\W+/g, '-').toLowerCase()}.mftx.json`, { name: c.name, cfg: c.cfg })}><Download size={13} /></button>
          <button type="button" aria-label={`Delete ${c.name}`} onClick={() => setCustoms(customs.filter((x) => x.id !== c.id))}><Trash2 size={13} /></button></div>)}
          {!customs.length && <p className="tx-empty">Saved transitions appear here.</p>}</div>
        <div className="tx-bar"><button type="button" className="tx-btn" onClick={() => download('transition.mftx.json', { name: cfg.name, cfg })}><Download size={14} /> Export current</button>
          <label className="tx-btn"><Upload size={14} /> Import<input type="file" accept="application/json,.json" hidden onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ''; }} /></label></div>
      </>}
      {note && <p className="tx-toast" role="status">{note}</p>}
    </div>
  </div>;
}

function Row2({ label, children }: { label: string; children: React.ReactNode }) { return <div className="tx-row2"><span className="tx-lab">{label}</span><div>{children}</div></div>; }
