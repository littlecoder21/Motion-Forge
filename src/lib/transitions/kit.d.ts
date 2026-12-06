export type TxEase = { t: string; os: number; z: number; b: [number, number, number, number] };
export type TxEnv = { t: 'none' | 'bell' | 'rise' | 'fall'; pk: number; pw: number };
/** A number, a toggle (0 | 1), a hex colour, a point, a gradient (up to 4 [position, #hex] stops) or a curve (up to 4 [x, y] points). */
export type TxParamValue = number | string | [number, number] | [number, string][] | [number, number][];
export type TxLayer = {
  id: string; m: string; name: string; on: boolean; str: number; tgt: 'both' | 'out' | 'in' | 'result'; o: number; n: number; bl: string;
  win: [number, number]; shape: TxEase; rev: boolean; env: TxEnv; hd?: number; rp?: number; pp?: 0 | 1; mk: { inv: number; off: number; cont: number } | null; p: Record<string, TxParamValue>;
};
export type TxDir = { m: 'auto' | 'left' | 'right' | 'up' | 'down' | 'custom'; ang: number; nav: 'mirror' | 'same' };
export type TxQuality = 'auto' | 'performance' | 'balanced' | 'high';

/** One keyframe: time t is the transition's progress (0..1); e eases the segment that starts at this key; h holds the value until the next key. */
export type TxKey = { t: number; v: number | [number, number] | string; e?: TxEase; h?: 1 };
/** Keyframes of one parameter. k is a module parameter key, or '@str' | '@o' | '@n' | '@w0' | '@w1' | '@moff' | '@mcont' for layer fields. */
export type TxTrack = { l: string; k: string; keys: TxKey[]; loop: 'none' | 'loop' | 'pingpong'; rev: 0 | 1; dl: number; sp: number };
/** Editor-only layer data: lock, colour tag (hue 0..360), group id, and the layer's node position in Graph mode (gx, gy). */
export type TxLayerMeta = { lock?: 1; hue?: number; grp?: string; gx?: number; gy?: number };
/** A folder of layers. str, w0, w1 and env make it a sub-timeline: its layers' strength is scaled, their windows are squeezed into [w0, w1], and env shapes the group's intensity over that range. */
export type TxGroup = { id: string; name: string; fold?: 1; str?: number; w0?: number; w1?: number; env?: 'bell' | 'rise' | 'fall' };
export type TxMarker = { t: number; name: string };
/** Studio-only data stored beside the transition. Exports use the tracks; the rest is editor state that survives save and load. */
export type TxStudio = { v: 1; tracks: TxTrack[]; meta: Record<string, TxLayerMeta>; groups: TxGroup[]; markers: TxMarker[] };

export type TxConfig = {
  v: 1; on: boolean; preset: string; name: string; duration: number; ease: TxEase; dir: TxDir; seed: number; edge: 'clamp' | 'mirror';
  quality: TxQuality; text: 'fade' | 'rise' | 'cut'; layers: TxLayer[]; studio?: TxStudio;
};
/** `when` (editor only) shows a control only while another parameter matches: [key, 'in', values] or [key, '<' | '>' | '=', number]. */
export type TxParamWhen = [string, 'in', number[]] | [string, '<' | '>' | '=', number];
export type TxParam = { k: string; t: 'f' | 'b' | 's' | 'pt' | 'c' | 'gr' | 'cv'; label?: string; def: number | string | [number, number]; min?: number; max?: number; step?: number; u?: string; adv?: boolean; when?: TxParamWhen; opts?: [number, string?][] };
/** kind `chan` moves each colour channel independently; `perf` (editor only) is a rough cost class shown beside the effect. */
export type TxModule = { id: string; kind: 'distort' | 'chroma' | 'chan' | 'blur' | 'reveal' | 'color'; cat?: string; name?: string; desc?: string; perf?: 'light' | 'medium' | 'heavy'; deps: string[]; p: TxParam[]; glsl: string };
export type TxHandle = { key: string; state: 'loading' | 'ready' | 'error'; tex: WebGLTexture; w: number; h: number; used: number; pin: number; snap?: boolean };
export type TxSlide = { image?: string; color?: string; accent?: string; focal?: string };
export type TxFrame = { cfg: TxConfig; a: TxHandle; b: TxHandle; fa?: [number, number]; fb?: [number, number]; p: number; dir: [number, number]; ds: number };
export type TxRenderer = {
  gl: WebGLRenderingContext; canvas: HTMLCanvasElement; error: string; scale: number; q: { oct: number; taps: number; dpr: number; max: number }; quality: string;
  image(s: TxSlide): TxHandle; draw(f: TxFrame): boolean; snapshot(): TxHandle | null; resize(w: number, h: number, dpr: number, scale?: number): boolean;
  prime(cfg: TxConfig): boolean; dispose(): void; source(cfg: TxConfig): string;
};
export type TxControllerOptions = {
  doc: Document; win?: Window; count(): number; slide(k: number): TxSlide | undefined; card(k: number): HTMLElement | null; axis?(): number; center?(): number; size?(): [number, number]; wake?(): void;
};
export type TxState = { live: boolean; host: number; other: number; p?: number };
export type TxController = {
  configure(raw: unknown): void; frame(pos: number, moveDir: number, dragging: boolean): TxState; warm(center: number): void; end(): void; destroy(): void; release(): void;
  state: TxState; on(): boolean; busy(): boolean; duration(): number; ease(x: number): number; config(): TxConfig | null; error(): string;
};
export type TxKit = {
  version: number; MODS: Record<string, TxModule>; MAXL: number; CURVE_IDS: string[]; MONO: Set<string>; BLENDS: string[]; QUALITY: Record<string, unknown>;
  makeCurve(e: TxEase): (x: number) => number; layerTime(l: Pick<TxLayer, 'win' | 'hd' | 'rp' | 'pp' | 'rev'>, p: number): number; normalize(raw: unknown): TxConfig | null; normEase(raw: unknown, mono: boolean, def: string): TxEase;
  newLayer(id: string, over?: Partial<TxLayer>): TxLayer | null; prepare(cfg: TxConfig): unknown; dirOf(cfg: TxConfig, axis: number, sign: number): { dir: [number, number]; ds: number };
  buildShader(prep: unknown, q: unknown): string; createRenderer(canvas: HTMLCanvasElement, o?: { quality?: string; keep?: boolean; gl1?: boolean; onReady?: (h: TxHandle) => void; maxImages?: number }): TxRenderer | null;
  controller(o: TxControllerOptions): TxController; lint(cfg: TxConfig, doc?: Document, gl1?: boolean): { ok: boolean; error: string; source: string };
  autoQuality(win?: Window): string; focalOf(s: TxSlide): [number, number]; hexRgb(h: string): [number, number, number];
};
declare const mfTxFactory: (mods: Record<string, TxModule>, helpers: Record<string, string>) => TxKit;
export default mfTxFactory;
