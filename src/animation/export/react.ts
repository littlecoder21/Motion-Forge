import type { Project } from '../project/types';
import { exportConfig, safeJson } from './config';
import { runtimeFor } from './vanilla';
import type { ExportFile, ExportOptions } from './types';
import dts from '../runtime/index.d.ts?raw';

const COMPONENT = `import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import MotionForgeAnim, { type MotionForgeEngine } from './motionforge-runtime.js';
import config from './motionforge-config.json';

type Props = {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Called with the running engine (play, pause, seek, refresh, ...). */
  onReady?: (engine: MotionForgeEngine) => void;
  /** 'auto' follows the visitor's OS setting. */
  reducedMotion?: boolean | 'auto';
};

/**
 * Wrap the markup the animations target. Selectors in the config are resolved inside this element, so several copies
 * of a component can live on one page. The engine is created on mount and fully cleaned up on unmount
 * (it also survives React StrictMode's double mount).
 */
export function MotionForge({ children, className, style, onReady, reducedMotion = 'auto' }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const ready = useRef(onReady);
  ready.current = onReady;

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const engine = MotionForgeAnim.create(config, { root: el, document: el.ownerDocument, window: el.ownerDocument.defaultView ?? undefined, reducedMotion });
    ready.current?.(engine);
    return () => engine.destroy();
  }, [reducedMotion]);

  return <div ref={root} className={className} style={style}>{children}</div>;
}

export default MotionForge;
`;

export function reactFiles(project: Project, opts: ExportOptions): ExportFile[] {
  const cfg = exportConfig(project, { only: opts.only });
  return [
    { path: 'MotionForge.tsx', content: COMPONENT, mime: 'text/typescript' },
    { path: 'motionforge-runtime.js', content: runtimeFor(project, opts, 'esm'), mime: 'text/javascript' },
    { path: 'motionforge-runtime.d.ts', content: dts, mime: 'text/typescript' },
    { path: 'motionforge-config.json', content: safeJson(cfg), mime: 'application/json' },
  ];
}
