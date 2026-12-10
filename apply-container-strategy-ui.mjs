// Adds the new movement strategies (Automatic, Overlay / flight layer, Reparent) to the Container transition
// section of src/animation/ui/Inspector.tsx. It changes only that section, checks that every piece of text it
// replaces is present exactly once, and writes nothing if anything is different from what it expects.
//
//   node apply-container-strategy-ui.mjs            (run from the repository root)
//
// Running it twice is safe.
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = 'src/animation/ui/Inspector.tsx';
const edits = [
  {
    name: 'strategy picker',
    from: `<Row label="Strategy" hint="FLIP moves the original element with transforms. Overlay animates a temporary visual copy."><Select value={ct.strategy} onChange={(strategy) => set({ ...ct, strategy })} options={[{ value: 'flip', label: 'FLIP / transform' }, { value: 'overlay', label: 'Overlay / shared element' }]} /></Row>`,
    to: `<Row label="Strategy" hint="Automatic uses the lightest method that cannot be clipped or covered."><Select value={ct.strategy} onChange={(strategy) => set({ ...ct, strategy })} options={[{ value: 'auto', label: 'Automatic (recommended)' }, { value: 'flip', label: 'FLIP / transform' }, { value: 'overlay', label: 'Overlay / flight layer' }, { value: 'reparent', label: 'Reparent (moves the real element)' }]} /></Row>`,
  },
  {
    name: 'strategy notes',
    from: `{ct.strategy === 'overlay' && <Note>Overlay keeps the original DOM untouched and hides it only while the temporary visual travels.</Note>}`,
    to: `{ct.strategy === 'auto' && <Note>Automatic moves the real element in place when nothing can clip or cover it, and switches to the flight layer when a parent has overflow hidden, a stacking context, or sticky or fixed positioning.</Note>}
      {ct.strategy === 'flip' && <Note>FLIP moves the real element in place. If a parent would clip or cover it, the runtime uses the flight layer instead and reports why.</Note>}
      {ct.strategy === 'overlay' && <Note>Overlay keeps the original DOM untouched. A visual copy travels in a layer above the page, so nothing can clip it; the original is hidden only while the copy travels.</Note>}
      {ct.strategy === 'reparent' && <Note tone="warn">Reparent flies a copy, then moves the real element into the destination when the journey ends (and back when you scroll up). It sits where the destination's own CSS puts it, so the destination alignment and size settings are ignored. Avoid it for videos and iframes: moving them restarts playback.</Note>}`,
  },
];

const original = readFileSync(FILE, 'utf8');
let next = original, done = 0;
for (const { name, from, to } of edits) {
  if (next.includes(to)) { console.log(`- ${name}: already applied`); done++; continue; }
  const parts = next.split(from).length - 1;
  if (parts !== 1) { console.error(`Cannot apply "${name}": expected its current text exactly once in ${FILE}, found ${parts}. Nothing was changed.`); process.exit(1); }
  next = next.replace(from, () => to); done++; console.log(`- ${name}: updated`);
}
if (next !== original) writeFileSync(FILE, next);
console.log(done === edits.length ? 'Inspector updated.' : 'Nothing to do.');
