import { runtimeSource } from '../export/runtime-bundle';
import bridge from './bridge.js?raw';

/**
 * The preview document: the page as written, plus the shared runtime and the small editor bridge. Rendered in a sandboxed
 * iframe (scripts allowed, no same-origin), so an imported page can never reach the editor.
 */
export function buildFrameHtml(pageHtml: string, baseUrl?: string): string {
  let html = pageHtml;
  const scripts = `<script>${runtimeSource().replace(/<\/script/gi, '<\\/script')}</script><script>${bridge.replace(/<\/script/gi, '<\\/script')}</script>`;
  if (baseUrl && !/<base\s/i.test(html)) html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => `${m}<base href="${baseUrl}">`) : html;
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, () => `${scripts}</body>`) : `${html}${scripts}`;
}
