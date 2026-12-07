// Bundles the Animation Studio on its own (no app shell) so it can be exercised in a real browser.
import { requireEsbuild, nodePaths } from './anim-env.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const esbuild = requireEsbuild();
const root = path.resolve(import.meta.dirname, '../..');
const out = process.env.STUDIO_OUT || path.join(os.tmpdir(), 'motionforge-studio-build');
mkdirSync(out, { recursive: true });
const importRoot = root.replace(/\\/g, '/');
writeFileSync(path.join(out, 'entry.tsx'), `import { createRoot } from 'react-dom/client';\nimport AnimationStudio from '${importRoot}/src/animation/ui/AnimationStudio';\ncreateRoot(document.getElementById('root')!).render(<AnimationStudio />);\n`);
const rawPlugin = { name: 'raw', setup(b) {
  b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: path.resolve(a.resolveDir, a.path.replace(/\?raw$/, '')), namespace: 'raw' }));
  b.onLoad({ filter: /.*/, namespace: 'raw' }, (a) => ({ contents: `export default ${JSON.stringify(readFileSync(a.path, 'utf8'))};`, loader: 'js' }));
  b.onResolve({ filter: /^jszip$/ }, () => ({ path: 'jszip-stub', namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export default class JSZip { constructor(){ this.files = {}; } file(p, c){ this.files[p] = c; } async generateAsync(){ window.__zipFiles = Object.keys(this.files); return new Blob(["zip"]); } }', loader: 'js' }));
} };
await esbuild.build({ entryPoints: [path.join(out, 'entry.tsx')], bundle: true, outfile: path.join(out, 'app.js'), format: 'iife', jsx: 'automatic', nodePaths: [...nodePaths(), path.join(root, 'node_modules')], plugins: [rawPlugin], define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.css': 'css' }, logLevel: 'warning', target: 'es2020', tsconfigRaw: '{"compilerOptions":{"jsx":"react-jsx"}}' });
writeFileSync(path.join(out, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="app.css"></head><body style="margin:0"><div id="root"></div><script src="app.js"></script></body></html>');
console.log('built', out);
