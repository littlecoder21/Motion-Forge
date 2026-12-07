#!/usr/bin/env node
// Wires the Animation Studio into the app. Run once from the repository root:   node apply-animation-studio.mjs
//   - src/App.tsx   : a lazy-loaded #/animate page and an "Animations" button in the top bar (the carousel editor itself is untouched)
//   - package.json  : two npm scripts for the new browser tests
// Safe to run twice (it detects its own edits) and strict: if an expected line is not found it stops without writing anything.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const APP = 'src/App.tsx', PKG = 'package.json';
if (!existsSync(APP) || !existsSync(PKG)) { console.error('Run this from the repository root (src/App.tsx and package.json must exist).'); process.exit(1); }

function once(src, find, replace, label) {
  const n = src.split(find).length - 1;
  if (n !== 1) throw new Error(`Could not apply "${label}": expected exactly one match for\n    ${find}\n  but found ${n}. Make the edit by hand (see docs/animation-studio.md → Installing).`);
  return src.replace(find, () => replace);
}

let app = readFileSync(APP, 'utf8');
if (app.includes('useAnimateRoute')) console.log('src/App.tsx already has the Animation Studio wired in.');
else {
  try {
    app = once(app, "import { useCallback, useEffect, useMemo, useRef, useState } from 'react';", "import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';", 'react import');
    app = once(app, 'import { ArrowUp, ArrowLeft, ArrowRight, Box, Check,', 'import { ArrowUp, ArrowLeft, ArrowRight, Box, Check, Clapperboard,', 'lucide import');
    app = once(app, "import { useExportRoute } from './hooks/use-export-route';", "import { useExportRoute } from './hooks/use-export-route';\nimport { useAnimateRoute } from './hooks/use-animate-route';", 'route hook import');
    app = once(app, "type Tab = 'Slides'", "// The Animation Studio is its own page (#/animate) and loads on demand, so the carousel editor's bundle does not grow.\nconst AnimationStudio = lazy(() => import('./animation/ui/AnimationStudio'));\n\ntype Tab = 'Slides'", 'lazy import');
    app = once(app, 'const { open: exportOpen, openExport, closeExport } = useExportRoute();', 'const { open: exportOpen, openExport, closeExport } = useExportRoute();\n  const { open: animateOpen, openAnimate, closeAnimate } = useAnimateRoute();', 'route hook call');
    app = once(app, '}, [exportOpen, vp.mode]);', '}, [exportOpen, animateOpen, vp.mode]);', 'stage observer deps');
    app = once(app, 'if (exportOpen) return;', 'if (exportOpen || animateOpen) return;', 'shortcut guard');
    app = once(app, '}, [undo, redo, exportOpen]);', '}, [undo, redo, exportOpen, animateOpen]);', 'shortcut deps');
    app = once(app, '  if (exportOpen) {', "  if (animateOpen) {\n    return <Suspense fallback={<div role=\"status\" style={{ padding: 24 }}>Loading Animation Studio…</div>}><AnimationStudio onBack={closeAnimate} /></Suspense>;\n  }\n\n  if (exportOpen) {", 'animate page');
    app = once(app, '<button type="button" className="export-button" onClick={openExport}><Download size={15} /> Export</button>', '<button type="button" className="icon-button" onClick={openAnimate} title="Open the Animation Studio (time and scroll animations)"><Clapperboard size={15} /><span>Animations</span></button>\n        <button type="button" className="export-button" onClick={openExport}><Download size={15} /> Export</button>', 'top bar button');
    writeFileSync(APP, app);
    console.log('src/App.tsx updated.');
  } catch (e) { console.error(String(e.message)); process.exit(1); }
}

const pkg = JSON.parse(readFileSync(PKG, 'utf8'));
const add = {
  'test:animation-browser': 'node --import ./tests/register.mjs --experimental-strip-types tests/browser/animation-browser.mjs',
  'test:animation-export': 'node --import ./tests/register.mjs --experimental-strip-types tests/browser/export-browser.mjs',
  'test:animation-studio': 'node tests/browser/build-studio.mjs && node tests/browser/studio-browser.mjs',
};
let changed = false;
for (const [k, v] of Object.entries(add)) if (pkg.scripts[k] !== v) { pkg.scripts[k] = v; changed = true; }
if (changed) { writeFileSync(PKG, JSON.stringify(pkg, null, 2) + '\n'); console.log('package.json scripts added.'); } else console.log('package.json already has the scripts.');
console.log('\nDone. Start the app and open  #/animate  (or use the new "Animations" button).');
