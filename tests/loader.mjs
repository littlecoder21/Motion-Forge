import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
export async function resolve(specifier, context, next) {
  if (specifier === './samples') return { url: new URL('./fixtures/samples-stub.mjs', import.meta.url).href, shortCircuit: true };
  // `import text from './file.js?raw'` — Vite's raw-text import, reproduced for plain Node so the export compiler can run in tests.
  if (specifier.endsWith('?raw') && context.parentURL) return { url: new URL(specifier, context.parentURL).href, shortCircuit: true };
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL) {
    const dirUrl = new URL(specifier.replace(/\/$/, '') + '/', context.parentURL);
    const indexUrl = new URL('index.ts', dirUrl);
    if (existsSync(fileURLToPath(indexUrl))) return { url: indexUrl.href, shortCircuit: true };
  }
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[a-z]+$/i.test(specifier) && context.parentURL) {
    const url = new URL(specifier + '.ts', context.parentURL);
    if (existsSync(fileURLToPath(url))) return { url: url.href, shortCircuit: true };
  }
  return next(specifier, context);
}
export async function load(url, context, next) {
  if (url.endsWith('?raw')) {
    const file = fileURLToPath(url.slice(0, -4));
    return { format: 'module', shortCircuit: true, source: 'export default ' + JSON.stringify(readFileSync(file, 'utf8')) + ';' };
  }
  return next(url, context);
}
