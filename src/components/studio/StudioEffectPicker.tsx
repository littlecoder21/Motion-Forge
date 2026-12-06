import { useMemo, useState } from 'react';
import { Star, Trash2 } from 'lucide-react';
import { MODULE_LIST, MODULES, isStudioModule } from '@/lib/transitions';
import { cleanIds, isAdvanced, perfOf, pushRecent, suggest, toggleFav } from '@/lib/studio/effects-meta.js';
import type { Composition } from '@/lib/studio/compose-api';

const KIND: Record<string, string> = { reveal: 'Mask', distort: 'Warp', chroma: 'Colour split', chan: 'Colour split', blur: 'Blur', color: 'Colour' };
const CHIPS = ['All', 'Favourites', 'Recent', 'Mask', 'Warp', 'Blur', 'Colour split', 'Colour', 'Studio'] as const;
const FAV_KEY = 'mf.studio.fav.v1', RECENT_KEY = 'mf.studio.recent.v1';
const valid = (id: string) => id in MODULES;
const read = (key: string): string[] => { try { return cleanIds(JSON.parse(window.localStorage.getItem(key) || '[]'), valid); } catch { return []; } };
const write = (key: string, v: string[]) => { try { window.localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage may be unavailable */ } };

type Props = {
  stackIds: string[]; selectedModule?: string; compositions: Composition[];
  onAdd(id: string): void; onInsert(c: Composition): void; onDeleteComposition(id: string): void;
};

/**
 * The Add-effect panel: search, category chips, favourites, recently used, a cost class and a Basic / Advanced label on every effect,
 * "works well with" suggestions for the selected effect, and saved compositions. Favourites and recents live in this browser's storage.
 */
export function StudioEffectPicker({ stackIds, selectedModule, compositions, onAdd, onInsert, onDeleteComposition }: Props) {
  const [query, setQuery] = useState(''), [chip, setChip] = useState<(typeof CHIPS)[number]>('All');
  const [favs, setFavs] = useState<string[]>(() => read(FAV_KEY)), [recent, setRecent] = useState<string[]>(() => read(RECENT_KEY));
  const q = query.trim().toLowerCase();
  const star = (id: string) => { const n = toggleFav(favs, id); setFavs(n); write(FAV_KEY, n); };
  const add = (id: string) => { const n = pushRecent(recent, id); setRecent(n); write(RECENT_KEY, n); onAdd(id); };

  const items = useMemo(() => {
    const byId = (ids: string[]) => ids.map((id) => MODULES[id]).filter(Boolean);
    let list = chip === 'Favourites' ? byId(favs) : chip === 'Recent' ? byId(recent) : MODULE_LIST;
    if (chip === 'Studio') list = list.filter((m) => isStudioModule(m.id));
    else if (['Mask', 'Warp', 'Blur', 'Colour split', 'Colour'].includes(chip)) list = list.filter((m) => KIND[m.kind] === chip);
    if (q) list = list.filter((m) => `${m.name} ${m.desc} ${m.cat} ${KIND[m.kind]} ${perfOf(m)} ${isAdvanced(m) ? 'advanced' : 'basic'}`.toLowerCase().includes(q));
    return list;
  }, [chip, q, favs, recent]);
  const grouped = useMemo(() => {
    if (chip === 'Favourites' || chip === 'Recent') return [['', items]] as [string, typeof items][];
    const m = new Map<string, typeof items>(); items.forEach((x) => { const g = KIND[x.kind] ?? x.kind; m.set(g, [...(m.get(g) ?? []), x]); }); return [...m.entries()];
  }, [items, chip]);
  const ideas = useMemo(() => (q || chip !== 'All' ? [] : suggest(MODULES, stackIds, selectedModule, 5)), [q, chip, stackIds, selectedModule]);
  const fx = (m: (typeof MODULE_LIST)[number]) => {
    const perf = perfOf(m), fav = favs.includes(m.id);
    return <div className="st-fx-row" key={m.id}>
      <button type="button" className="st-fx" onClick={() => add(m.id)} title={m.desc}>
        <b>{m.name}</b>
        <span className="st-badges"><span className={`st-badge ${perf}`} title={`Cost: ${perf}`}>{perf}</span><span className={`st-badge ${isAdvanced(m) ? 'adv' : 'basic'}`}>{isAdvanced(m) ? 'Advanced' : 'Basic'}</span>{isStudioModule(m.id) ? <span className="st-badge adv">Studio</span> : null}</span>
        <small>{m.desc}</small>
      </button>
      <button type="button" className="st-star" aria-pressed={fav} aria-label={fav ? `Remove ${m.name} from favourites` : `Add ${m.name} to favourites`} onClick={() => star(m.id)}><Star size={14} fill={fav ? 'currentColor' : 'none'} /></button>
    </div>;
  };

  return <div className="st-add-panel st-pick">
    <input type="search" placeholder="Search effects, e.g. liquid, glow, heavy" aria-label="Search effects" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
    <div className="st-chips" role="group" aria-label="Filter effects">{CHIPS.map((c) => <button type="button" key={c} aria-pressed={chip === c} onClick={() => setChip(c)}>{c}{c === 'Favourites' && favs.length ? ` ${favs.length}` : ''}</button>)}</div>
    {ideas.length > 0 && <div className="st-sugg" role="group" aria-label="Suggested effects">
      <span>{selectedModule && MODULES[selectedModule] ? `Works well with ${MODULES[selectedModule].name}:` : 'Try adding:'}</span>
      {ideas.map((id) => <button type="button" key={id} onClick={() => add(id)} title={MODULES[id].desc}>+ {MODULES[id].name}</button>)}
    </div>}
    {chip === 'All' && !q && compositions.length > 0 && <section><h4>Saved compositions</h4>
      <ul className="st-comps">{compositions.map((c) => <li key={c.id}>
        <button type="button" className="st-fx" onClick={() => onInsert(c)} title="Add this composition as a group"><b>{c.name}</b><small>{c.layers.length} layers{c.tracks.length ? ` · ${c.tracks.length} animated` : ''}</small></button>
        <button type="button" className="st-star" aria-label={`Delete composition ${c.name}`} onClick={() => onDeleteComposition(c.id)}><Trash2 size={14} /></button>
      </li>)}</ul>
    </section>}
    {grouped.map(([g, list]) => <section key={g || 'list'}>{g ? <h4>{g}</h4> : null}{list.map(fx)}</section>)}
    {!items.length && <p className="st-empty">{chip === 'Favourites' ? 'No favourites yet. Tap the star beside an effect.' : chip === 'Recent' ? 'Effects you add will show up here.' : <>No effect matches “{query}”.</>}</p>}
  </div>;
}
