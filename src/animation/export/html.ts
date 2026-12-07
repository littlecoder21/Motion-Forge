import type { Project } from '../project/types';
import { singleScript } from './vanilla';
import type { ExportOptions } from './types';

/** The page with the runtime and animations inlined before </body>. Works from a file:// URL, no server needed. */
export function htmlDocument(project: Project, opts: ExportOptions): string {
  let html = project.page.html;
  const script = `<script>\n${singleScript(project, opts).replace(/<\/script/gi, '<\\/script')}\n</script>`;
  if (project.page.baseUrl && !/<base\s/i.test(html)) html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => `${m}<base href="${project.page.baseUrl}">`) : html;
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, () => `${script}\n</body>`) : `${html}\n${script}`;
}
