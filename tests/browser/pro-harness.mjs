// Shared by the Pro browser tests: loads the real kit + registries into headless Chromium (WebGL2 via SwiftShader) and renders frames.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const req = (p) => pathToFileURL(path.join(root, p)).href;

export async function loadPlaywright() {
  for (const base of [root + '/', '/opt/npm-tools/node_modules/']) {
    try { return createRequire(base)('playwright'); } catch { /* try next */ }
  }
  return null;
}

/** Everything the page needs, as plain JSON plus the kit source (the kit is import-free, so it can be evaluated as-is). */
export async function registry() {
  const base = await import(req('src/lib/transitions/modules.js'));
  const s3a = await import(req('src/lib/studio/modules-studio-3.js'));
  const s4 = await import(req('src/lib/studio/modules-studio-4.js'));
  const s3 = { ...s3a, STUDIO3_MODULES: { ...s3a.STUDIO3_MODULES, ...s4.STUDIO4_MODULES } };
  const hp = await import(req('src/lib/studio/helpers-pro.js'));
  let extra = {};
  for (const f of ['modules-studio.js', 'modules-studio-2.js']) { try { const m = await import(req('src/lib/studio/' + f)); extra = { ...extra, ...Object.fromEntries(Object.values(m).filter(Array.isArray).flat().map((x) => [x.id, x])) }; } catch { /* optional */ } }
  const MODS = { ...base.MODULES, ...extra, ...s3.STUDIO3_MODULES };
  const HELP = { ...base.HELPERS, ...hp.HELPERS_PRO };
  let kitSrc = readFileSync(path.join(root, 'src/lib/transitions/kit.js'), 'utf8').replace(/^export default mfTxFactory;\s*$/m, '');
  return { MODS, HELP, kitSrc, s3, base };
}

export const PAGE_SETUP = `
window.__mk = (kitSrc, MODS, HELP) => new Function(kitSrc + '; return mfTxFactory;')()(MODS, HELP);
window.__pic = (kind) => { const c = document.createElement('canvas'); c.width = 512; c.height = 288; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 512, 288);
  if (kind === 0) { g.addColorStop(0, '#ff7a45'); g.addColorStop(1, '#ffd23f'); } else { g.addColorStop(0, '#1b4fff'); g.addColorStop(1, '#00d1c1'); }
  x.fillStyle = g; x.fillRect(0, 0, 512, 288);
  x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 2; for (let i = 0; i <= 512; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 288); x.stroke(); } for (let j = 0; j <= 288; j += 32) { x.beginPath(); x.moveTo(0, j); x.lineTo(512, j); x.stroke(); }
  x.fillStyle = kind === 0 ? '#3b0a45' : '#fff8d6'; x.beginPath(); x.arc(kind === 0 ? 150 : 360, 150, 70, 0, 7); x.fill();
  x.fillStyle = kind === 0 ? '#fff' : '#06223d'; x.font = 'bold 72px sans-serif'; x.fillText(kind === 0 ? 'OUT' : 'IN', kind === 0 ? 270 : 60, 240);
  return c.toDataURL('image/png'); };
`;
