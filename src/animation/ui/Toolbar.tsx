import { useRef } from 'react';
import { parseProject, serializeProject } from '../project/schema';
import { downloadText } from '../export/zip';
import { IconButton, Segmented, Select } from './controls';
import { Icon } from './icons';
import type { Studio } from './use-studio';

export function Toolbar({ studio, onExport, onBack, sceneOpen, onToggleScene }: { studio: Studio; onExport: () => void; onBack?: () => void; sceneOpen: boolean; onToggleScene: () => void }) {
  const { frame, stage } = studio;
  const file = useRef<HTMLInputElement>(null);
  const cmd = (name: Parameters<NonNullable<typeof stage.current>['cmd']>[0], ...a: unknown[]) => stage.current?.cmd(name, ...a);
  const hasTime = (frame?.duration ?? 0) > 0;
  const playing = !!frame?.playing;
  const importFile = async (f: File) => {
    const r = parseProject(await f.text());
    if (!r.ok) { studio.setToast(`Could not open that file: ${r.error}`); return; }
    studio.replace(r.project); studio.setToast(r.issues.length ? `Opened with ${r.issues.length} repair${r.issues.length === 1 ? '' : 's'} (see Project → Diagnostics).` : 'Project opened.');
  };
  return (
    <header className="ams-toolbar" role="toolbar" aria-label="Animation studio">
      {onBack && <button type="button" className="ams-btn ghost" onClick={onBack}><Icon name="chevR" size={13} />Carousel builder</button>}
      <button type="button" className="ams-ib ams-scene-toggle" aria-label={sceneOpen ? 'Close scene layers' : 'Open scene layers'} aria-expanded={sceneOpen} aria-controls="ams-scene-panel" onClick={onToggleScene}><Icon name={sceneOpen ? 'x' : 'menu'} size={18} /></button>
      <strong className="ams-brand">Animation Studio</strong>
      <span className="ams-divider" />
      <IconButton icon="undo" label="Undo (Ctrl+Z)" onClick={studio.undo} disabled={!studio.canUndo} />
      <IconButton icon="redo" label="Redo (Ctrl+Shift+Z)" onClick={studio.redo} disabled={!studio.canRedo} />
      <span className="ams-divider" />
      <IconButton icon="reverse" label="Play backward" onClick={() => cmd('reverse')} disabled={!hasTime} />
      <IconButton icon={playing ? 'pause' : 'play'} label={playing ? 'Pause (Space)' : 'Play (Space)'} onClick={() => (playing ? cmd('pause') : (frame && frame.time >= frame.duration - 1 ? cmd('restart') : cmd('resume')))} disabled={!hasTime} active={playing} />
      <IconButton icon="stop" label="Stop and rewind" onClick={() => cmd('stop')} disabled={!hasTime} />
      <Select value={String(frame?.speed ?? 1)} onChange={(v) => cmd('speed', Number(v))} ariaLabel="Playback speed" options={[{ value: '0.25', label: '0.25×' }, { value: '0.5', label: '0.5×' }, { value: '1', label: '1×' }, { value: '2', label: '2×' }]} />
      <span className="ams-divider" />
      <label className="ams-scrub" title="Scroll the preview">
        <Icon name="scroll" size={13} />
        <input type="range" min={0} max={1000} aria-label="Scroll position" value={Math.round((frame?.scroll.progress ?? 0) * 1000)} onChange={(e) => cmd('scrollTo', Number(e.target.value) / 1000)} />
        <span>{Math.round((frame?.scroll.progress ?? 0) * 100)}%</span>
      </label>
      <span className="ams-spacer" />
      <Segmented value={studio.viewport} onChange={studio.setViewport} options={[{ value: 'fit', label: 'Fit' }, { value: 'desktop', label: '', icon: 'desktop' }, { value: 'tablet', label: '', icon: 'tablet' }, { value: 'mobile', label: '', icon: 'mobile' }]} />
      <span className="ams-bp" title="Breakpoint in the preview">{frame?.breakpoint ?? '—'}</span>
      <button type="button" className={`ams-btn${studio.reduced === true ? ' on' : ''}`} aria-pressed={studio.reduced === true} title="Preview with the reduced-motion setting on" onClick={() => studio.setReduced(studio.reduced === true ? 'auto' : true)}>Reduced motion</button>
      <button type="button" className={`ams-btn${studio.picking ? ' on' : ''}`} aria-pressed={studio.picking} onClick={() => studio.setPicking(!studio.picking)}><Icon name="cursor" size={13} />Pick</button>
      <span className="ams-divider" />
      <IconButton icon="import" label="Open a project file" onClick={() => file.current?.click()} />
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} />
      <IconButton icon="copy" label="Save project file" onClick={() => downloadText(`${studio.project.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'animation'}.motionforge.json`, serializeProject(studio.project), 'application/json')} />
      <button type="button" className="ams-btn primary" onClick={onExport}><Icon name="export" size={13} />Export</button>
    </header>
  );
}
