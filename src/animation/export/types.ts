export type ExportFile = { path: string; content: string | Uint8Array; mime?: string };
export type ExportNote = { level: 'info' | 'warning' | 'error'; message: string };
export type ExportFormat = 'vanilla' | 'html' | 'react' | 'css' | 'integration' | 'json';
export type ExportOptions = {
  /** 'full' keeps the readable runtime; 'min' strips comments and indentation. */
  runtime: 'full' | 'min';
  /** Export only these animations instead of the whole project. */
  only?: string[];
  /** Initialise automatically when the page is ready. */
  autoInit: boolean;
  /** Include the Playwright-free ZIP extras: README and assets. */
  readme: boolean;
};
export const DEFAULT_EXPORT_OPTIONS: ExportOptions = { runtime: 'min', autoInit: true, readme: true };
