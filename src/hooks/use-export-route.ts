import { useCallback, useEffect, useRef, useState } from 'react';

const HASH = '#/export';

/**
 * The export screen is a page of its own with its own address (#/export), so the browser's Back button, a reload and a shared
 * link all behave. A hash route needs no router dependency and works on any static host.
 */
export function useExportRoute() {
  const [open, setOpen] = useState(() => typeof window !== 'undefined' && window.location.hash === HASH);
  const pushed = useRef(false);

  useEffect(() => {
    const sync = () => setOpen(window.location.hash === HASH);
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => { window.removeEventListener('hashchange', sync); window.removeEventListener('popstate', sync); };
  }, []);

  const openExport = useCallback(() => {
    if (window.location.hash !== HASH) { pushed.current = true; window.location.hash = HASH; }
    setOpen(true);
  }, []);

  const closeExport = useCallback(() => {
    if (pushed.current) { pushed.current = false; window.history.back(); return; }
    // Opened by a direct link or reload: there is no editor entry to go back to, so just leave the route.
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setOpen(false);
  }, []);

  return { open, openExport, closeExport };
}
