import { useMemo, useState } from 'react';
import { compileExport, type ExportFile, type ExportFormat, type ExportOptions } from '../export';
import { buildZip, downloadBlob, downloadText, extractDataAssets } from '../export/zip';
import { IconButton, Note, Row, Segmented, Select, Toggle } from './controls';
import { Icon } from './icons';
import type { Studio } from './use-studio';

const FORMATS: { id: ExportFormat; label: string; blurb: string }[] = [
  { id: 'vanilla', label: 'JavaScript', blurb: 'Two files: the runtime and your animations. Drop them into any page.' },
  { id: 'html', label: 'HTML page', blurb: 'The whole page with everything inlined. Opens straight from a file.' },
  { id: 'react', label: 'React', blurb: 'A wrapper component that scopes selectors and cleans up on unmount.' },
  { id: 'css', label: 'CSS only', blurb: 'Pure @keyframes and native scroll timelines, for what CSS can express.' },
  { id: 'integration', label: 'Existing site', blurb: 'Files plus a guide for adding this to a site you already have.' },
  { id: 'json', label: 'JSON', blurb: 'The project (to reopen later) and the runtime config.' },
];
const ZIP_NAME: Record<ExportFormat, string> = { vanilla: 'motionforge-js', html: 'motionforge-page', react: 'motionforge-react', css: 'motionforge-css', integration: 'motionforge-integration', json: 'motionforge-json' };

export function ExportPanel({ studio, onClose }: { studio: Studio; onClose: () => void }) {
  const { project } = studio;
  const [format, setFormat] = useState<ExportFormat>('vanilla');
  const [opts, setOpts] = useState<ExportOptions>({ runtime: 'min', autoInit: true, readme: true, only: undefined });
  const [scope, setScope] = useState<'project' | 'selected'>('project');
  const [fileIdx, setFileIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const only = scope === 'selected' && studio.sel.animationId ? [studio.sel.animationId] : undefined;
  const bundle = useMemo(() => compileExport(project, { ...opts, only }), [project, opts, only?.join()]);
  let files: ExportFile[] = bundle.files[format];
  if (format === 'html' && project.page.kind === 'custom') { const x = extractDataAssets(String(files[0].content)); files = [{ ...files[0], content: x.html }, ...x.assets]; }
  const file = files[Math.min(fileIdx, files.length - 1)];
  const text = typeof file.content === 'string' ? file.content : `(${file.content.length} bytes of binary data)`;
  const errors = bundle.notes.filter((n) => n.level === 'error'), warns = bundle.notes.filter((n) => n.level !== 'error');
  const f = FORMATS.find((x) => x.id === format)!;
  const copy = async () => { try { await navigator.clipboard.writeText(text); studio.setToast(`Copied ${file.path}`); } catch { studio.setToast('Copy was blocked by the browser. Use Download instead.'); } };
  const zip = async () => { setBusy(true); try { downloadBlob(`${ZIP_NAME[format]}.zip`, await buildZip(files)); } catch (e) { studio.setToast(`Could not build the ZIP: ${(e as Error).message}`); } setBusy(false); };
  return (
    <div className="ams-modal" role="dialog" aria-modal="true" aria-label="Export">
      <div className="ams-modal-card">
        <header><h2>Export</h2><IconButton icon="x" label="Close" onClick={onClose} /></header>
        <div className="ams-export">
          <nav className="ams-export-formats" aria-label="Formats">
            {FORMATS.map((x) => <button key={x.id} type="button" className={x.id === format ? 'on' : ''} onClick={() => { setFormat(x.id); setFileIdx(0); }}><b>{x.label}</b><small>{x.blurb}</small></button>)}
          </nav>
          <div className="ams-export-main">
            <div className="ams-export-opts">
              <Row label="Scope"><Segmented value={scope} onChange={setScope} options={[{ value: 'project', label: 'Whole project' }, { value: 'selected', label: 'Selected animation' }]} /></Row>
              {format !== 'css' && format !== 'json' && <Row label="Runtime"><Select value={opts.runtime} onChange={(runtime) => setOpts({ ...opts, runtime })} options={[{ value: 'min', label: 'Compact' }, { value: 'full', label: 'Readable' }]} /></Row>}
              {(format === 'vanilla' || format === 'html' || format === 'integration') && <Row label="Start automatically"><Toggle value={opts.autoInit} onChange={(autoInit) => setOpts({ ...opts, autoInit })} label="Start automatically" /></Row>}
              <div className="ams-hint">{f.blurb} {format !== 'css' && format !== 'json' && <>Runtime: {(bundle.stats.runtimeBytes / 1024).toFixed(1)} KB with {bundle.stats.features.join(' + ') || 'core only'}.</>}</div>
            </div>
            {errors.map((n, i) => <Note key={i} tone="error">{n.message}</Note>)}
            {warns.slice(0, 6).map((n, i) => <Note key={i} tone={n.level === 'warning' ? 'warn' : 'info'}>{n.message}</Note>)}
            {warns.length > 6 && <div className="ams-hint">…and {warns.length - 6} more notes.</div>}
            <div className="ams-files" role="tablist">{files.map((fl, i) => <button key={fl.path} type="button" role="tab" aria-selected={i === fileIdx} className={i === fileIdx ? 'on' : ''} onClick={() => setFileIdx(i)}>{fl.path}</button>)}</div>
            <pre className="ams-code" tabIndex={0} aria-label={file.path}>{text.length > 60000 ? `${text.slice(0, 60000)}\n\n… (${text.length - 60000} more characters; download for the full file)` : text}</pre>
            <footer className="ams-export-actions">
              <button type="button" className="ams-btn" onClick={copy}><Icon name="copy" size={13} /> Copy file</button>
              <button type="button" className="ams-btn" onClick={() => typeof file.content === 'string' && downloadText(file.path.split('/').pop()!, file.content, file.mime)} disabled={typeof file.content !== 'string'}><Icon name="export" size={13} /> Download file</button>
              <button type="button" className="ams-btn primary" onClick={zip} disabled={busy}><Icon name="export" size={13} /> {busy ? 'Building…' : `Download all (${files.length}) as ZIP`}</button>
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
}
