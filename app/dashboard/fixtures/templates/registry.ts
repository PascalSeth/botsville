import { FIXTURE_A4 } from '@/lib/fixture-print';
import type { FixtureTemplateMeta } from './types';

export const DEFAULT_TEMPLATE_ID = 'arena-a4';

/**
 * Central registry for Matchday Studio graphic templates.
 * Add new custom templates here — FixturesWorkspace automatically adapts
 * themes, spotlight limits, player cutouts, preview labels, and PNG export.
 */
export const FIXTURE_TEMPLATES: FixtureTemplateMeta[] = [
  {
    id: 'arena-a4',
    name: 'Matchday Arena',
    eyebrow: 'A4 / PRINT & FLYER',
    tagline: 'Built for the big stage.',
    description: 'Torn paper backdrop, spotlight matchups with player cutouts, and full schedule rows.',
    bestFor: 'Main broadcast nights, playoff days & printable A4 match flyers',
    fileSlug: 'arena-a4',
    previewBg: "linear-gradient(135deg, #1b1015 0%, #3d0c14 55%, #0e0e13 100%), url('/fixtures/a4-arena-paper.webp') center 37% / cover",
    previewAccent: '#ff1427',
    dimensions: {
      width: FIXTURE_A4.width,
      height: FIXTURE_A4.height,
      dpi: FIXTURE_A4.dpi,
      aspectLabel: 'A4 Portrait',
      formatLabel: '210 × 297 mm · 300 DPI',
      exportNote: '210 × 297 mm · A4 portrait. Ready to share or print at 300 DPI.',
    },
    maxFeatured: 2,
    supportsCutouts: true,
    supportsLogo: true,
    supportsChannel: true,
    themes: [
      { id: 'red', label: 'Matchday red', swatch: '#ef263d' },
      { id: 'gold', label: 'Botsville gold', swatch: '#eab64b' },
    ],
    loadRenderer: async () => (await import('./arena-a4')).renderArenaA4Poster,
  },
  {
    id: 'playoff-clash-16x9',
    name: 'Playoff Clash',
    eyebrow: '16:9 / PLAYOFFS BROADCAST',
    tagline: '4-player widescreen playoff banner.',
    description: 'Botsville broadcast layout with gold & crimson slashes, 4 overlapping player cutouts with MLBB role plates, interlocking match cards, and a gold day centerpiece.',
    bestFor: 'Playoff matchdays, YouTube/Twitch thumbnails & widescreen tournament graphics',
    fileSlug: 'playoff-clash-16x9',
    previewBg: 'linear-gradient(115deg, #d9960a 0%, #0d111a 26%, #111622 74%, #bd1125 100%)',
    previewAccent: '#e8a000',
    dimensions: {
      width: 2560,
      height: 1440,
      dpi: 300,
      aspectLabel: '16:9 Broadcast',
      formatLabel: '2560 × 1440 · 16:9 QHD',
      exportNote: '2560 × 1440 px · 16:9 broadcast landscape (stream, YouTube & X ready).',
    },
    maxFeatured: 2,
    supportsCutouts: true,
    supportsLogo: true,
    supportsChannel: true,
    themes: [
      { id: 'botsville-obsidian', label: 'Botsville obsidian', swatch: '#e8a000' },
      { id: 'botsville-ivory', label: 'Botsville ivory', swatch: '#d6cfc0' },
      { id: 'botsville-ragnarok', label: 'Ragnarok violet', swatch: '#7c3aed' },
    ],
    loadRenderer: async () => (await import('./playoff-clash-16x9')).renderPlayoffClash16x9,
  },
  {
    id: 'broadcast-slate',
    name: 'Broadcast Slate',
    eyebrow: '4:5 / SOCIAL FEED',
    tagline: 'Crisp esports schedule card.',
    description: 'Clean dark grid with a featured hero card, team logos on every row, and social-ready 4:5 framing.',
    bestFor: 'Instagram, X & Discord matchday posts with fast logo-first clarity',
    fileSlug: 'slate-4x5',
    previewBg: 'linear-gradient(145deg, #151a26 0%, #0a0d14 65%, #1d170b 100%)',
    previewAccent: '#eab64b',
    dimensions: {
      width: 2160,
      height: 2700,
      dpi: 300,
      aspectLabel: '4:5 Social',
      formatLabel: '2160 × 2700 · 4:5',
      exportNote: '2160 × 2700 px · 4:5 portrait (Instagram, X & Discord feed ready).',
    },
    maxFeatured: 1,
    supportsCutouts: false,
    supportsLogo: true,
    supportsChannel: true,
    themes: [
      { id: 'gold', label: 'Obsidian gold', swatch: '#eab64b' },
      { id: 'crimson', label: 'Arena crimson', swatch: '#f43f5e' },
      { id: 'emerald', label: 'Emerald lobby', swatch: '#22c55e' },
    ],
    loadRenderer: async () => (await import('./broadcast-slate')).renderBroadcastSlatePoster,
  },
];

export function getFixtureTemplate(id?: string): FixtureTemplateMeta {
  return FIXTURE_TEMPLATES.find(template => template.id === id) ?? FIXTURE_TEMPLATES[0];
}
