import type { Layout, Motion } from '../model';

export type ExportKind = 'React' | 'Runtime' | 'JS' | 'HTML' | 'CSS' | 'JSON';
export type TierOverride = 'auto' | 'lite-max' | 'full';
export type ExportOptions = {
  ratio?: string;
  /** Advanced: force a runtime. `auto` picks the lightest runtime that is faithful to the project. */
  tier?: TierOverride;
  /** Strip comments, blank lines and indentation from generated JavaScript. Readable output is the default. */
  minify?: boolean;
};

export type RuntimeTier = 1 | 2 | 3 | 4 | 5;
export type Level = 'error' | 'warn' | 'info';
export type Notice = { level: Level; code: string; message: string };

/** What the project actually exercises, derived from the configuration only. */
export type FeatureReport = {
  engine: 'legacy' | 'motion-engine';
  layouts: Layout[];
  motions: Motion[];
  paged: boolean;
  nonPaged: boolean;
  vertical: boolean;
  /** Human-readable names of the capabilities in use. */
  used: string[];
  /** Reasons the lightweight runtime cannot reproduce the preview for this project. Empty = lightweight is possible. */
  blockers: { tier: 4 | 5; reason: string }[];
  /** Individual facts the diagnostics and the tier selector read. */
  facts: {
    pointer: boolean; mouse: boolean; touch: boolean; wheel: boolean; wheelScroll: boolean; wheelSwipe: boolean; keyboard: boolean; autoplay: boolean; loop: boolean;
    spring: boolean; momentum: boolean; stagger: boolean; progress: boolean; thumbs: boolean; dots: boolean; fraction: boolean; arrows: boolean; responsive: boolean;
    images: boolean; slides: number; threeD: boolean; blur: boolean; clip: boolean; cssOnlyMotion: boolean; noOvershoot: boolean; allPaged: boolean;
  };
};

export type ExportPlan = {
  tier: RuntimeTier;
  tierName: string;
  runtime: 'lite' | 'full';
  reasons: string[];
  flags: Record<string, boolean>;
  features: FeatureReport;
  overridden: boolean;
};

export type SizeReport = { html: number; css: number; js: number; data: number; total: number; gzip: number; fullEngine: number; jsonProject: number };

export type Diagnostics = {
  tier: RuntimeTier;
  tierName: string;
  runtime: 'lite' | 'full';
  reasons: string[];
  included: string[];
  omitted: string[];
  dependencies: string[];
  sizes: SizeReport;
  runtimeFacts: string[];
  compatibility: string[];
  accessibility: { label: string; status: 'ok' | 'warn' | 'info' }[];
  performance: string[];
  notices: Notice[];
};

export type ExportFile = { name: string; mime: string; label: string; code: string };
export type ExportBundle = {
  plan: ExportPlan;
  diagnostics: Diagnostics;
  files: Record<ExportKind, ExportFile>;
  embedJs: ExportFile;
  readme: ExportFile;
  /** The project as exported (validated, normalised, unsafe links removed). */
  project: import('../model').Project;
};
