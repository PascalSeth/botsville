import { DEFAULT_PORTRAIT_ADJUST, fixtureStageCategory, fixtureTime, type FixtureMatch, type FixturePosterOptions } from '@/lib/fixtures';
import { FIXTURE_A4, paginateFixtureRows } from '@/lib/fixture-print';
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

// All positions are in a 1200-unit A4 artboard; previews and downloads share these pixels.
const W = 1200;
const H = W * 297 / 210;
const BACKDROP = '/fixtures/a4-arena-paper.webp';
const MLBB = '/fixtures/mlbb-mark-white.png';

type Palette = { bright: string; dark: string; light: string };
type Row = { match: FixtureMatch; left: TextLayout; right: TextLayout; height: number };

function angled(ctx: Ctx, x: number, y: number, w: number, h: number, cut = 24) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w - cut, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
}

function framePath(ctx: Ctx, x: number, y: number, w: number, h: number, cut = 24) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w - cut, y);
  ctx.lineTo(x + w, y + cut);
  ctx.lineTo(x + w, y + h - cut);
  ctx.lineTo(x + w - cut, y + h);
  ctx.lineTo(x + cut, y + h);
  ctx.lineTo(x, y + h - cut);
  ctx.lineTo(x, y + cut);
  ctx.closePath();
}

function ribbon(ctx: Ctx, p: Palette, x: number, y: number, w: number, h: number, silver = false) {
  ctx.save();
  angled(ctx, x, y, w, h, Math.min(28, h * 0.4));
  const fill = ctx.createLinearGradient(x, y, x, y + h);
  fill.addColorStop(0, silver ? '#fff' : p.bright);
  fill.addColorStop(0.16, silver ? '#c7c7c9' : p.dark);
  fill.addColorStop(0.68, silver ? '#e6e6e5' : p.dark);
  fill.addColorStop(1, silver ? '#aaaeb1' : p.bright);
  ctx.fillStyle = fill;
  ctx.shadowColor = silver ? '#ffffff55' : p.bright;
  ctx.shadowBlur = 9;
  ctx.fill();
  ctx.shadowBlur = 0;
  const edge = ctx.createLinearGradient(x, y, x + w, y + h);
  edge.addColorStop(0, silver ? '#fff' : p.bright);
  edge.addColorStop(0.38, '#fff5ed');
  edge.addColorStop(0.62, silver ? '#fff' : p.bright);
  edge.addColorStop(1, p.dark);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();
}

function brush(ctx: Ctx, p: Palette, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + 24, y + 3);
  for (let i = 0; i <= 24; i++) ctx.lineTo(x + w * i / 24, y + Math.sin(i * 7.3) * 3 + (i % 4) * 2);
  ctx.lineTo(x + w - 24, y + h - 5);
  for (let i = 24; i >= 0; i--) ctx.lineTo(x + w * i / 24, y + h + Math.cos(i * 6.4) * 3 - (i % 3) * 2);
  ctx.closePath();
  const fill = ctx.createLinearGradient(x, y, x, y + h);
  fill.addColorStop(0, p.dark);
  fill.addColorStop(0.45, p.bright);
  fill.addColorStop(0.85, p.dark);
  fill.addColorStop(1, p.bright);
  ctx.fillStyle = fill;
  ctx.shadowColor = p.bright;
  ctx.shadowBlur = 10;
  ctx.fill();
  ctx.restore();
}

function headline() {
  const canvas = document.createElement('canvas');
  canvas.width = 2100;
  canvas.height = 420;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(2, 2);
  ctx.translate(525, 0);
  ctx.transform(1, 0, -0.13, 1, 0, 0);
  ctx.font = '172px BotsvilleDisplay';
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.scale(950 / ctx.measureText('MATCHDAY').width, 1);
  ctx.fillText('MATCHDAY', 16, 0);
  // Deterministic chips in the lettering, rendered at print resolution, not over the background.
  ctx.resetTransform();
  ctx.globalCompositeOperation = 'destination-out';
  let seed = 1963;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 3300; i++) {
    const x = rand() * canvas.width;
    const y = rand() * canvas.height;
    const r = 0.7 + rand() * 3.6;
    ctx.beginPath();
    ctx.moveTo(x - r, y);
    ctx.lineTo(x, y - r * 1.7);
    ctx.lineTo(x + r * 1.3, y - r * 0.2);
    ctx.lineTo(x + r * 0.5, y + r);
    ctx.closePath();
    ctx.fill();
  }
  return canvas;
}

function vs(ctx: Ctx, p: Palette, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.shadowBlur = 26;
  ctx.shadowColor = p.bright;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(45, -78);
  ctx.lineTo(-12, -9);
  ctx.lineTo(10, -13);
  ctx.lineTo(-40, 76);
  ctx.lineTo(23, 4);
  ctx.lineTo(5, 8);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 16;
  ctx.translate(-3, 0);
  ctx.rotate(-0.13);
  drawText(ctx, 'VS', 0, 0, 81, 105, true);
  ctx.restore();
}

function featuredMatch(
  ctx: Ctx,
  match: FixtureMatch,
  options: FixturePosterOptions,
  assets: Map<string, ImageBitmap>,
  p: Palette,
  y: number,
  h: number,
) {
  const bottom = y + h;
  ctx.save();
  framePath(ctx, 14, y, W - 28, h, 25);
  const fill = ctx.createLinearGradient(0, y, W, bottom);
  fill.addColorStop(0, '#4c080c44');
  fill.addColorStop(0.4, '#05050699');
  fill.addColorStop(1, '#58090c44');
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = p.bright;
  ctx.lineWidth = 7;
  ctx.shadowColor = p.bright;
  ctx.shadowBlur = 14;
  ctx.stroke();
  ctx.shadowBlur = 0;
  const edge = ctx.createLinearGradient(0, y, W, bottom);
  edge.addColorStop(0, p.bright);
  edge.addColorStop(0.34, '#fff');
  edge.addColorStop(0.68, '#ffe7e0');
  edge.addColorStop(1, p.bright);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();

  for (const [i, team] of [match.teamA, match.teamB].entries()) {
    const portrait = team && options.portraits[team.id] ? assets.get(options.portraits[team.id]) : undefined;
    const adj = (team ? options.portraitAdjust?.[team.id] : undefined) ?? DEFAULT_PORTRAIT_ADJUST;
    ctx.save();
    // Clip cleanly at the bottom of the spotlight card while allowing upward headroom for manual height/lift adjustments
    ctx.beginPath();
    ctx.rect(i === 0 ? 0 : 894, Math.max(0, y - 160), 306, h + 160);
    ctx.clip();
    if (portrait) {
      const boxX = i === 0 ? -8 : 894;
      const boxY = y - 108;
      const boxW = 314;
      const boxH = h + 108;
      const baseScale = Math.min(boxW / portrait.width, boxH / portrait.height);
      const scale = baseScale * adj.scale;
      const dw = portrait.width * scale;
      const dh = portrait.height * scale;
      const dx = boxX + (boxW - dw) / 2 + (adj.offsetX / 100) * boxW;
      const dy = boxY + boxH - dh - (adj.offsetY / 100) * boxH;
      ctx.shadowColor = '#0009';
      ctx.shadowBlur = 13;
      ctx.drawImage(portrait, dx, dy, dw, dh);
    } else {
      ctx.globalAlpha = 0.16;
      drawTeamMark(ctx, assets, team, i === 0 ? 143 : 1057, y + h * 0.5, 238, p.light);
    }
    ctx.restore();
  }

  const centerY = y + h * 0.52;
  const logoSize = Math.min(122, h * 0.37);
  const nameY = y + h * 0.6;
  for (const [i, team] of [match.teamA, match.teamB].entries()) {
    const x = i === 0 ? 415 : 785;
    drawTeamMark(ctx, assets, team, x, y + (h > 320 ? h * 0.35 : 14 + logoSize / 2), logoSize, p.light);
    drawLines(ctx, fitText(ctx, team?.name || 'To be decided', 202, h * 0.29, h > 320 ? 43 : 38), x, nameY, 202);
    ribbon(ctx, p, x - 69, bottom - 56, 138, 35);
    drawText(ctx, team?.tag || 'TBD', x, bottom - 38, 28, 106, true);
  }

  vs(ctx, p, 600, centerY);
  const isPlayoff = fixtureStageCategory(match) === 'Playoffs';
  const assignment = isPlayoff
    ? (match.stage?.trim() || 'MAIN EVENT')
    : match.lobby === 'LOBBY_A'
      ? 'LIVE BROADCAST'
      : match.lobby === 'LOBBY_B'
        ? 'SELF-HOSTED'
        : 'FEATURED MATCH';
  drawText(ctx, `${assignment} · BO${match.bestOf}`, 600, y + 21, 13, 360, false, isPlayoff ? p.light : '#d0c6c7');
  ribbon(ctx, p, 473, bottom - 42, 254, 60);
  drawText(ctx, fixtureTime(match.scheduledTime), 600, bottom - 12, 46, 217, true);
}

function fixtureRow(ctx: Ctx, row: Row, p: Palette, y: number) {
  const h = row.height - 7;
  ctx.save();
  angled(ctx, 13, y, 1174, h, 22);
  ctx.fillStyle = '#060709aa';
  ctx.fill();
  const stroke = ctx.createLinearGradient(0, y, W, y + h);
  stroke.addColorStop(0, p.bright);
  stroke.addColorStop(0.4, '#e6e1df');
  stroke.addColorStop(1, '#bbb8b9');
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ribbon(ctx, p, 13, y, 220, h);
  drawText(ctx, fixtureTime(row.match.scheduledTime), 121, y + h / 2, 35, 178, true);
  ribbon(ctx, p, 636, y + 1, 125, h - 2, true);
  drawText(ctx, 'VS', 699, y + h / 2, 36, 70, true, '#090909');
  drawLines(ctx, row.left, 432, y + h / 2, 382);
  drawLines(ctx, row.right, 969, y + h / 2, 385);
  ctx.restore();
}

function icon(ctx: Ctx, kind: 'date' | 'stage' | 'group', x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1.7, 1.7);
  ctx.strokeStyle = '#fff';
  ctx.fillStyle = '#fff';
  ctx.lineWidth = 2;
  if (kind === 'date') {
    ctx.strokeRect(-10, -9, 20, 19);
    ctx.beginPath();
    ctx.moveTo(-10, -3);
    ctx.lineTo(10, -3);
    ctx.moveTo(-5, -13);
    ctx.lineTo(-5, -6);
    ctx.moveTo(5, -13);
    ctx.lineTo(5, -6);
    ctx.stroke();
    for (let i = 0; i < 6; i++) ctx.fillRect(-6 + (i % 3) * 5, 1 + Math.floor(i / 3) * 5, 2, 2);
  } else if (kind === 'group') {
    ctx.beginPath();
    ctx.moveTo(0, 13);
    ctx.bezierCurveTo(-18, -6, -6, -15, 0, -12);
    ctx.bezierCurveTo(6, -15, 18, -6, 0, 13);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -4, 3, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    for (const [a, b, r] of [[0, -7, 4], [-9, -5, 3], [9, -5, 3]]) {
      ctx.beginPath();
      ctx.arc(a, b, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(0, 7, 7, 7, 0, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-10, 7, 5, 6, 0, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(10, 7, 5, 6, 0, Math.PI, 0);
    ctx.fill();
  }
  ctx.restore();
}

function footer(ctx: Ctx, options: FixturePosterOptions, p: Palette, page: number, count: number) {
  const date = new Date(`${options.date}T12:00:00Z`);
  const day = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Accra' });
  const matches = [...options.featured, ...options.remaining];
  const stage = matches.every(match => match.bracketType === 'GROUP_STAGE' || /^group\s/i.test(match.stage || ''))
    ? 'GROUP STAGE'
    : matches.every(match => match.stage && match.stage === matches[0].stage)
      ? matches[0].stage!
      : 'MATCHDAY';
  const chips: [number, number, 'date' | 'stage' | 'group', string][] = [
    [80, 300, 'date', day],
    [400, 400, 'stage', stage],
    [820, 300, 'group', options.groupLabel],
  ];
  for (const [x, w, kind, label] of chips) {
    ctx.save();
    angled(ctx, x, 1410, w, 77, 30);
    ctx.fillStyle = '#0a0a0beb';
    ctx.fill();
    const edge = ctx.createLinearGradient(x, 1410, x, 1487);
    edge.addColorStop(0, '#eee');
    edge.addColorStop(0.3, '#777');
    edge.addColorStop(1, p.bright);
    ctx.strokeStyle = edge;
    ctx.lineWidth = 2;
    ctx.shadowColor = p.bright;
    ctx.shadowBlur = 6;
    ctx.stroke();
    ctx.restore();
    icon(ctx, kind, x + 58, 1448);
    drawText(ctx, label, x + w / 2 + 28, 1450, 34, w - 115, true);
    if (kind === 'date') drawText(ctx, String(date.getUTCFullYear()), x + w / 2 + 28, 1426, 10, 100, false, '#c8babe');
  }

  const channel = options.channel.trim();
  ribbon(ctx, p, 35, 1532, 1130, 106);
  brush(ctx, p, 570, 1538, 580, 92);
  ctx.save();
  angled(ctx, 40, 1537, 530, 96, 35);
  ctx.fillStyle = '#08090bf5';
  ctx.fill();
  ctx.restore();
  drawText(ctx, channel ? 'CATCH US LIVE ON' : 'EVERY MATCH MATTERS', 304, 1585, channel ? 49 : 41, 450, true);
  if (channel) {
    ctx.save();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.roundRect(600, 1562, 64, 46, 12);
    ctx.fill();
    ctx.fillStyle = p.bright;
    ctx.beginPath();
    ctx.moveTo(625, 1573);
    ctx.lineTo(644, 1585);
    ctx.lineTo(625, 1597);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  drawText(ctx, channel || 'BOTSVILLE', channel ? 898 : 860, 1585, 54, channel ? 405 : 500, true);
  drawTrackedText(ctx, `ALL TIMES GMT${count > 1 ? `    /    ${page + 1} OF ${count}` : ''}`, 600, 1660, 9, 2.5, 900);
}

export async function renderArenaA4Poster(
  options: FixturePosterOptions,
  signal: AbortSignal,
): Promise<FixtureTemplateRenderResult> {
  await loadCorePosterFonts();
  signal.throwIfAborted();

  const allMainEvents = options.remaining.length === 0 && options.featured.length > 0 &&
    options.featured.every(match => fixtureStageCategory(match) === 'Playoffs');
  const featured = allMainEvents ? options.featured : options.featured.slice(0, 2);
  const remaining = allMainEvents ? [] : [...options.featured.slice(2), ...options.remaining];
  const urls = [
    ...new Set(
      [
        BACKDROP,
        MLBB,
        options.logo,
        ...featured.flatMap(match => [match.teamA?.logo, match.teamB?.logo]),
        ...Object.values(options.portraits),
      ].filter((url): url is string => Boolean(url)),
    ),
  ];
  const { assets, missing } = await loadPosterAssets(urls, signal);
  try {
    if (!assets.has(BACKDROP)) throw new Error('The flyer background could not load. Retry the preview.');
    const measure = document.createElement('canvas').getContext('2d')!;
    const rows: Row[] = remaining.map(match => {
      const left = fitText(measure, match.teamA?.name || 'To be decided', 382, 90, 34);
      const right = fitText(measure, match.teamB?.name || 'To be decided', 385, 90, 34);
      return {
        match,
        left,
        right,
        height: Math.max(62, Math.max(left.lines.length * left.leading, right.lines.length * right.leading) + 23),
      };
    });

    type PageSpec = { heroMatches: FixtureMatch[]; items: Row[] };
    let pageSpecs: PageSpec[];
    let firstRowsY = 490;
    let standardFeatureHeight = 0;

    if (allMainEvents) {
      // Every playoff match on the day renders as a full Main Event card (up to 2 per A4 page, no undercard rows)
      pageSpecs = [];
      for (let i = 0; i < featured.length; i += 2) {
        pageSpecs.push({ heroMatches: featured.slice(i, i + 2), items: [] });
      }
    } else {
      const rowsHeight = rows.reduce((sum, row) => sum + row.height, 0);
      const featureCount = featured.length;
      const minFeatureHeight = featureCount === 1 ? 380 : 250;
      const sectionSpace = rows.length ? 95 : 25;
      const rowBudget = 960 - featureCount * minFeatureHeight - sectionSpace - Math.max(0, featureCount - 1) * 40;
      standardFeatureHeight = featureCount
        ? Math.min(
            featureCount === 1 ? 620 : 420,
            Math.max(minFeatureHeight, (960 - Math.min(rowsHeight, rowBudget) - sectionSpace - (featureCount - 1) * 40) / featureCount),
          )
        : 0;
      firstRowsY = featureCount ? 420 + featureCount * standardFeatureHeight + (featureCount - 1) * 40 + 95 : 490;
      const pageRows = paginateFixtureRows(rows, Math.max(0, 1380 - firstRowsY), 890);
      pageSpecs = pageRows.map((items, idx) => ({
        heroMatches: idx === 0 ? featured : [],
        items,
      }));
    }

    const p: Palette =
      options.theme === 'gold'
        ? { bright: '#edb52f', dark: '#654008', light: '#fbdc86' }
        : { bright: '#ff1427', dark: '#710008', light: '#ff9b9b' };
    const title = headline();
    const pages = pageSpecs.map(({ heroMatches, items }, index) => {
      signal.throwIfAborted();
      const canvas = document.createElement('canvas');
      canvas.width = FIXTURE_A4.width;
      canvas.height = FIXTURE_A4.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas rendering is unavailable.');
      ctx.scale(canvas.width / W, canvas.height / H);
      ctx.imageSmoothingQuality = 'high';
      ctx.save();
      if (options.theme === 'gold') ctx.filter = 'hue-rotate(40deg)';
      ctx.drawImage(assets.get(BACKDROP)!, 0, 0, W, H);
      ctx.restore();
      const shade = ctx.createLinearGradient(0, 100, 0, 1300);
      shade.addColorStop(0, '#05050708');
      shade.addColorStop(0.35, '#05050755');
      shade.addColorStop(1, '#05050700');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, W, H);
      const logo = assets.get(options.logo);
      if (logo) drawContain(ctx, logo, 8, 5, 214, 190);
      else {
        drawText(ctx, 'BOTSVILLE', 116, 85, 32, 190);
        drawText(ctx, 'ESPORTS', 116, 115, 18, 160, true, p.light);
      }
      const emblem = assets.get(MLBB);
      if (emblem) drawContain(ctx, emblem, 938, 31, 77, 77);
      ctx.save();
      ctx.fillStyle = '#fff';
      ctx.font = '900 27px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('MOBILE', 1080, 60);
      ctx.fillText('LEGENDS', 1080, 84);
      ctx.restore();
      drawTrackedText(ctx, 'BANG BANG', 1080, 99, 10, 3, 157);
      const season = options.seasonName.trim();
      const event =
        season && !options.tournamentName.toLowerCase().includes(season.toLowerCase())
          ? `${options.tournamentName} · ${season}`
          : options.tournamentName;
      drawTrackedText(ctx, event, 620, 146, 25, 8, 810);
      ctx.drawImage(title, 140, 170, 960, 192);
      ribbon(ctx, p, 290, 350, 620, 54);
      const today = options.date === new Date().toISOString().slice(0, 10);
      const bannerLabel = allMainEvents
        ? index
          ? 'PLAYOFF MAIN EVENTS CONT.'
          : 'PLAYOFF MAIN EVENTS'
        : index
          ? 'THE FIXTURES CONTINUE'
          : today
            ? 'TODAY’S FIXTURES'
            : 'MATCHDAY FIXTURES';
      drawTrackedText(ctx, bannerLabel, 600, 378, 39, 5, 555, true);

      if (heroMatches.length > 0) {
        if (allMainEvents) {
          const gap = 46;
          const cardH = heroMatches.length === 1 ? 660 : 440;
          const totalH = heroMatches.length * cardH + (heroMatches.length - 1) * gap;
          const startY = 420 + Math.max(0, (945 - totalH) / 2);
          heroMatches.forEach((match, i) => featuredMatch(ctx, match, options, assets, p, startY + i * (cardH + gap), cardH));
        } else {
          heroMatches.forEach((match, i) => featuredMatch(ctx, match, options, assets, p, 420 + i * (standardFeatureHeight + 40), standardFeatureHeight));
        }
      }

      let y = index === 0 ? firstRowsY : 490;
      if (items.length) {
        brush(ctx, p, 250, y - 67, 700, 51);
        drawTrackedText(ctx, index ? 'MORE FIXTURES' : featured.length ? 'OTHER FIXTURES' : 'THE MATCH LINEUP', 600, y - 40, 41, 5, 650, true);
        const extra =
          index || !featured.length
            ? Math.min(40, Math.max(0, (1380 - y - items.reduce((sum, row) => sum + row.height, 0)) / items.length))
            : 0;
        for (const row of items) {
          fixtureRow(ctx, { ...row, height: row.height + extra }, p, y);
          y += row.height + extra;
        }
      }
      footer(ctx, options, p, index, pageSpecs.length);
      return canvas;
    });
    return { canvas: pages[0], pages, missingAssets: missing };
  } finally {
    assets.forEach(image => image.close());
  }
}
