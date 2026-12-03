import { lazy, Suspense, useState } from 'react';
import { Layers } from 'lucide-react';
import type { EditorApi } from '../editor-types';
import './studio.css';

// The Studio is a large screen of its own, so it loads on first use and stays out of the editor's main bundle.
const TransitionStudio = lazy(() => import('./TransitionStudio'));

/** The doorway into the Transition Studio, shown at the top of the Transitions tab on desktop and mobile. */
export function StudioLauncher({ api }: { api: Pick<EditorApi, 'project' | 'apply' | 'notify'> }) {
  const [open, setOpen] = useState(false);
  return <div className="st-launch">
    <button type="button" onClick={() => setOpen(true)}>
      <Layers size={18} aria-hidden />
      <span><b>Transition Studio</b><small>Stack masks, warps and colour, and keyframe any value</small></span>
    </button>
    {open && <Suspense fallback={null}><TransitionStudio api={api} onClose={() => setOpen(false)} /></Suspense>}
  </div>;
}
