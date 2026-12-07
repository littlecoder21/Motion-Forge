// Finds Playwright and esbuild for the animation browser tests without adding dependencies to the project:
// the repo's own node_modules first (vite ships esbuild), then PLAYWRIGHT_REQUIRE_FROM, then the global npm folder.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';

function tryRequire(name, bases) {
  for (const base of bases) { try { return createRequire(base)(name); } catch { /* try the next place */ } }
  return null;
}
let globalRoot = null;
const globalBase = () => { if (globalRoot === null) { try { globalRoot = execSync('npm root -g', { encoding: 'utf8' }).trim() + '/'; } catch { globalRoot = ''; } } return globalRoot; };
const bases = () => [import.meta.url, process.env.PLAYWRIGHT_REQUIRE_FROM, globalBase(), '/opt/npm-tools/node_modules/'].filter(Boolean);

export function requirePlaywright() {
  const pw = tryRequire('playwright', bases()) ?? tryRequire('playwright-core', bases());
  if (!pw) throw new Error('Playwright was not found. Install it (npm i -D playwright) or set PLAYWRIGHT_REQUIRE_FROM to a node_modules folder that has it.');
  return pw;
}
export function requireEsbuild() {
  const es = tryRequire('esbuild', bases());
  if (!es) throw new Error('esbuild was not found (it ships with vite: run npm install).');
  return es;
}
/** Extra places to look for react / react-dom when bundling test harnesses outside the repo. */
export const nodePaths = () => [process.env.PLAYWRIGHT_REQUIRE_FROM, globalBase()].filter(Boolean).map((p) => p.replace(/\/$/, ''));
