/**
 * GPU frame timing through EXT_disjoint_timer_query (WebGL1) or EXT_disjoint_timer_query_webgl2. Many browsers hide it; `supported` says
 * so and the editor then falls back to frames per second. One query is in flight at a time, so timing adds almost nothing.
 */
export type GpuTimer = { readonly supported: boolean; begin(): void; end(): void; poll(): number | undefined; dispose(): void };

/* eslint-disable @typescript-eslint/no-explicit-any */
export function createGpuTimer(gl: WebGLRenderingContext | WebGL2RenderingContext): GpuTimer {
  const g = gl as any; let ext: any = null;
  try { ext = g.getExtension('EXT_disjoint_timer_query_webgl2') || g.getExtension('EXT_disjoint_timer_query'); } catch { ext = null; }
  const v2 = !!ext && typeof g.createQuery === 'function';
  if (!ext) return { supported: false, begin() {}, end() {}, poll: () => undefined, dispose() {} };
  let pending: any = null, open = false;
  return {
    supported: true,
    begin() {
      if (pending || open) return;
      try { const q = v2 ? g.createQuery() : ext.createQueryEXT(); if (v2) g.beginQuery(ext.TIME_ELAPSED_EXT, q); else ext.beginQueryEXT(ext.TIME_ELAPSED_EXT, q); pending = q; open = true; } catch { pending = null; open = false; }
    },
    end() {
      if (!open) return; open = false;
      try { if (v2) g.endQuery(ext.TIME_ELAPSED_EXT); else ext.endQueryEXT(ext.TIME_ELAPSED_EXT); } catch { pending = null; }
    },
    poll() {
      if (!pending || open) return undefined;
      try {
        const done = v2 ? g.getQueryParameter(pending, g.QUERY_RESULT_AVAILABLE) : ext.getQueryObjectEXT(pending, ext.QUERY_RESULT_AVAILABLE_EXT);
        if (!done) return undefined;
        const disjoint = g.getParameter(ext.GPU_DISJOINT_EXT), ns = v2 ? g.getQueryParameter(pending, g.QUERY_RESULT) : ext.getQueryObjectEXT(pending, ext.QUERY_RESULT_EXT);
        if (v2) g.deleteQuery(pending); else ext.deleteQueryEXT(pending);
        pending = null; return disjoint || !Number.isFinite(ns) ? undefined : ns / 1e6;
      } catch { pending = null; return undefined; }
    },
    dispose() { try { if (pending) { if (v2) g.deleteQuery(pending); else ext.deleteQueryEXT(pending); } } catch { /* ignore */ } pending = null; open = false; },
  };
}
