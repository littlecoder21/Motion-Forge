import type { Project } from '../project/types';
import { RUNTIME_FILE } from './vanilla';
import type { ExportFile, ExportNote, ExportOptions } from './types';

/** How to add these animations to a site you already have, without touching its markup. */
export function integrationFiles(project: Project, _opts: ExportOptions, notes: ExportNote[]): ExportFile[] {
  const used = project.targets.filter((t) => t.selector && project.animations.some((a) => a.enabled && (a.targetId === t.id || a.scroll?.trigger === t.id || a.scroll?.pin.target === t.id)));
  const list = used.map((t) => `  ${t.kind.padEnd(8)} ${t.selector}   (${t.name})`).join('\n') || '  (none)';
  const readme = `# Adding "${project.name}" to your site

Two files, no build step, no changes to your markup.

1. Copy ${RUNTIME_FILE} and motionforge-animations.js next to your page (or onto your CDN).
2. Load them at the end of <body>, in this order:

   <script src="${RUNTIME_FILE}"></script>
   <script src="motionforge-animations.js"></script>

3. Done. The animations start when the page is ready.

## What it needs from your page

The animations find their elements with these CSS selectors. If your markup changes, update the selectors in
motionforge-animations.js (search for "selector"), or re-export from Motion Forge after editing the targets.

${list}

## Good to know

- Start manually: set autoInit false when exporting, then call MotionForge.init() when your page is ready (for example after your own content has rendered).
- Re-measure after layout changes the runtime cannot see (late images, accordions): MotionForge.engine.refresh().
- Single-page apps: call MotionForge.destroy() when the view goes away and MotionForge.init() when the new one is ready. destroy() puts the page back exactly as it was.
- Content-Security-Policy: the scripts are plain files. Nothing is evaluated and no inline script is required.
- Reduced motion: the visitor's OS setting is honoured per animation (see the project's reduced-motion settings).
- Frameworks: for React use the React export; it scopes selectors to a wrapper element and cleans up on unmount.
${notes.length ? `\n## Notes from the export\n\n${notes.map((n) => `- ${n.level.toUpperCase()}: ${n.message}`).join('\n')}\n` : ''}`;
  const snippet = `<!-- before </body> -->
<script src="${RUNTIME_FILE}"></script>
<script src="motionforge-animations.js"></script>
`;
  return [{ path: 'INTEGRATION.md', content: readme, mime: 'text/markdown' }, { path: 'snippet.html', content: snippet, mime: 'text/html' }];
}
