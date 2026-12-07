import type { ExportFile } from './types';

/** Pull inline data: images out of an HTML document into real files and point the markup at them. */
export function extractDataAssets(html: string): { html: string; assets: ExportFile[] } {
  const assets: ExportFile[] = [];
  const seen = new Map<string, string>();
  const out = html.replace(/data:(image\/(?:png|jpe?g|gif|webp|svg\+xml|avif));base64,([A-Za-z0-9+/=]+)/g, (_m, mime: string, b64: string) => {
    const hit = seen.get(b64); if (hit) return hit;
    const ext = mime === 'image/svg+xml' ? 'svg' : mime.split('/')[1].replace('jpeg', 'jpg');
    const path = `assets/image-${assets.length + 1}.${ext}`;
    const bin = typeof atob === 'function' ? Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) : new Uint8Array(Buffer.from(b64, 'base64'));
    assets.push({ path, content: bin, mime }); seen.set(b64, path);
    return path;
  });
  return { html: out, assets };
}

/** ZIP in the browser (jszip is already a dependency of the app). */
export async function buildZip(files: ExportFile[]): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (const f of files) zip.file(f.path, f.content);
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
export function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export const downloadText = (name: string, text: string, mime = 'text/plain') => downloadBlob(name, new Blob([text], { type: `${mime};charset=utf-8` }));
