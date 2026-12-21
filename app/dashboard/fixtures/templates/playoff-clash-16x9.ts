import {
  DEFAULT_PORTRAIT_ADJUST,
  fixtureTime,
  type FixtureMatch,
  type FixturePosterOptions,
  type FixtureTeam,
} from '@/lib/fixtures';
import {
  drawContain,
  drawTeamMark,
  loadCorePosterFonts,
  loadPosterAssets,
  type Ctx,
} from './canvas-helpers';
import type { FixtureTemplateRenderResult } from './types';

// Exact 16:9 Broadcast Artboard (1920x1080 logical units, exported at QHD 2560x1440 for crisp print/broadcast quality)
const W = 1920;
const H = 1080;
const OUT_W = 2560;
const OUT_H = 1440;

const NUMBER_WORDS = [
  'ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE',
  'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN',
  'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN',
];

interface ClashTheme {
  isDark: boolean;
  bg1: string;
  bg2: string;
  bg3: string;
  centerGlow: string;
  stripeTint: string;
  leftTop: string;
  leftMid: string;
  leftBot: string;
  leftPlateText: string;
  rightTop: string;
  rightMid: string;
  rightBot: string;
  goldLight: string;
  goldMid: string;
  goldDeep: string;
  goldSubTop: string;
  goldSubBot: string;
  ribbonAlt1: string;
  ribbonAlt2: string;
  titleColor: string;
  cardBg: string;
  cardInnerShade: string;
  plateBg: string;
  plateText: string;
  mistColor: string;
}

const THEMES: Record<string, ClashTheme> = {
  'botsville-obsidian': {
    isDark: true,
    bg1: '#0b0e15',
    bg2: '#07090e',
    bg3: '#121722',
    centerGlow: 'rgba(232, 160, 0, 0.16)',
    stripeTint: 'rgba(237, 187, 101, 0.045)',
    leftTop: '#f5c754',
    leftMid: '#d9960a',
    leftBot: '#7d5002',
    leftPlateText: '#11100c',
    rightTop: '#f0283e',
    rightMid: '#bd1125',
    rightBot: '#690611',
    goldLight: '#fce07e',
    goldMid: '#e8a000',
    goldDeep: '#b87904',
    goldSubTop: '#a8700a',
    goldSubBot: '#7a4f04',
    ribbonAlt1: '#e6b84c',
    ribbonAlt2: '#8a5d07',
    titleColor: '#f7f5f0',
    cardBg: '#f6f7fa',
    cardInnerShade: '#e5e8f0',
    plateBg: '#ffffff',
    plateText: '#101218',
    mistColor: '11, 14, 21',
  },
  'botsville-ivory': {
    isDark: false,
    bg1: '#faf8f2',
    bg2: '#ede8dc',
    bg3: '#f5f2ea',
    centerGlow: 'rgba(255, 255, 255, 0.92)',
    stripeTint: 'rgba(20, 24, 34, 0.045)',
    leftTop: '#242c3d',
    leftMid: '#131823',
    leftBot: '#090c12',
    leftPlateText: '#f5d27a',
    rightTop: '#e62238',
    rightMid: '#b50e21',
    rightBot: '#6e0510',
    goldLight: '#fae07a',
    goldMid: '#e8a000',
    goldDeep: '#bd7f05',
    goldSubTop: '#ae760c',
    goldSubBot: '#865806',
    ribbonAlt1: '#f0c453',
    ribbonAlt2: '#b87d08',
    titleColor: '#111318',
    cardBg: '#ffffff',
    cardInnerShade: '#eceae4',
    plateBg: '#ffffff',
    plateText: '#111318',
    mistColor: '246, 243, 236',
  },
  'botsville-ragnarok': {
    isDark: true,
    bg1: '#0e0c1a',
    bg2: '#07060d',
    bg3: '#151226',
    centerGlow: 'rgba(124, 58, 237, 0.18)',
    stripeTint: 'rgba(167, 139, 250, 0.045)',
    leftTop: '#9362ff',
    leftMid: '#7c3aed',
    leftBot: '#43148a',
    leftPlateText: '#ffffff',
    rightTop: '#ff3b52',
    rightMid: '#cc142b',
    rightBot: '#6b0614',
    goldLight: '#fce07e',
    goldMid: '#e8a000',
    goldDeep: '#b87904',
    goldSubTop: '#a8700a',
    goldSubBot: '#7a4f04',
    ribbonAlt1: '#f3c658',
    ribbonAlt2: '#9a6606',
    titleColor: '#f6f5fa',
    cardBg: '#f6f7fa',
    cardInnerShade: '#e7e9f2',
    plateBg: '#ffffff',
    plateText: '#101218',
    mistColor: '14, 12, 26',
  },
};

function splitTitleLines(tournamentName: string): [string, string] {
  const clean = tournamentName.trim().toUpperCase();
  const seasonMatch = clean.match(/^(.+?)\s+(SEASON\s+\S+.*)$/i);
  if (seasonMatch) return [seasonMatch[1].trim(), seasonMatch[2].trim()];
  const colonIdx = clean.indexOf(':');
  if (colonIdx > 0 && colonIdx < clean.length - 1) {
    return [clean.slice(0, colonIdx).trim(), clean.slice(colonIdx + 1).trim()];
  }
  const words = clean.split(/\s+/);
  if (words.length >= 2) {
    return [words[0], words.slice(1).join(' ')];
  }
  return [clean, ''];
}

function drawMetallicTrackedText(
  ctx: Ctx,
  value: string,
  x: number,
  y: number,
  fontStr: string,
  spacing: number,
  maxWidth: number,
  fill: string | CanvasGradient,
  options?: {
    skew?: number;
    strokeColor?: string;
    strokeWidth?: number;
    shadowColor?: string;
    shadowBlur?: number;
    shadowOffsetY?: number;
    hardShadowColor?: string;
    hardShadowY?: number;
    align?: 'center' | 'left' | 'right';
  },
) {
  const letters = [...value.toUpperCase()];
  if (!letters.length) return;
  const align = options?.align ?? 'center';
  const skew = options?.skew ?? 0;

  ctx.save();
  ctx.font = fontStr;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const rawWidth =
    letters.reduce((sum, ch) => sum + ctx.measureText(ch).width, 0) +
    Math.max(0, letters.length - 1) * spacing;
  const scaleX = Math.min(1, maxWidth / Math.max(1, rawWidth));
  const startX =
    align === 'center' ? -rawWidth / 2 : align === 'right' ? -rawWidth : 0;

  ctx.translate(x, y);
  if (skew) ctx.transform(1, 0, skew, 1, 0, 0);
  ctx.scale(scaleX, 1);

  const renderPass = (mode: 'fill' | 'stroke', offsetY = 0) => {
    let cursor = startX;
    for (const ch of letters) {
      if (mode === 'stroke') ctx.strokeText(ch, cursor, offsetY);
      else ctx.fillText(ch, cursor, offsetY);
      cursor += ctx.measureText(ch).width + spacing;
    }
  };

  if (options?.hardShadowColor && options?.hardShadowY) {
    ctx.fillStyle = options.hardShadowColor;
    renderPass('fill', options.hardShadowY);
  }

  if (options?.strokeColor && options?.strokeWidth) {
    ctx.strokeStyle = options.strokeColor;
    ctx.lineWidth = options.strokeWidth;
    ctx.lineJoin = 'round';
    renderPass('stroke', 0);
  }

  if (options?.shadowColor) {
    ctx.shadowColor = options.shadowColor;
    ctx.shadowBlur = options.shadowBlur ?? 12;
    ctx.shadowOffsetY = options.shadowOffsetY ?? 4;
  }

  ctx.fillStyle = fill;
  renderPass('fill', 0);
  ctx.restore();
}

function dayHeading(dayNumber?: number, dateStr?: string): string {
  if (dayNumber && dayNumber >= 1 && dayNumber < NUMBER_WORDS.length) {
    return `DAY ${NUMBER_WORDS[dayNumber]}`;
  }
  if (dayNumber && dayNumber >= NUMBER_WORDS.length) {
    return `DAY ${dayNumber}`;
  }
  if (dateStr) {
    const d = new Date(`${dateStr}T12:00:00Z`);
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Accra' }).toUpperCase();
  }
  return 'PLAYOFFS';
}

function summarizePlayoffStages(matches: FixtureMatch[], fallback: string): string {
  const unique = [...new Set(matches.map(m => (m.stage || '').trim()).filter(Boolean))];
  if (!unique.length) return fallback.toUpperCase();
  const compact = unique.map(s =>
    s
      .replace(/Upper Bracket/i, 'UB')
      .replace(/Lower Bracket/i, 'LB')
      .replace(/Quarter[\s-]?Finals?/i, 'QF')
      .replace(/Semi[\s-]?Finals?/i, 'SF'),
  );
  if (compact.length === 1) return unique[0].toUpperCase();
  return compact.slice(0, 2).join(' & ').toUpperCase();
}

function slantPoly(ctx: Ctx, xTop: number, wTop: number, yTop: number, yBot: number, shift: number) {
  ctx.beginPath();
  ctx.moveTo(xTop, yTop);
  ctx.lineTo(xTop + wTop, yTop);
  ctx.lineTo(xTop + wTop + shift, yBot);
  ctx.lineTo(xTop + shift, yBot);
  ctx.closePath();
}

function drawFourPointStar(ctx: Ctx, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx, cy, cx + r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy + r);
  ctx.quadraticCurveTo(cx, cy, cx - r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy - r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBotsvilleCrest(ctx: Ctx, cx: number, cy: number, color: string) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  // Original Botsville crowned hexagonal shield & wing bars
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(18, -11);
  ctx.lineTo(14, 12);
  ctx.lineTo(0, 24);
  ctx.lineTo(-14, 12);
  ctx.lineTo(-18, -11);
  ctx.closePath();
  ctx.stroke();

  // Inner sharp diamond core
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(8, 0);
  ctx.lineTo(0, 11);
  ctx.lineTo(-8, 0);
  ctx.closePath();
  ctx.fill();

  // Flanking angular wing accents
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * 22, -6);
    ctx.lineTo(dir * 38, -12);
    ctx.lineTo(dir * 34, -4);
    ctx.lineTo(dir * 21, 0);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(dir * 20, 4);
    ctx.lineTo(dir * 32, 2);
    ctx.lineTo(dir * 28, 9);
    ctx.lineTo(dir * 18, 9);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawRoleIcon(ctx: Ctx, role: string | undefined, cx: number, cy: number, size: number, iconColor = '#ffffff') {
  const norm = (role || '').toUpperCase();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = iconColor;
  ctx.strokeStyle = iconColor;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const r = size * 0.34;

  if (norm.includes('EXP')) {
    // Classic angled EXP lane chevrons (top-left/bottom-right lane bars)
    ctx.beginPath();
    ctx.moveTo(-r * 0.85, -r * 0.75);
    ctx.lineTo(r * 0.85, -r * 0.75);
    ctx.lineTo(r * 0.35, -r * 0.25);
    ctx.lineTo(-r * 0.35, -r * 0.25);
    ctx.lineTo(-r * 0.35, r * 0.25);
    ctx.lineTo(r * 0.65, r * 0.25);
    ctx.lineTo(r * 0.35, r * 0.75);
    ctx.lineTo(-r * 0.85, r * 0.75);
    ctx.closePath();
    ctx.fill();
  } else if (norm.includes('JUNG')) {
    // Jungle twin fangs / crossed claw blades
    ctx.beginPath();
    ctx.moveTo(-r * 0.8, -r * 0.8);
    ctx.lineTo(r * 0.8, r * 0.8);
    ctx.moveTo(r * 0.8, -r * 0.8);
    ctx.lineTo(-r * 0.8, r * 0.8);
    ctx.moveTo(0, -r * 0.95);
    ctx.lineTo(0, r * 0.95);
    ctx.stroke();
  } else if (norm.includes('MID')) {
    // Mid lane arcane diamond + diagonal slash
    ctx.beginPath();
    ctx.moveTo(-r * 0.85, r * 0.85);
    ctx.lineTo(r * 0.85, -r * 0.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(r * 0.55, 0);
    ctx.lineTo(0, r * 0.55);
    ctx.lineTo(-r * 0.55, 0);
    ctx.closePath();
    ctx.fill();
  } else if (norm.includes('GOLD')) {
    // Gold lane coin / faceted ring
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.42);
    ctx.lineTo(r * 0.42, 0);
    ctx.lineTo(0, r * 0.42);
    ctx.lineTo(-r * 0.42, 0);
    ctx.closePath();
    ctx.fill();
  } else if (norm.includes('ROAM')) {
    // Roam stylized Z-shield / lightning crest
    ctx.beginPath();
    ctx.moveTo(-r * 0.85, -r * 0.75);
    ctx.lineTo(r * 0.85, -r * 0.75);
    ctx.lineTo(-r * 0.35, r * 0.75);
    ctx.lineTo(r * 0.85, r * 0.75);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-r * 0.65, r * 0.1, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Crisp MLBB competitive emblem fallback
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.9);
    ctx.lineTo(r * 0.75, -r * 0.25);
    ctx.lineTo(r * 0.45, r * 0.85);
    ctx.lineTo(-r * 0.45, r * 0.85);
    ctx.lineTo(-r * 0.75, -r * 0.25);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBackground(ctx: Ctx, t: ClashTheme, options: FixturePosterOptions) {
  // Base luminous gradient
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, t.bg1);
  bg.addColorStop(0.5, t.bg3);
  bg.addColorStop(1, t.bg2);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Center radial studio glow behind center brand lockup
  const centerGlow = ctx.createRadialGradient(W * 0.5, 270, 30, W * 0.5, 340, 760);
  centerGlow.addColorStop(0, t.centerGlow);
  centerGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = centerGlow;
  ctx.fillRect(0, 0, W, H);

  // Subtle architectural diagonal planes
  ctx.save();
  ctx.fillStyle = t.stripeTint;
  slantPoly(ctx, 210, 320, 0, H, -390);
  ctx.fill();
  slantPoly(ctx, 640, 140, 0, H, -390);
  ctx.fill();
  slantPoly(ctx, 1320, 290, 0, H, -390);
  ctx.fill();
  ctx.restore();

  // LEFT SIDE: Botsville Left-Accent Edge Slash + Parallel Geometric Ribbons
  ctx.save();
  const leftGrad = ctx.createLinearGradient(0, 0, 240, 560);
  leftGrad.addColorStop(0, t.leftTop);
  leftGrad.addColorStop(0.55, t.leftMid);
  leftGrad.addColorStop(1, t.leftBot);
  ctx.fillStyle = leftGrad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(255, 0);
  ctx.lineTo(0, 575);
  ctx.closePath();
  ctx.fill();

  // Secondary parallel shard behind left players
  slantPoly(ctx, 295, 42, 0, 390, -165);
  const leftShard = ctx.createLinearGradient(295, 0, 140, 390);
  leftShard.addColorStop(0, t.leftTop);
  leftShard.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = leftShard;
  ctx.globalAlpha = 0.72;
  ctx.fill();

  // Slender diagonal accent hairlines
  ctx.strokeStyle = t.leftTop;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  ctx.moveTo(286, 0);
  ctx.lineTo(40, 560);
  ctx.moveTo(475, 0);
  ctx.lineTo(220, 590);
  ctx.stroke();

  // Prominent Gold diagonal ribbon on left side
  ctx.globalAlpha = 1;
  slantPoly(ctx, 478, 56, 0, 410, -172);
  const goldLeft = ctx.createLinearGradient(478, 0, 306, 410);
  goldLeft.addColorStop(0, t.ribbonAlt1);
  goldLeft.addColorStop(0.55, t.goldMid);
  goldLeft.addColorStop(1, t.ribbonAlt2);
  ctx.fillStyle = goldLeft;
  ctx.fill();

  // Crisp hollow angled gold geometric outline on left
  ctx.strokeStyle = t.goldMid;
  ctx.lineWidth = 2.4;
  ctx.globalAlpha = 0.62;
  slantPoly(ctx, 200, 380, 45, 360, -135);
  ctx.stroke();
  ctx.restore();

  // RIGHT SIDE: Botsville Crimson Edge Slash + Parallel Geometric Ribbons
  ctx.save();
  const rightGrad = ctx.createLinearGradient(W, 0, W - 260, 620);
  rightGrad.addColorStop(0, t.rightTop);
  rightGrad.addColorStop(0.55, t.rightMid);
  rightGrad.addColorStop(1, t.rightBot);
  ctx.fillStyle = rightGrad;
  ctx.beginPath();
  ctx.moveTo(W, 0);
  ctx.lineTo(W - 190, 0);
  ctx.lineTo(W - 35, 620);
  ctx.lineTo(W, 620);
  ctx.closePath();
  ctx.fill();

  // Secondary parallel shard behind right players
  slantPoly(ctx, W - 310, 44, 0, 420, -160);
  const rightShard = ctx.createLinearGradient(W - 310, 0, W - 470, 420);
  rightShard.addColorStop(0, t.rightTop);
  rightShard.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rightShard;
  ctx.globalAlpha = 0.72;
  ctx.fill();

  // Prominent Gold diagonal ribbon on right side
  ctx.globalAlpha = 1;
  slantPoly(ctx, 1590, 56, 0, 450, -182);
  const goldRight = ctx.createLinearGradient(1590, 0, 1408, 450);
  goldRight.addColorStop(0, t.ribbonAlt1);
  goldRight.addColorStop(0.55, t.goldMid);
  goldRight.addColorStop(1, t.ribbonAlt2);
  ctx.fillStyle = goldRight;
  ctx.fill();

  // Thin diagonal accent lines on right
  ctx.strokeStyle = t.rightTop;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.42;
  ctx.beginPath();
  ctx.moveTo(1545, 0);
  ctx.lineTo(1310, 540);
  ctx.moveTo(1765, 0);
  ctx.lineTo(1555, 490);
  ctx.stroke();

  ctx.strokeStyle = t.goldMid;
  ctx.lineWidth = 2.2;
  ctx.globalAlpha = 0.62;
  slantPoly(ctx, 1340, 340, 75, 430, -145);
  ctx.stroke();
  ctx.restore();

  // Top Corner Micro-Headers
  const microColor = t.isDark ? '#f2efe8' : '#101218';
  const leftMicroColor = t.isDark && t.leftPlateText === '#11100c' ? '#14110b' : microColor;
  drawFourPointStar(ctx, 36, 40, 8, leftMicroColor);
  drawMetallicTrackedText(
    ctx,
    'BOTSVILLE ESPORTS',
    56,
    41,
    'italic 800 20px BotsvilleCondensed, sans-serif',
    2.4,
    290,
    leftMicroColor,
    { align: 'left' },
  );

  const rightMotto = (options.seasonName.trim() || 'PLAYOFFS LIVE').toUpperCase();
  drawMetallicTrackedText(
    ctx,
    rightMotto,
    W - 94,
    41,
    'italic 800 20px BotsvilleCondensed, sans-serif',
    2.4,
    290,
    microColor,
    { align: 'right' },
  );

  // Double chevrons (one solid, one outline — exact MPL top-right touch)
  ctx.save();
  ctx.fillStyle = microColor;
  ctx.strokeStyle = microColor;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(W - 76, 33);
  ctx.lineTo(W - 60, 41);
  ctx.lineTo(W - 76, 49);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W - 55, 33);
  ctx.lineTo(W - 39, 41);
  ctx.lineTo(W - 55, 49);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawCenterBrandLockup(
  ctx: Ctx,
  assets: Map<string, ImageBitmap>,
  options: FixturePosterOptions,
  t: ClashTheme,
) {
  const logo = assets.get(options.logo);
  if (logo) {
    ctx.save();
    ctx.shadowColor = t.isDark ? 'rgba(0,0,0,0.55)' : 'rgba(15,23,42,0.18)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 6;
    drawContain(ctx, logo, W / 2 - 155, 24, 310, 222);
    ctx.restore();
  } else {
    drawMetallicTrackedText(
      ctx,
      'BOTSVILLE',
      W / 2,
      138,
      '78px BotsvilleDisplay, Impact, sans-serif',
      4,
      360,
      t.titleColor,
      { skew: -0.09 },
    );
  }

  // 2-Tier Championship Title Lockup (e.g. "BOTSVILLE" chrome display + "━━ SEASON 3 ━━" burnished gold)
  const [line1, line2] = splitTitleLines(options.tournamentName);

  // Line 1: Giant kinetic metallic display wordmark
  const line1Y = line2 ? 298 : 322;
  const line1Grad = ctx.createLinearGradient(0, line1Y - 40, 0, line1Y + 38);
  if (t.isDark) {
    line1Grad.addColorStop(0, '#ffffff');
    line1Grad.addColorStop(0.52, '#f4efe2');
    line1Grad.addColorStop(1, '#c5beae');
  } else {
    line1Grad.addColorStop(0, '#2a303d');
    line1Grad.addColorStop(0.5, '#0e1118');
    line1Grad.addColorStop(1, '#252a36');
  }
  drawMetallicTrackedText(
    ctx,
    line1,
    W / 2,
    line1Y,
    `${line2 ? 78 : 72}px BotsvilleDisplay, Impact, sans-serif`,
    3.5,
    460,
    line1Grad,
    {
      skew: -0.09,
      strokeColor: t.isDark ? 'rgba(6, 8, 12, 0.92)' : 'rgba(255, 255, 255, 0.65)',
      strokeWidth: t.isDark ? 6 : 3,
      hardShadowColor: t.isDark ? 'rgba(0, 0, 0, 0.72)' : 'rgba(15, 23, 42, 0.22)',
      hardShadowY: 5,
      shadowColor: t.isDark ? 'rgba(232, 160, 0, 0.24)' : 'rgba(15, 23, 42, 0.14)',
      shadowBlur: 16,
      shadowOffsetY: 3,
    },
  );

  // Line 2: Burnished Metallic Gold Sub-Title flanked by tapered accent rules
  if (line2) {
    const line2Y = 356;
    const goldTitleGrad = ctx.createLinearGradient(0, line2Y - 22, 0, line2Y + 20);
    goldTitleGrad.addColorStop(0, '#fff4bf');
    goldTitleGrad.addColorStop(0.45, t.goldLight);
    goldTitleGrad.addColorStop(0.75, t.goldMid);
    goldTitleGrad.addColorStop(1, t.isDark ? '#b57404' : '#9c6002');

    drawMetallicTrackedText(
      ctx,
      line2,
      W / 2,
      line2Y,
      'italic 800 40px BotsvilleCondensed, sans-serif',
      5.5,
      360,
      goldTitleGrad,
      {
        strokeColor: t.isDark ? 'rgba(8, 10, 14, 0.9)' : 'rgba(24, 18, 8, 0.22)',
        strokeWidth: t.isDark ? 4.5 : 1.8,
        shadowColor: 'rgba(0, 0, 0, 0.35)',
        shadowBlur: 10,
        shadowOffsetY: 3,
      },
    );

    // Tapered metallic accent wings flanking Line 2
    ctx.save();
    for (const dir of [-1, 1]) {
      const startX = W / 2 + dir * 126;
      const endX = W / 2 + dir * 212;
      const wingGrad = ctx.createLinearGradient(startX, line2Y, endX, line2Y);
      wingGrad.addColorStop(0, t.goldLight);
      wingGrad.addColorStop(1, 'rgba(232, 160, 0, 0)');
      ctx.fillStyle = wingGrad;
      ctx.beginPath();
      ctx.moveTo(startX, line2Y - 2.2);
      ctx.lineTo(endX, line2Y);
      ctx.lineTo(startX, line2Y + 2.2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Beveled Gold Tapered Trapezoid Sub-Banner (wider at top, tapered inward at bottom)
  const subY = line2 ? 390 : 374;
  const subH = 40;
  const topW = 356;
  const botW = 316;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  ctx.beginPath();
  ctx.moveTo(W / 2 - topW / 2, subY);
  ctx.lineTo(W / 2 + topW / 2, subY);
  ctx.lineTo(W / 2 + botW / 2, subY + subH);
  ctx.lineTo(W / 2 - botW / 2, subY + subH);
  ctx.closePath();
  const goldGrad = ctx.createLinearGradient(W / 2 - topW / 2, subY, W / 2 + topW / 2, subY + subH);
  goldGrad.addColorStop(0, t.goldDeep);
  goldGrad.addColorStop(0.28, t.goldMid);
  goldGrad.addColorStop(0.5, t.goldLight);
  goldGrad.addColorStop(0.72, t.goldMid);
  goldGrad.addColorStop(1, t.goldDeep);
  ctx.fillStyle = goldGrad;
  ctx.fill();
  ctx.restore();

  // Crisp top highlight bevel & bottom dark edge on sub-banner
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 248, 214, 0.7)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(W / 2 - topW / 2 + 2, subY + 1);
  ctx.lineTo(W / 2 + topW / 2 - 2, subY + 1);
  ctx.stroke();
  ctx.restore();

  const seasonTag = options.seasonName.trim()
    ? `◆  ${options.seasonName.trim().toUpperCase()} PLAYOFFS  ◆`
    : '◆  CHAMPIONSHIP PLAYOFFS  ◆';
  drawMetallicTrackedText(
    ctx,
    seasonTag,
    W / 2,
    subY + subH / 2 + 1,
    'italic 800 20px BotsvilleCondensed, sans-serif',
    2.6,
    botW - 22,
    '#101116',
  );
}

function drawPlayerSlot(
  ctx: Ctx,
  assets: Map<string, ImageBitmap>,
  team: FixtureTeam | null,
  options: FixturePosterOptions,
  x: number,
  y: number,
  w: number,
  h: number,
  accent: string,
  t: ClashTheme,
) {
  const portraitUrl = team ? options.portraits[team.id] : undefined;
  const portrait = portraitUrl ? assets.get(portraitUrl) : undefined;
  const adj = (team ? options.portraitAdjust?.[team.id] : undefined) ?? DEFAULT_PORTRAIT_ADJUST;

  ctx.save();
  // Clip strictly at the bottom line (behind the match bar) while allowing upward lift to top of canvas
  ctx.beginPath();
  ctx.rect(x - 140, 0, w + 280, y + h);
  ctx.clip();

  if (portrait) {
    // Bottom-anchored Canva-style scaling: increasing scale brings the player's head UP while keeping bottom grounded
    const scaleByH = h / portrait.height;
    const scaleByW = w / portrait.width;
    const baseScale = Math.min(scaleByH, scaleByW * 1.12);
    const scale = baseScale * adj.scale;
    const dw = portrait.width * scale;
    const dh = portrait.height * scale;
    const dx = x + (w - dw) / 2 + (adj.offsetX / 100) * w;
    const dy = y + h - dh - (adj.offsetY / 100) * h;

    ctx.shadowColor = t.isDark ? 'rgba(0,0,0,0.55)' : 'rgba(15, 23, 42, 0.22)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 8;
    ctx.drawImage(portrait, dx, dy, dw, dh);
  } else {
    // Clean stylized team crest fallback when no player photo is loaded yet
    const cx = x + w / 2;
    const cy = y + h * 0.44;
    const glow = ctx.createRadialGradient(cx, cy, 20, cx, cy, w * 0.45);
    glow.addColorStop(0, `${accent}30`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, w, h);

    ctx.globalAlpha = t.isDark ? 0.45 : 0.22;
    drawTeamMark(ctx, assets, team, cx, cy, Math.min(w, h) * 0.56, accent, t.isDark ? '#1a1f2d' : '#dde3ee');
  }
  ctx.restore();
}

function drawPlayerPlate(
  ctx: Ctx,
  x: number,
  y: number,
  side: 'left' | 'right',
  label: string,
  role: string | undefined,
  t: ClashTheme,
) {
  const w = 246;
  const h = 44;
  const box = 44;
  const accent = side === 'left' ? t.leftMid : t.rightMid;
  const iconColor = side === 'left' ? t.leftPlateText : '#ffffff';

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;

  // Main white plate
  ctx.fillStyle = t.plateBg;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  // Crisp subtle top/bottom border on plate
  ctx.save();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);

  // Colored role icon square (left on Team A side, right on Team B side)
  const iconX = side === 'left' ? x : x + w - box;
  ctx.fillStyle = accent;
  ctx.fillRect(iconX, y, box, h);
  drawRoleIcon(ctx, role, iconX + box / 2, y + h / 2, box, iconColor);

  // Subtle metallic gold end-trim on opposite edge of plate
  ctx.fillStyle = t.goldMid;
  ctx.fillRect(side === 'left' ? x + w - 4 : x, y, 4, h);

  // Athletic condensed italic Player IGN centered in the white portion
  const textCenterX = side === 'left' ? x + box + (w - box - 4) / 2 : x + 4 + (w - box - 4) / 2;
  drawMetallicTrackedText(
    ctx,
    label,
    textCenterX,
    y + h / 2 + 1,
    'italic 800 28px BotsvilleCondensed, sans-serif',
    1.8,
    w - box - 26,
    t.plateText,
  );
  ctx.restore();
}

function drawMatchCard2Up(
  ctx: Ctx,
  match: FixtureMatch,
  matchIndex: number,
  assets: Map<string, ImageBitmap>,
  x: number,
  y: number,
  w: number,
  h: number,
  t: ClashTheme,
) {
  const slant = 20;
  const tagH = 44;
  const leftW = 192;
  const rightW = 192;
  const midW = w - leftW - rightW;

  // Ambient card shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = t.cardBg;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  // 1. Left Team White/Card Box (slanted right seam)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + leftW + slant / 2, y);
  ctx.lineTo(x + leftW - slant / 2, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  const leftBg = ctx.createLinearGradient(x, y, x, y + h);
  leftBg.addColorStop(0, t.cardBg);
  leftBg.addColorStop(1, t.cardInnerShade);
  ctx.fillStyle = leftBg;
  ctx.fill();
  ctx.restore();

  // Left Team Accent Tag Strip
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y + h - tagH);
  ctx.lineTo(x + leftW - slant * 0.22, y + h - tagH);
  ctx.lineTo(x + leftW - slant * 0.5, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  const leftStrip = ctx.createLinearGradient(x, y + h - tagH, x + leftW, y + h);
  leftStrip.addColorStop(0, t.leftTop);
  leftStrip.addColorStop(1, t.leftBot);
  ctx.fillStyle = leftStrip;
  ctx.fill();
  ctx.restore();

  drawTeamMark(ctx, assets, match.teamA, x + leftW / 2 - 2, y + (h - tagH) / 2, 108, t.leftMid, '#e7eaf2');
  drawMetallicTrackedText(
    ctx,
    match.teamA?.tag || 'TBD',
    x + leftW / 2 - 4,
    y + h - tagH / 2 + 1,
    'italic 800 31px BotsvilleCondensed, sans-serif',
    2.2,
    leftW - 26,
    t.leftPlateText,
    { shadowColor: 'rgba(0,0,0,0.22)', shadowBlur: 4, shadowOffsetY: 1 },
  );

  // 2. Center Gold Time & BO Slanted Block
  const midX = x + leftW;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(midX + slant / 2, y);
  ctx.lineTo(midX + midW + slant / 2, y);
  ctx.lineTo(midX + midW - slant / 2, y + h);
  ctx.lineTo(midX - slant / 2, y + h);
  ctx.closePath();
  const midGold = ctx.createLinearGradient(midX, y, midX + midW, y + h);
  midGold.addColorStop(0, t.goldLight);
  midGold.addColorStop(0.55, t.goldMid);
  midGold.addColorStop(1, t.goldDeep);
  ctx.fillStyle = midGold;
  ctx.fill();
  ctx.restore();

  const midCenter = midX + midW / 2;
  // Crisp obsidian pill for MATCH 1 / MATCH 2
  ctx.save();
  ctx.fillStyle = '#121318';
  ctx.beginPath();
  ctx.roundRect(midCenter - 58, y + 20, 116, 28, 4);
  ctx.fill();
  ctx.restore();
  drawMetallicTrackedText(
    ctx,
    `MATCH ${matchIndex + 1}`,
    midCenter,
    y + 35,
    'italic 800 18px BotsvilleCondensed, sans-serif',
    2.2,
    104,
    t.goldLight,
  );

  // Kinetic metallic-charcoal match time
  const timeGrad = ctx.createLinearGradient(0, y + 66, 0, y + 120);
  timeGrad.addColorStop(0, '#1f2129');
  timeGrad.addColorStop(1, '#08090c');
  drawMetallicTrackedText(
    ctx,
    fixtureTime(match.scheduledTime),
    midCenter,
    y + 92,
    '54px BotsvilleDisplay, Impact, sans-serif',
    1.5,
    midW - 22,
    timeGrad,
    {
      skew: -0.08,
      hardShadowColor: 'rgba(255, 246, 200, 0.45)',
      hardShadowY: 2.5,
    },
  );

  // Flanked BEST OF X callout
  drawMetallicTrackedText(
    ctx,
    `BEST OF ${match.bestOf}`,
    midCenter,
    y + 146,
    'italic 800 21px BotsvilleCondensed, sans-serif',
    2.4,
    midW - 36,
    '#14151a',
  );
  ctx.fillStyle = 'rgba(17, 18, 22, 0.35)';
  ctx.fillRect(midCenter - 78, y + 145, 22, 2);
  ctx.fillRect(midCenter + 56, y + 145, 22, 2);

  // 3. Right Team White/Card Box (slanted left seam)
  const rightX = x + leftW + midW;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(rightX + slant / 2, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(rightX - slant / 2, y + h);
  ctx.closePath();
  const rightBg = ctx.createLinearGradient(rightX, y, rightX, y + h);
  rightBg.addColorStop(0, t.cardBg);
  rightBg.addColorStop(1, t.cardInnerShade);
  ctx.fillStyle = rightBg;
  ctx.fill();
  ctx.restore();

  // Right Team Crimson Tag Strip
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(rightX - slant * 0.22, y + h - tagH);
  ctx.lineTo(x + w, y + h - tagH);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(rightX - slant * 0.5, y + h);
  ctx.closePath();
  const rightStrip = ctx.createLinearGradient(rightX, y + h - tagH, x + w, y + h);
  rightStrip.addColorStop(0, t.rightTop);
  rightStrip.addColorStop(1, t.rightBot);
  ctx.fillStyle = rightStrip;
  ctx.fill();
  ctx.restore();

  drawTeamMark(ctx, assets, match.teamB, rightX + rightW / 2 + 2, y + (h - tagH) / 2, 108, t.rightMid, '#f4e7ea');
  drawMetallicTrackedText(
    ctx,
    match.teamB?.tag || 'TBD',
    rightX + rightW / 2 + 2,
    y + h - tagH / 2 + 1,
    'italic 800 31px BotsvilleCondensed, sans-serif',
    2.2,
    rightW - 26,
    '#ffffff',
    { shadowColor: 'rgba(0,0,0,0.3)', shadowBlur: 4, shadowOffsetY: 1 },
  );
}

function drawCenterDayTrapezoid(
  ctx: Ctx,
  dayText: string,
  stageSummary: string,
  t: ClashTheme,
) {
  const topW = 556;
  const botW = 486;
  const yTop = 744;
  const h = 190;
  const subH = 50;
  const xTopL = W / 2 - topW / 2;
  const xTopR = W / 2 + topW / 2;
  const xBotL = W / 2 - botW / 2;
  const xBotR = W / 2 + botW / 2;

  // Elevated gold trapezoid overlapping inner corners of Match 1 & Match 2
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.34)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 8;
  ctx.beginPath();
  ctx.moveTo(xTopL, yTop);
  ctx.lineTo(xTopR, yTop);
  ctx.lineTo(xBotR, yTop + h);
  ctx.lineTo(xBotL, yTop + h);
  ctx.closePath();
  const goldGrad = ctx.createLinearGradient(xTopL, yTop, xTopR, yTop + h);
  goldGrad.addColorStop(0, t.goldMid);
  goldGrad.addColorStop(0.45, t.goldLight);
  goldGrad.addColorStop(1, t.goldDeep);
  ctx.fillStyle = goldGrad;
  ctx.fill();
  ctx.restore();

  // Clip interior for bottom antique-gold stage strip & sheen
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(xTopL, yTop);
  ctx.lineTo(xTopR, yTop);
  ctx.lineTo(xBotR, yTop + h);
  ctx.lineTo(xBotL, yTop + h);
  ctx.closePath();
  ctx.clip();

  // Subtle diagonal gloss across gold surface
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  slantPoly(ctx, W / 2 - 120, 140, yTop, yTop + h, -60);
  ctx.fill();

  // Antique-gold bottom stage sub-bar
  const subGrad = ctx.createLinearGradient(0, yTop + h - subH, 0, yTop + h);
  subGrad.addColorStop(0, t.goldSubTop);
  subGrad.addColorStop(1, t.goldSubBot);
  ctx.fillStyle = subGrad;
  ctx.fillRect(xTopL - 10, yTop + h - subH, topW + 20, subH + 4);
  ctx.restore();

  // Giant kinetic slanted DAY ONE / DAY TWO / DAY THREE text
  const dayGrad = ctx.createLinearGradient(0, yTop + 18, 0, yTop + 124);
  dayGrad.addColorStop(0, '#1e2028');
  dayGrad.addColorStop(1, '#07080b');
  drawMetallicTrackedText(
    ctx,
    dayText,
    W / 2,
    yTop + 73,
    '112px BotsvilleDisplay, Impact, sans-serif',
    3,
    botW - 22,
    dayGrad,
    {
      skew: -0.075,
      hardShadowColor: 'rgba(255, 246, 200, 0.45)',
      hardShadowY: 3,
    },
  );

  // High-contrast warm ivory stage summary inside deep antique-gold strip
  drawMetallicTrackedText(
    ctx,
    stageSummary,
    W / 2,
    yTop + h - subH / 2 + 1,
    'italic 800 26px BotsvilleCondensed, sans-serif',
    2.8,
    botW - 44,
    '#fff7e2',
    { shadowColor: 'rgba(0,0,0,0.38)', shadowBlur: 6, shadowOffsetY: 1 },
  );
}

function drawSingleMainEventBar(
  ctx: Ctx,
  match: FixtureMatch,
  dayText: string,
  stageSummary: string,
  assets: Map<string, ImageBitmap>,
  t: ClashTheme,
) {
  // Symmetrical grand-finals / single-match bar across x: 160..1760, y: 744..934
  const x = 160;
  const w = 1600;
  const y = 746;
  const h = 188;
  const teamW = 355;
  const tagH = 46;
  const slant = 28;
  const subH = 50;

  // Ambient card shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.30)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = t.cardBg;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  // Left Team A Box
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + teamW + slant, y);
  ctx.lineTo(x + teamW, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fillStyle = t.cardBg;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y + h - tagH);
  ctx.lineTo(x + teamW + slant * 0.25, y + h - tagH);
  ctx.lineTo(x + teamW, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  const leftStrip = ctx.createLinearGradient(x, y + h - tagH, x + teamW, y + h);
  leftStrip.addColorStop(0, t.leftTop);
  leftStrip.addColorStop(1, t.leftBot);
  ctx.fillStyle = leftStrip;
  ctx.fill();
  ctx.restore();

  drawTeamMark(ctx, assets, match.teamA, x + teamW / 2, y + (h - tagH) / 2, 118, t.leftMid, '#e7eaf2');
  drawMetallicTrackedText(
    ctx,
    match.teamA?.name || 'TO BE DECIDED',
    x + teamW / 2,
    y + h - tagH / 2 + 1,
    'italic 800 29px BotsvilleCondensed, sans-serif',
    1.8,
    teamW - 36,
    t.leftPlateText,
    { shadowColor: 'rgba(0,0,0,0.22)', shadowBlur: 4, shadowOffsetY: 1 },
  );

  // Right Team B Box
  const rx = x + w - teamW;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(rx - slant, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(rx, y + h);
  ctx.closePath();
  ctx.fillStyle = t.cardBg;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(rx - slant * 0.25, y + h - tagH);
  ctx.lineTo(x + w, y + h - tagH);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(rx, y + h);
  ctx.closePath();
  const rightStrip = ctx.createLinearGradient(rx, y + h - tagH, x + w, y + h);
  rightStrip.addColorStop(0, t.rightTop);
  rightStrip.addColorStop(1, t.rightBot);
  ctx.fillStyle = rightStrip;
  ctx.fill();
  ctx.restore();

  drawTeamMark(ctx, assets, match.teamB, rx + teamW / 2, y + (h - tagH) / 2, 118, t.rightMid, '#f4e7ea');
  drawMetallicTrackedText(
    ctx,
    match.teamB?.name || 'TO BE DECIDED',
    rx + teamW / 2,
    y + h - tagH / 2 + 1,
    'italic 800 29px BotsvilleCondensed, sans-serif',
    1.8,
    teamW - 36,
    '#ffffff',
    { shadowColor: 'rgba(0,0,0,0.32)', shadowBlur: 4, shadowOffsetY: 1 },
  );

  // Center Gold Inward-Trapezoid (Day + Time + BO + Stage)
  const gxLTop = x + teamW + slant - 8;
  const gxRTop = rx - slant + 8;
  const gxLBot = x + teamW + 14;
  const gxRBot = rx - 14;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.28)';
  ctx.shadowBlur = 22;
  ctx.beginPath();
  ctx.moveTo(gxLTop, y - 2);
  ctx.lineTo(gxRTop, y - 2);
  ctx.lineTo(gxRBot, y + h + 2);
  ctx.lineTo(gxLBot, y + h + 2);
  ctx.closePath();
  const goldGrad = ctx.createLinearGradient(gxLTop, y, gxRTop, y + h);
  goldGrad.addColorStop(0, t.goldMid);
  goldGrad.addColorStop(0.5, t.goldLight);
  goldGrad.addColorStop(1, t.goldDeep);
  ctx.fillStyle = goldGrad;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(gxLTop, y - 2);
  ctx.lineTo(gxRTop, y - 2);
  ctx.lineTo(gxRBot, y + h + 2);
  ctx.lineTo(gxLBot, y + h + 2);
  ctx.closePath();
  ctx.clip();

  const subGrad = ctx.createLinearGradient(0, y + h - subH, 0, y + h);
  subGrad.addColorStop(0, t.goldSubTop);
  subGrad.addColorStop(1, t.goldSubBot);
  ctx.fillStyle = subGrad;
  ctx.fillRect(gxLTop - 10, y + h - subH + 2, gxRTop - gxLTop + 20, subH + 4);
  ctx.restore();

  // Left half of gold center = kinetic DAY X, Right half = obsidian pill MAIN EVENT / 7:00 PM / BEST OF X
  const singleDayGrad = ctx.createLinearGradient(0, y + 18, 0, y + 122);
  singleDayGrad.addColorStop(0, '#1e2028');
  singleDayGrad.addColorStop(1, '#07080b');
  drawMetallicTrackedText(
    ctx,
    dayText,
    W / 2 - 195,
    y + 72,
    '98px BotsvilleDisplay, Impact, sans-serif',
    2.6,
    360,
    singleDayGrad,
    {
      skew: -0.075,
      hardShadowColor: 'rgba(255, 246, 200, 0.45)',
      hardShadowY: 3,
    },
  );

  // Vertical crisp divider
  ctx.fillStyle = 'rgba(17, 18, 22, 0.24)';
  ctx.fillRect(W / 2 + 12, y + 22, 2.5, 92);

  // Obsidian pill MAIN EVENT badge
  ctx.save();
  ctx.fillStyle = '#121318';
  ctx.beginPath();
  ctx.roundRect(W / 2 + 135, y + 16, 140, 26, 4);
  ctx.fill();
  ctx.restore();
  drawMetallicTrackedText(
    ctx,
    'MAIN EVENT',
    W / 2 + 205,
    y + 30,
    'italic 800 17px BotsvilleCondensed, sans-serif',
    2.2,
    126,
    t.goldLight,
  );

  drawMetallicTrackedText(
    ctx,
    fixtureTime(match.scheduledTime),
    W / 2 + 205,
    y + 76,
    '56px BotsvilleDisplay, Impact, sans-serif',
    1.5,
    320,
    singleDayGrad,
    {
      skew: -0.08,
      hardShadowColor: 'rgba(255, 246, 200, 0.45)',
      hardShadowY: 2.5,
    },
  );
  drawMetallicTrackedText(
    ctx,
    `BEST OF ${match.bestOf}`,
    W / 2 + 205,
    y + 118,
    'italic 800 21px BotsvilleCondensed, sans-serif',
    2.4,
    260,
    '#14151a',
  );

  // Bottom antique-gold stage banner (warm ivory for razor contrast)
  drawMetallicTrackedText(
    ctx,
    `◆  ${stageSummary} · MAIN EVENT  ◆`,
    W / 2,
    y + h - subH / 2 + 2,
    'italic 800 26px BotsvilleCondensed, sans-serif',
    2.8,
    gxRBot - gxLBot - 44,
    '#fff7e2',
    { shadowColor: 'rgba(0,0,0,0.38)', shadowBlur: 6, shadowOffsetY: 1 },
  );
}

function drawFooterBar(ctx: Ctx, options: FixturePosterOptions, pageIndex: number, totalPages: number, t: ClashTheme) {
  const y = 958;
  const h = H - y;

  // Metallic champagne-gold full-width bar
  const grad = ctx.createLinearGradient(0, y, W, y);
  grad.addColorStop(0, t.goldDeep);
  grad.addColorStop(0.22, t.goldMid);
  grad.addColorStop(0.5, t.goldLight);
  grad.addColorStop(0.78, t.goldMid);
  grad.addColorStop(1, t.goldDeep);
  ctx.fillStyle = grad;
  ctx.fillRect(0, y, W, h);

  // Subtle top bevel hairline
  ctx.fillStyle = 'rgba(255, 248, 214, 0.55)';
  ctx.fillRect(0, y, W, 2.5);

  // Center Botsville geometric crest
  drawBotsvilleCrest(ctx, W / 2, y + h / 2 + 1, '#121318');

  // Left athletic italic tracked phrase
  const leftPhrase = options.tournamentName.toUpperCase();
  drawMetallicTrackedText(
    ctx,
    leftPhrase,
    W / 2 - 74,
    y + h / 2 + 2,
    'italic 800 44px BotsvilleCondensed, sans-serif',
    3.4,
    760,
    '#111216',
    {
      align: 'right',
      hardShadowColor: 'rgba(255, 246, 200, 0.42)',
      hardShadowY: 2,
    },
  );

  // Right athletic italic tracked phrase (channel or season callout)
  const channel = options.channel.trim();
  const rightPhrase = channel
    ? `LIVE ON ${channel.toUpperCase()}`
    : `${(options.seasonName.trim() || 'ALL TIMES GMT').toUpperCase()}${totalPages > 1 ? ` · ${pageIndex + 1}/${totalPages}` : ' · GMT'}`;
  drawMetallicTrackedText(
    ctx,
    rightPhrase,
    W / 2 + 74,
    y + h / 2 + 2,
    'italic 800 44px BotsvilleCondensed, sans-serif',
    3.4,
    760,
    '#111216',
    {
      align: 'left',
      hardShadowColor: 'rgba(255, 246, 200, 0.42)',
      hardShadowY: 2,
    },
  );
}

export async function renderPlayoffClash16x9(
  options: FixturePosterOptions,
  signal: AbortSignal,
): Promise<FixtureTemplateRenderResult> {
  await loadCorePosterFonts();
  signal.throwIfAborted();

  // Treat all scheduled matches for this graphic as main-event pairs (2 matches per 16:9 broadcast slide)
  const allMatches = [...options.featured, ...options.remaining];
  const slideGroups: FixtureMatch[][] = [];
  for (let i = 0; i < allMatches.length; i += 2) {
    slideGroups.push(allMatches.slice(i, i + 2));
  }
  if (!slideGroups.length) slideGroups.push([]);

  const urls = [
    ...new Set(
      [
        options.logo,
        ...allMatches.flatMap(match => [match.teamA?.logo, match.teamB?.logo]),
        ...Object.values(options.portraits),
      ].filter((url): url is string => Boolean(url)),
    ),
  ];
  const { assets, missing } = await loadPosterAssets(urls, signal);

  try {
    const t = THEMES[options.theme] || THEMES['botsville-obsidian'];
    const dayText = dayHeading(options.dayNumber, options.date);

    const pages = slideGroups.map((slideMatches, pageIndex) => {
      signal.throwIfAborted();
      const canvas = document.createElement('canvas');
      canvas.width = OUT_W;
      canvas.height = OUT_H;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas rendering is unavailable.');
      ctx.scale(OUT_W / W, OUT_H / H);
      ctx.imageSmoothingQuality = 'high';

      // 1. Background + angled Botsville broadcast slashes
      drawBackground(ctx, t, options);

      // 2. Center Top Brand Lockup (Logo + Tournament Name + Gold Playoff Ribbon)
      drawCenterBrandLockup(ctx, assets, options, t);

      const m1 = slideMatches[0];
      const m2 = slideMatches[1];

      // 3. Player Cutouts (Exact z-order, widths, and heights)
      if (m1 && m2) {
        // 4-player composition: outer players behind, inner players larger & in front
        drawPlayerSlot(ctx, assets, m1.teamA, options, -34, 62, 480, 874, t.leftMid, t);
        drawPlayerSlot(ctx, assets, m1.teamB, options, 244, 18, 646, 922, t.leftMid, t);
        drawPlayerSlot(ctx, assets, m2.teamB, options, 1474, 60, 480, 876, t.rightMid, t);
        drawPlayerSlot(ctx, assets, m2.teamA, options, 1030, 14, 646, 926, t.rightMid, t);
      } else if (m1) {
        // 2-player grand main-event composition (1-match playoff day)
        drawPlayerSlot(ctx, assets, m1.teamA, options, 76, 18, 720, 922, t.leftMid, t);
        drawPlayerSlot(ctx, assets, m1.teamB, options, 1124, 18, 720, 922, t.rightMid, t);
      }

      // Soft bottom mist behind match cards so player cutouts fade smoothly into the lower bar
      const mist = ctx.createLinearGradient(0, 710, 0, 960);
      mist.addColorStop(0, `rgba(${t.mistColor}, 0)`);
      mist.addColorStop(0.55, `rgba(${t.mistColor}, 0.72)`);
      mist.addColorStop(1, `rgba(${t.mistColor}, 0.98)`);
      ctx.fillStyle = mist;
      ctx.fillRect(0, 710, W, 250);

      // 4. Floating Crisp White Player IGN + Colored MLBB Role Icon Plates
      const plateInfo = (team: FixtureTeam | null) => {
        const meta = team ? options.portraitMeta?.[team.id] : undefined;
        return {
          label: meta?.ign || team?.tag || team?.name || 'TBD',
          role: meta?.role,
        };
      };

      if (m1 && m2) {
        const p1 = plateInfo(m1.teamA);
        const p2 = plateInfo(m1.teamB);
        const p3 = plateInfo(m2.teamA);
        const p4 = plateInfo(m2.teamB);
        drawPlayerPlate(ctx, 18, 470, 'left', p1.label, p1.role, t);
        drawPlayerPlate(ctx, 610, 588, 'left', p2.label, p2.role, t);
        drawPlayerPlate(ctx, 1046, 596, 'right', p3.label, p3.role, t);
        drawPlayerPlate(ctx, 1656, 472, 'right', p4.label, p4.role, t);
      } else if (m1) {
        const p1 = plateInfo(m1.teamA);
        const p2 = plateInfo(m1.teamB);
        drawPlayerPlate(ctx, 168, 560, 'left', p1.label, p1.role, t);
        drawPlayerPlate(ctx, 1506, 560, 'right', p2.label, p2.role, t);
      }

      // 5. Interlocking Lower Matchup Cards + Center Gold DAY Trapezoid
      const stageSummary = summarizePlayoffStages(slideMatches, options.groupLabel);
      if (m1 && m2) {
        drawMatchCard2Up(ctx, m1, pageIndex * 2, assets, 62, 748, 636, 182, t);
        drawMatchCard2Up(ctx, m2, pageIndex * 2 + 1, assets, 1222, 748, 636, 182, t);
        drawCenterDayTrapezoid(ctx, dayText, stageSummary, t);
      } else if (m1) {
        drawSingleMainEventBar(ctx, m1, dayText, stageSummary, assets, t);
      }

      // 6. Full-Width Metallic Gold Footer Bar
      drawFooterBar(ctx, options, pageIndex, slideGroups.length, t);

      return canvas;
    });

    return { canvas: pages[0], pages, missingAssets: missing };
  } finally {
    assets.forEach(image => image.close());
  }
}
