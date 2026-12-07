import { useCallback, useEffect, useState } from 'react';

// The Animation Studio is a page of its own (#/animate), like the export page (#/export): Back, reload and links all work,
// and the carousel editor is not running behind it.
const ROUTE = '#/animate';
const isOpen = () => typeof window !== 'undefined' && window.location.hash.startsWith(ROUTE);

export function useAnimateRoute() {
  const [open, setOpen] = useState(isOpen);
  useEffect(() => {
    const sync = () => setOpen(isOpen());
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => { window.removeEventListener('hashchange', sync); window.removeEventListener('popstate', sync); };
  }, []);
  const openAnimate = useCallback(() => { if (!isOpen()) window.location.hash = ROUTE; }, []);
  const closeAnimate = useCallback(() => {
    if (!isOpen()) return;
    window.history.pushState(null, '', window.location.pathname + window.location.search);
    setOpen(false);
  }, []);
  return { open, openAnimate, closeAnimate };
}
