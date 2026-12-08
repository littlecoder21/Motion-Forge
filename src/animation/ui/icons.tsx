// Small inline icon set so the Animation Studio carries no icon dependency.
const P: Record<string, string> = {
  play: 'M7 4.5v15l12-7.5z', pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z', stop: 'M6 6h12v12H6z', reverse: 'M17 4.5v15L5 12z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', x: 'M6 6l12 12M18 6 6 18', check: 'm5 12 5 5 9-10',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', eyeOff: 'M3 3l18 18M10.6 6.2A9.6 9.6 0 0 1 12 6c6 0 10 6 10 6a17 17 0 0 1-3.2 3.7M6.4 7.6C3.8 9.3 2 12 2 12s4 6 10 6c1.4 0 2.7-.3 3.8-.8',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', unlock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.6-1.6',
  chevR: 'm9 6 6 6-6 6', chevD: 'm6 9 6 6 6-6', cursor: 'M5 3l14 7-6 2-2 6z', diamond: 'M12 3l8 9-8 9-8-9z',
  export: 'M12 4v11M7 10l5 5 5-5M5 20h14', import: 'M12 15V4M7 9l5-5 5 5M5 20h14', copy: 'M9 9h10v11H9zM5 15V4h10', dup: 'M8 8h11v11H8zM5 16V5h11',
  scroll: 'M8 3h8a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM12 7v4', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  text: 'M5 6V4h14v2M12 4v16M9 20h6', box: 'M4 4h16v16H4z', layers: 'm12 3 9 5-9 5-9-5zM3 13l9 5 9-5', group: 'M4 7h7v7H4zM13 10h7v7h-7z', page: 'M6 3h9l4 4v14H6zM15 3v4h4',
  up: 'm6 15 6-6 6 6', down: 'm6 9 6 6 6-6', desktop: 'M3 5h18v11H3zM9 20h6M12 16v4', tablet: 'M6 3h12v18H6zM11 18h2', mobile: 'M8 3h8v18H8zM11 18h2',
  warn: 'M12 3 2 20h20zM12 10v4M12 17h.01', info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01', link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  wand: 'M5 19 17 7M14 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM19 12l.7 1.3L21 14l-1.3.7L19 16l-.7-1.3L17 14l1.3-.7z', refresh: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5', loop: 'M4 12a4 4 0 0 1 4-4h10l-3-3M20 12a4 4 0 0 1-4 4H6l3 3',
};
export type IconName = keyof typeof P;
export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={name === 'play' || name === 'stop' || name === 'reverse' || name === 'pause' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={name === 'play' || name === 'stop' || name === 'reverse' || name === 'pause' ? 0 : 2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name]} />
    </svg>
  );
}
