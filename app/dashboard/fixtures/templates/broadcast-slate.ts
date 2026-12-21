import { fixtureStageCategory, fixtureTime, type FixtureMatch, type FixturePosterOptions } from '@/lib/fixtures';
import { paginateFixtureRows } from '@/lib/fixture-print';
import {
  drawContain,
  drawLines,
  drawTeamMark,
  drawText,
  drawTrackedText,
  fitText,
  loadCorePosterFonts,
  loadPosterAssets,
  type Ctx,
  type TextLayout,
} from './canvas-helpers';
import type { FixtureTemplateRenderResult } from './types';

// 4:5 Social Portrait (1080x1350 artboard rendered at 2x = 2160x2700 for razor-sharp social uploads)
const W = 1080;
const H = 1350;
const OUT_W = 2160;
const OUT_H = 2700;

interface SlatePalette {
  bgTop: string;
  bgBottom: string;
  accent: string;
  accentSoft: string;
  accentDim: string;
  cardBg: string;
  cardBorder: string;
  textMuted: string;
}

const PALETTES: Record<string, SlatePalette> = {
  gold: {
    bgTop: '#13161f',
    bgBottom: '#07090e',
    accent: '#eab64b',
    accentSoft: '#fae2a6',
    accentDim: 'rgba(234, 182, 75, 0.14)',
    cardBg: 'rgba(18, 22, 31, 0.88)',
    cardBorder: 'rgba(234, 182, 75, 0.34)',
    textMuted: '#9aa4b4',
  },
  crimson: {
    bgTop: '#190f15',
    bgBottom: '#08070a',
    accent: '#f43f5e',
    accentSoft: '#fecdd3',
    accentDim: 'rgba(244, 63, 94, 0.14)',
    cardBg: 'rgba(22, 16, 22, 0.88)',
    cardBorder: 'rgba(244, 63, 94, 0.36)',
    textMuted: '#a698a1',
  },
  emerald: {
    bgTop: '#0d1917',
    bgBottom: '#060a0a',
    accent: '#22c55e',
    accentSoft: '#bbf7d0',
    accentDim: 'rgba(34, 197, 94, 0.14)',
    cardBg: 'rgba(14, 24, 22, 0.88)',
    cardBorder: 'rgba(34, 197, 94, 0.34)',
    textMuted: '#92a8a0',
  },
};

type RowItem = {
  match: FixtureMatch;
  left: TextLayout;
  right: TextLayout;
  height: number;
};

function drawBackdrop(ctx: Ctx, p: SlatePalette) {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, p.bgTop);
  bg.addColorStop(1, p.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Radial spotlight glow behind header
  const glow = ctx.createRadialGradient(W * 0.5, 170, 20, W * 0.5, 170, 560);
  glow.addColorStop(0, p.accentDim);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 620);

  // Subtle architectural grid lines
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.032)';
  ctx.lineWidth = 1;
  for (let x = 54; x < W; x += 54) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 54; y < H; y += 54) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.restore();

  // Top accent rule
  const bar = ctx.createLinearGradient(0, 0, W, 0);
  bar.addColorStop(0, 'transparent');
  bar.addColorStop(0.25, p.accent);
  bar.addColorStop(0.75, p.accentSoft);
  bar.addColorStop(1, 'transparent');
  ctx.fillStyle = bar;
  ctx.fillRect(0, 0, W, 6);
}

function drawHeroCard(
  ctx: Ctx,
  match: FixtureMatch,
  assets: Map<string, ImageBitmap>,
  p: SlatePalette,
  y: number,
  h: number,
) {
  const x = 48;
  const w = W - 96;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 18);
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, 'rgba(255,255,255,0.05)');
  grad.addColorStop(0.5, p.cardBg);
  grad.addColorStop(1, p.accentDim);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = p.cardBorder;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Top pill strip
  const isPlayoff = fixtureStageCategory(match) === 'Playoffs';
  const badgeText = `${isPlayoff ? (match.stage?.trim() || 'MAIN EVENT') : match.lobby === 'LOBBY_A' ? 'MAIN BROADCAST' : 'FEATURED MATCH'} · BO${match.bestOf}`;
  const pillW = Math.min(w - 80, Math.max(296, badgeText.length * 13 + 64));
  ctx.save();
  ctx.fillStyle = p.accentDim;
  ctx.beginPath();
  ctx.roundRect(W / 2 - pillW / 2, y + 18, pillW, 32, 16);
  ctx.fill();
  ctx.strokeStyle = p.cardBorder;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
  drawTrackedText(ctx, badgeText, W / 2, y + 34, 11.5, 2.2, pillW - 28, false, p.accentSoft);

  // Teams
  const midY = y + h * 0.52;
  const logoSize = Math.min(112, h * 0.42);
  const sides: Array<{ team: FixtureMatch['teamA']; cx: number }> = [
    { team: match.teamA, cx: x + w * 0.23 },
    { team: match.teamB, cx: x + w * 0.77 },
  ];
  for (const side of sides) {
    drawTeamMark(ctx, assets, side.team, side.cx, midY - 22, logoSize, p.accent, '#10131c');
    const nameLayout = fitText(ctx, side.team?.name || 'To be decided', 300, 62, 30, 14);
    drawLines(ctx, nameLayout, side.cx, midY + logoSize * 0.5 + 24, 300, '#ffffff');
    drawText(ctx, side.team?.tag || 'TBD', side.cx, y + h - 24, 15, 160, false, p.textMuted);
  }

  // Center VS & time pill
  drawText(ctx, 'VS', W / 2, midY - 12, 46, 90, true, p.accent);
  ctx.save();
  ctx.fillStyle = p.accent;
  ctx.beginPath();
  ctx.roundRect(W / 2 - 82, midY + 26, 164, 42, 8);
  ctx.fill();
  ctx.restore();
  drawText(ctx, fixtureTime(match.scheduledTime), W / 2, midY + 47, 24, 144, true, '#0b0d12');
}

function drawMatchRow(
  ctx: Ctx,
  row: RowItem,
  assets: Map<string, ImageBitmap>,
  p: SlatePalette,
  y: number,
) {
  const x = 48;
  const w = W - 96;
  const h = row.height - 10;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fillStyle = p.cardBg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Left accent bar
  ctx.fillStyle = row.match.lobby === 'LOBBY_A' ? p.accent : 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.roundRect(x, y, 6, h, [12, 0, 0, 12]);
  ctx.fill();
  ctx.restore();

  const cy = y + h / 2;

  // Time column
  drawText(ctx, fixtureTime(row.match.scheduledTime), x + 78, cy - 8, 22, 120, true, p.accentSoft);
  drawText(ctx, `BO${row.match.bestOf}`, x + 78, cy + 14, 13, 100, false, p.textMuted);

  // Vertical divider
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(x + 150, y + 12, 1.5, h - 24);

  // Team A (logo + right-aligned name)
  const logoSize = Math.min(44, h - 18);
  drawTeamMark(ctx, assets, row.match.teamA, x + 190, cy, logoSize, p.accent, '#10131c');
  drawLines(ctx, row.left, x + 224, cy, 260, '#ffffff', 'left');

  // Center VS badge
  const vsX = x + 530;
  ctx.save();
  ctx.fillStyle = p.accentDim;
  ctx.beginPath();
  ctx.roundRect(vsX - 28, cy - 16, 56, 32, 6);
  ctx.fill();
  ctx.restore();
  drawText(ctx, 'VS', vsX, cy + 1, 19, 46, true, p.accent);

  // Team B (left-aligned name + logo on right)
  drawLines(ctx, row.right, x + w - 82, cy, 260, '#ffffff', 'right');
  drawTeamMark(ctx, assets, row.match.teamB, x + w - 42, cy, logoSize, p.accent, '#10131c');
}

export async function renderBroadcastSlatePoster(
  options: FixturePosterOptions,
  signal: AbortSignal,
): Promise<FixtureTemplateRenderResult> {
  await loadCorePosterFonts();
  signal.throwIfAborted();

  const allMainEvents = options.remaining.length === 0 && options.featured.length > 0 &&
    options.featured.every(match => fixtureStageCategory(match) === 'Playoffs');
  const featured = allMainEvents ? options.featured : options.featured.slice(0, 1);
  const remaining = allMainEvents ? [] : [...options.featured.slice(1), ...options.remaining];
  const allMatches = [...featured, ...remaining];

  const urls = [
    ...new Set(
      [
        options.logo,
        ...allMatches.flatMap(match => [match.teamA?.logo, match.teamB?.logo]),
      ].filter((url): url is string => Boolean(url)),
    ),
  ];
  const { assets, missing } = await loadPosterAssets(urls, signal);

  try {
    const p = PALETTES[options.theme] || PALETTES.gold;
    const measure = document.createElement('canvas').getContext('2d')!;
    const rows: RowItem[] = remaining.map(match => {
      const left = fitText(measure, match.teamA?.name || 'To be decided', 260, 56, 25, 13);
      const right = fitText(measure, match.teamB?.name || 'To be decided', 260, 56, 25, 13);
      return {
        match,
        left,
        right,
        height: Math.max(82, Math.max(left.lines.length * left.leading, right.lines.length * right.leading) + 34),
      };
    });

    const hasHero = featured.length > 0;
    const heroY = 276;
    const heroH = hasHero ? 270 : 0;
    const firstRowsY = hasHero ? heroY + heroH + 54 : 292;
    const footerTop = H - 122;

    type PageSpec = { heroMatches: FixtureMatch[]; items: RowItem[] };
    let pageSpecs: PageSpec[];
    if (allMainEvents) {
      pageSpecs = [];
      for (let i = 0; i < featured.length; i += 2) {
        pageSpecs.push({ heroMatches: featured.slice(i, i + 2), items: [] });
      }
    } else {
      const pageRows = paginateFixtureRows(rows, Math.max(0, footerTop - firstRowsY), footerTop - 292);
      pageSpecs = pageRows.map((items, idx) => ({
        heroMatches: idx === 0 ? featured : [],
        items,
      }));
    }

    const dateObj = new Date(`${options.date}T12:00:00Z`);
    const dateLabel = dateObj.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Africa/Accra',
    });

    const season = options.seasonName.trim();
    const eventTitle =
      season && !options.tournamentName.toLowerCase().includes(season.toLowerCase())
        ? `${options.tournamentName} · ${season}`
        : options.tournamentName;

    const pages = pageSpecs.map(({ heroMatches, items }, pageIndex) => {
      signal.throwIfAborted();
      const canvas = document.createElement('canvas');
      canvas.width = OUT_W;
      canvas.height = OUT_H;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas rendering is unavailable.');
      ctx.scale(OUT_W / W, OUT_H / H);
      ctx.imageSmoothingQuality = 'high';

      drawBackdrop(ctx, p);

      // Header bar: Logo on left, Date & Stage pill on right
      const logo = assets.get(options.logo);
      if (logo) {
        drawContain(ctx, logo, 48, 34, 112, 92);
      } else {
        drawText(ctx, 'BOTSVILLE', 110, 80, 26, 130, true, p.accent);
      }

      // Date pill top-right
      ctx.save();
      ctx.fillStyle = p.cardBg;
      ctx.beginPath();
      ctx.roundRect(W - 350, 48, 302, 46, 10);
      ctx.fill();
      ctx.strokeStyle = p.cardBorder;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
      drawText(ctx, dateLabel, W - 199, 71, 20, 274, false, '#ffffff');

      // Event eyebrow + main headline
      drawTrackedText(ctx, eventTitle, W / 2, 148, 16, 4.5, W - 120, false, p.accentSoft);
      ctx.save();
      ctx.font = '84px BotsvilleDisplay, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const titleText = allMainEvents
        ? pageIndex
          ? 'PLAYOFF MAIN EVENTS'
          : 'PLAYOFFS MATCHDAY'
        : pageIndex
          ? 'MORE FIXTURES'
          : 'MATCHDAY SCHEDULE';
      ctx.fillText(titleText, W / 2, 212, W - 110);
      ctx.restore();

      // Subtle divider under headline
      ctx.fillStyle = p.cardBorder;
      ctx.fillRect(W / 2 - 140, 254, 280, 2);

      // Main Event / Spotlight hero cards
      if (heroMatches.length > 0) {
        if (allMainEvents) {
          const gap = 36;
          const availH = footerTop - 294;
          const cardH = heroMatches.length === 1 ? 470 : Math.min(390, (availH - gap) / 2);
          const totalH = heroMatches.length * cardH + (heroMatches.length - 1) * gap;
          const startY = 286 + Math.max(0, (availH - totalH) / 2);
          heroMatches.forEach((match, idx) => drawHeroCard(ctx, match, assets, p, startY + idx * (cardH + gap), cardH));
        } else if (pageIndex === 0 && heroMatches[0]) {
          drawHeroCard(ctx, heroMatches[0], assets, p, heroY, heroH);
        }
      }

      // Match rows (never shown on all-main-event playoff days)
      let y = pageIndex === 0 ? firstRowsY : 292;
      if (items.length) {
        if (pageIndex === 0 && hasHero) {
          drawTrackedText(ctx, options.remainingLabel || 'MORE FIXTURES', W / 2, y - 24, 13, 4, 460, false, p.textMuted);
        }
        const remainingSpace = Math.max(0, footerTop - y - items.reduce((sum, r) => sum + r.height, 0));
        const extra = Math.min(26, remainingSpace / items.length);
        for (const row of items) {
          drawMatchRow(ctx, { ...row, height: row.height + extra }, assets, p, y);
          y += row.height + extra;
        }
      }

      // Footer bar
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.035)';
      ctx.fillRect(48, footerTop + 14, W - 96, 68);
      ctx.strokeStyle = 'rgba(255,255,255,0.09)';
      ctx.lineWidth = 1;
      ctx.strokeRect(48, footerTop + 14, W - 96, 68);
      ctx.restore();

      const channel = options.channel.trim();
      drawText(ctx, options.groupLabel.toUpperCase(), 76, footerTop + 48, 22, 280, true, p.accentSoft, 'left');
      drawText(
        ctx,
        channel ? `LIVE ON ${channel}` : 'BOTSVILLE ESPORTS',
        W / 2,
        footerTop + 48,
        22,
        360,
        true,
        '#ffffff',
        'center',
      );
      drawText(
        ctx,
        pageSpecs.length > 1 ? `ALL TIMES GMT · ${pageIndex + 1}/${pageSpecs.length}` : 'ALL TIMES GMT',
        W - 76,
        footerTop + 48,
        17,
        240,
        false,
        p.textMuted,
        'right',
      );

      return canvas;
    });

    return { canvas: pages[0], pages, missingAssets: missing };
  } finally {
    assets.forEach(image => image.close());
  }
}
