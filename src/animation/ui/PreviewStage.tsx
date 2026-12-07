import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import type { Project } from '../project/types';
import { exportConfig } from '../export/config';
import { buildFrameHtml } from '../preview/frame-html';
import { isFrameMessage, type HighlightItem, type OutlineNode, type PickInfo } from '../preview/protocol';
import type { MotionForgeState } from '../runtime/index';

export type StageHandle = {
  /** Playback and scroll commands for the running engine in the preview. */
  cmd(name: 'play' | 'pause' | 'resume' | 'stop' | 'reverse' | 'restart' | 'seek' | 'speed' | 'refresh' | 'scrollTo' | 'reduced', ...args: unknown[]): void;
  requestOutline(): void;
};
type Props = {
  project: Project; reduced: boolean | 'auto'; width: number | null; picking: boolean; highlights: HighlightItem[];
  onState(s: MotionForgeState): void; onPick(info: PickInfo): void; onOutline(nodes: OutlineNode[]): void; onError(message: string): void;
  handle: Ref<StageHandle | null>;
};

/** The preview: the page in a sandboxed iframe running the very runtime that gets exported. */
export function PreviewStage({ project, reduced, width, picking, highlights, onState, onPick, onOutline, onError, handle }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const stageEl = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = stageEl.current; if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const ready = useRef(false);
  const cb = useRef({ onState, onPick, onOutline, onError });
  cb.current = { onState, onPick, onOutline, onError };
  const srcDoc = useMemo(() => buildFrameHtml(project.page.html, project.page.baseUrl), [project.page.html, project.page.baseUrl]);
  const cfgJson = useMemo(() => JSON.stringify(exportConfig(project, { muteHidden: true })), [project]);
  const mutes = useMemo(() => JSON.stringify(project.targets.filter((t) => t.hidden && t.selector && t.kind !== 'page').map((t) => (t.kind === 'children' ? `${t.selector} > *` : t.selector))), [project.targets]);

  const cfgRef = useRef(cfgJson), redRef = useRef(reduced), muteRef = useRef(mutes);
  cfgRef.current = cfgJson; redRef.current = reduced; muteRef.current = mutes;
  const pageKey = useMemo(() => { let h = 5381; for (let i = 0; i < srcDoc.length; i++) h = ((h << 5) + h + srcDoc.charCodeAt(i)) | 0; return String(h >>> 0); }, [srcDoc]);
  const send = (msg: Record<string, unknown>) => frame.current?.contentWindow?.postMessage({ mf: true, ...msg }, '*');
  useImperativeHandle(handle, () => ({ cmd: (name, ...args) => send({ type: 'cmd', name, args }), requestOutline: () => send({ type: 'outline' }) }), []);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !isFrameMessage(e.data)) return;
      const m = e.data;
      if (m.type === 'hello') { ready.current = true; send({ type: 'project', config: JSON.parse(cfgRef.current), reduced: redRef.current }); send({ type: 'mute', selectors: JSON.parse(muteRef.current) }); send({ type: 'outline' }); }
      else if (m.type === 'state') cb.current.onState(m.state);
      else if (m.type === 'pick') cb.current.onPick(m.info);
      else if (m.type === 'outline') cb.current.onOutline(m.nodes);
      else if (m.type === 'error') cb.current.onError(m.message);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  useEffect(() => { if (ready.current) send({ type: 'project', config: JSON.parse(cfgJson), reduced }); }, [cfgJson]);
  useEffect(() => { if (ready.current) send({ type: 'cmd', name: 'reduced', args: [reduced] }); }, [reduced]);
  useEffect(() => { if (ready.current) send({ type: 'mute', selectors: JSON.parse(mutes) }); }, [mutes]);
  useEffect(() => { if (ready.current) send({ type: 'pick', on: picking }); }, [picking]);
  useEffect(() => { if (ready.current) send({ type: 'highlight', items: highlights }); }, [highlights]);
  useEffect(() => { ready.current = false; }, [srcDoc]);

  // A fixed design width (desktop / tablet / mobile) is shown scaled down to fit, so the page really lays out at that width.
  const scale = width && box.w ? Math.min(1, box.w / width) : 1;
  const frameStyle = width ? { width, height: box.h / scale, transform: `scale(${scale})`, transformOrigin: '0 0' } : undefined;
  return (
    <div className="ams-stage" ref={stageEl} data-picking={picking} data-scale={scale.toFixed(3)}>
      <div className="ams-frame-slot" style={width ? { width: width * scale, height: box.h } : undefined}>
        <div className="ams-frame-wrap" style={frameStyle}>
          <iframe ref={frame} title="Animation preview" key={pageKey} srcDoc={srcDoc} sandbox="allow-scripts" />
        </div>
      </div>
    </div>
  );
}
