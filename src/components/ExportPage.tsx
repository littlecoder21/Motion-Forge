import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Check, Copy, Download, FileJson, Film, FolderOpen, Image as ImageIcon, Info, LayoutGrid, Settings2, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { Project } from '@/lib/model';
import { compileExport, compileZip, EXPORT_FILES, formatBytes, gzipBytes, type ExportBundle, type ExportKind, type ExportOptions, type TierOverride } from '@/lib/export';
import { MediaExportPanel } from './MediaExportPanel';
import './export-page.css';

const FORMATS: { id: ExportKind; icon: typeof Sparkles; hint: string }[] = [
  { id: 'React', icon: Sparkles, hint: 'Component' }, { id: 'Runtime', icon: Settings2, hint: 'Engine' }, { id: 'JS', icon: LayoutGrid, hint: 'Embed' },
  { id: 'HTML', icon: LayoutGrid, hint: 'Page' }, { id: 'CSS', icon: SlidersHorizontal, hint: 'Styles' }, { id: 'JSON', icon: FileJson, hint: 'Project' },
];
const TIER_CHOICES: { id: TierOverride; label: string; note: string }[] = [
  { id: 'auto', label: 'Automatic', note: 'The lightest runtime that matches the preview.' },
  { id: 'lite-max', label: 'Lightweight, all inputs', note: 'Drag, wheel, keyboard, autoplay and spring compiled in, so you can switch them on later without exporting again.' },
  { id: 'full', label: 'Full engine', note: 'The complete preview engine. Largest file, every feature.' },
];
const PREVIEW_LINES = 260;
const PREF_KEY = 'motionforge.export.options';

function readPref(): { tier: TierOverride; minify: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
    return { tier: v.tier === 'lite-max' || v.tier === 'full' ? v.tier : 'auto', minify: v.minify === true };
  } catch { return { tier: 'auto', minify: false }; }
}
function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ExportPage({ project, ratio, onClose, notify }: { project: Project; ratio: string; onClose: () => void; notify: (t: string) => void }) {
  const [mode, setMode] = useState<'code' | 'image' | 'video'>('code');
  const [kind, setKind] = useState<ExportKind>('React');
  const [tier, setTier] = useState<TierOverride>(() => readPref().tier);
  const [minify, setMinify] = useState(() => readPref().minify);
  const [showAll, setShowAll] = useState(false);
  const [gzip, setGzip] = useState(0);
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  const opts = useMemo<ExportOptions>(() => ({ ratio, tier, minify }), [ratio, tier, minify]);
  const result = useMemo(() => {
    try { return { bundle: compileExport(project, opts) as ExportBundle, error: '' }; }
    catch (e) { return { bundle: null as ExportBundle | null, error: e instanceof Error ? e.message : String(e) }; }
  }, [project, opts]);
  const bundle = result.bundle;

  useEffect(() => { try { localStorage.setItem(PREF_KEY, JSON.stringify({ tier, minify })); } catch { /* storage unavailable */ } }, [tier, minify]);
  useEffect(() => { setShowAll(false); }, [kind, bundle]);
  useEffect(() => {
    let live = true;
    if (bundle) gzipBytes(bundle.files.HTML.code).then((n) => { if (live) setGzip(n); }).catch(() => { if (live) setGzip(0); });
    return () => { live = false; };
  }, [bundle]);
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  const file = bundle?.files[kind];
  const meta = EXPORT_FILES[kind];
  const lines = useMemo(() => (file ? file.code.split('\n') : []), [file]);
  const shown = showAll || lines.length <= PREVIEW_LINES ? file?.code ?? '' : lines.slice(0, PREVIEW_LINES).join('\n');

  const copy = async () => { if (!file) return; try { await navigator.clipboard.writeText(file.code); notify('Code copied to clipboard'); } catch { notify('Clipboard access unavailable. Download the file instead.'); } };
  const download = () => { if (!file) return; downloadBlob(meta.file, new Blob([file.code], { type: meta.mime })); notify('Export downloaded'); };
  async function downloadZip() {
    setBusy(true);
    try {
      const { default: JSZip } = await import('jszip');
      const { entries, assets } = compileZip(project, opts);
      const zip = new JSZip();
      entries.forEach((e) => zip.file(e.name, e.code));
      if (assets.length) { const folder = zip.folder('assets'); assets.forEach((a) => folder?.file(a.name, a.base64, { base64: true })); }
      downloadBlob('carousel-motion-studio.zip', await zip.generateAsync({ type: 'blob' }));
      notify('Project bundle downloaded');
    } catch { notify('Could not build the ZIP. Try the full engine option or download single files.'); }
    finally { setBusy(false); }
  }

  const d = bundle?.diagnostics;
  const sortedNotices = d ? [...d.notices].sort((a, b) => ['error', 'warn', 'info'].indexOf(a.level) - ['error', 'warn', 'info'].indexOf(b.level)) : [];

  return <div className="xp" ref={root} tabIndex={-1} role="main" aria-label="Export your carousel">
    <header className="xp-bar">
      <button type="button" className="xp-back" onClick={onClose}><ArrowLeft size={16} /><span>Back to editor</span></button>
      <div className="xp-title"><span className="xp-kicker">TAKE IT TO THE WEB</span><h1>Export <em>{project.name}</em></h1></div>
      <div className="xp-bar-actions">
        <button type="button" className="zip-button" onClick={downloadZip} disabled={busy || !bundle}><FolderOpen size={14} /> {busy ? 'Building…' : 'Download ZIP'}</button>
      </div>
    </header>

    <div className="xp-modes" role="tablist" aria-label="Export type">
      <button type="button" role="tab" aria-selected={mode === 'code'} className={mode === 'code' ? 'active' : ''} onClick={() => setMode('code')}><LayoutGrid size={15} /> Code</button>
      <button type="button" role="tab" aria-selected={mode === 'image'} className={mode === 'image' ? 'active' : ''} onClick={() => setMode('image')}><ImageIcon size={15} /> Image</button>
      <button type="button" role="tab" aria-selected={mode === 'video'} className={mode === 'video' ? 'active' : ''} onClick={() => setMode('video')}><Film size={15} /> Video</button>
    </div>

    {mode !== 'code' ? <div className="xp-media"><MediaExportPanel key={mode} kind={mode} project={project} ratio={ratio} notify={notify} /></div> : <div className="xp-grid">
      <aside className="xp-side" aria-label="Format and runtime">
        <div className="xp-formats" role="tablist" aria-label="Code format">
          {FORMATS.map(({ id, icon: Icon, hint }) => <button type="button" role="tab" aria-selected={kind === id} key={id} className={kind === id ? 'active' : ''} onClick={() => setKind(id)}>
            <Icon size={15} /><span className="xp-fmt-name">{id}</span><small>{hint}</small>{bundle ? <em>{formatBytes(new TextEncoder().encode(bundle.files[id].code).length)}</em> : null}
          </button>)}
        </div>
        <section className="xp-card" aria-label="Runtime">
          <h2>Runtime</h2>
          {bundle ? <>
            <div className="xp-tier"><div className="xp-meter" aria-hidden="true">{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= bundle.plan.tier ? 'on' : ''} />)}</div>
              <div><strong>Tier {bundle.plan.tier} · {bundle.plan.tierName}</strong><small>{bundle.plan.runtime === 'lite' ? 'Lightweight engine' : 'Full engine'}{bundle.plan.overridden ? ' · chosen manually' : ''}</small></div></div>
            <ul className="xp-reasons">{bundle.plan.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          </> : null}
          <fieldset className="xp-choices"><legend>Runtime choice</legend>
            {TIER_CHOICES.map((c) => <label key={c.id} className={tier === c.id ? 'on' : ''}><input type="radio" name="xp-tier" checked={tier === c.id} onChange={() => setTier(c.id)} /><span><b>{c.label}</b><small>{c.note}</small></span></label>)}
          </fieldset>
          <label className="xp-switch"><input type="checkbox" checked={minify} onChange={(e) => setMinify(e.target.checked)} /><span><b>Compact JavaScript</b><small>Removes comments and indentation. Names stay readable.</small></span></label>
        </section>
      </aside>

      <section className="xp-code" aria-label="Code preview">
        {result.error ? <div className="xp-error" role="alert"><AlertTriangle size={16} /><div><strong>This project could not be compiled.</strong><p>{result.error}</p>{tier !== 'full' ? <button type="button" onClick={() => setTier('full')}>Use the full engine</button> : null}</div></div> : <>
          <div className="code-toolbar xp-toolbar"><span><i /> {meta.file} · {meta.label}{file ? ` · ${formatBytes(new TextEncoder().encode(file.code).length)}` : ''}</span><button type="button" onClick={copy}><Copy size={14} /> Copy code</button></div>
          <pre className="xp-pre" tabIndex={0} aria-label={`${meta.file} source`}><code>{shown}</code></pre>
          {lines.length > PREVIEW_LINES ? <button type="button" className="xp-more" onClick={() => setShowAll((v) => !v)}>{showAll ? 'Show fewer lines' : `Showing ${PREVIEW_LINES} of ${lines.length} lines. Show all`}</button> : null}
        </>}
      </section>

      <aside className="xp-report" aria-label="Export report">
        {d && bundle ? <>
          <details className="xp-card" open><summary><h2>Size</h2></summary>
            <dl className="xp-sizes">
              <div><dt>Standalone page</dt><dd>{formatBytes(d.sizes.html)}{gzip ? <small> · {formatBytes(gzip)} gzip</small> : null}</dd></div>
              <div><dt>JavaScript</dt><dd>{formatBytes(d.sizes.js)}</dd></div>
              <div><dt>Stylesheet</dt><dd>{formatBytes(d.sizes.css)}</dd></div>
              <div><dt>Slide data</dt><dd>{formatBytes(d.sizes.data)}</dd></div>
            </dl>
            {d.runtime === 'lite' ? <div className="xp-bar-compare"><div><span>This export</span><b style={{ width: `${Math.max(4, Math.min(100, (d.sizes.js / d.sizes.fullEngine) * 100))}%` }} /></div><div><span>Full engine</span><b className="full" style={{ width: '100%' }} /></div><small>JavaScript, measured from the generated code.</small></div> : null}
          </details>
          <details className="xp-card" open><summary><h2>Checks <span className="xp-count">{sortedNotices.length}</span></h2></summary>
            {sortedNotices.length ? <ul className="xp-notices">{sortedNotices.map((n, i) => <li key={i} className={n.level}>{n.level === 'info' ? <Info size={14} /> : <AlertTriangle size={14} />}<span>{n.message}</span></li>)}</ul> : <p className="xp-ok"><Check size={14} /> No issues found.</p>}
          </details>
          <details className="xp-card"><summary><h2>Included <span className="xp-count">{d.included.length}</span></h2></summary><div className="xp-chips">{d.included.map((x) => <span key={x}>{x}</span>)}</div></details>
          <details className="xp-card"><summary><h2>Left out <span className="xp-count">{d.omitted.length}</span></h2></summary><ul className="xp-list">{d.omitted.map((x) => <li key={x}>{x}</li>)}</ul></details>
          <details className="xp-card"><summary><h2>How it runs</h2></summary><ul className="xp-list">{d.runtimeFacts.map((x) => <li key={x}>{x}</li>)}</ul></details>
          <details className="xp-card"><summary><h2>Accessibility</h2></summary><ul className="xp-list xp-a11y">{d.accessibility.map((a) => <li key={a.label} className={a.status}>{a.label}</li>)}</ul></details>
          <details className="xp-card"><summary><h2>Compatibility and performance</h2></summary><ul className="xp-list">{[...d.compatibility, ...d.performance].map((x) => <li key={x}>{x}</li>)}</ul><ul className="xp-list">{d.dependencies.map((x) => <li key={x}>{x}</li>)}</ul></details>
        </> : null}
      </aside>
    </div>}

    {mode === 'code' && bundle ? <footer className="xp-actions">
      <span className="xp-engine-note"><Check size={14} /> {bundle.plan.runtime === 'lite' ? 'Lightweight runtime, parity-tested against the preview' : 'Same engine as the preview'}</span>
      <div><button type="button" className="zip-button" onClick={downloadZip} disabled={busy}><FolderOpen size={14} /> Download ZIP</button>
        <button type="button" className="export-button" onClick={download}><Download size={15} /> Download {kind}</button></div>
    </footer> : null}
  </div>;
}
