import type { FixturePosterOptions } from '@/lib/fixtures';

export interface FixtureTemplateTheme {
  id: string;
  label: string;
  swatch: string;
}

export interface FixtureTemplateDimensions {
  width: number;
  height: number;
  dpi: number;
  aspectLabel: string;
  formatLabel: string;
  exportNote: string;
}

export interface FixtureTemplateRenderResult {
  canvas: HTMLCanvasElement;
  pages: HTMLCanvasElement[];
  missingAssets: number;
}

export type FixtureTemplateRenderer = (
  options: FixturePosterOptions,
  signal: AbortSignal,
) => Promise<FixtureTemplateRenderResult>;

export interface FixtureTemplateMeta {
  id: string;
  name: string;
  eyebrow: string;
  tagline: string;
  description: string;
  bestFor: string;
  fileSlug: string;
  /** Preview swatch / card visual styling for the studio template picker */
  previewBg: string;
  previewAccent: string;
  dimensions: FixtureTemplateDimensions;
  /** Maximum spotlight / featured matches supported (0 = all matches rendered uniformly) */
  maxFeatured: number;
  supportsCutouts: boolean;
  supportsLogo: boolean;
  supportsChannel: boolean;
  themes: FixtureTemplateTheme[];
  /** Lazy-loaded canvas renderer for this template */
  loadRenderer: () => Promise<FixtureTemplateRenderer>;
}
