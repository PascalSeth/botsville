import type { FixtureTeam } from '@/lib/fixtures';
import { optimizeImageUrl } from '@/lib/image-utils';

export type Ctx = CanvasRenderingContext2D;

export interface TextLayout {
  lines: string[];
  size: number;
  leading: number;
}

let coreFontPromise: Promise<void> | undefined;

export function loadCorePosterFonts() {
  coreFontPromise ??= Promise.all([
    new FontFace('BotsvilleDisplay', 'url("/fixtures/fonts/Anton-Regular.ttf")'),
    new FontFace('BotsvilleCondensed', 'url("/fixtures/fonts/BarlowCondensed-Bold.ttf")', { weight: '700' }),
    new FontFace('BotsvilleCondensed', 'url("/fixtures/fonts/BarlowCondensed-ExtraBoldItalic.ttf")', { weight: '800', style: 'italic' }),
  ].map(async face => { document.fonts.add(await face.load()); })).then(() => undefined).catch(() => {
    coreFontPromise = undefined;
    throw new Error('The poster fonts could not load. Retry the preview.');
  });
  return coreFontPromise;
}

export function setCondensedFont(ctx: Ctx, size: number, italic = false) {
  ctx.font = `${italic ? 'italic 800' : '700'} ${size}px BotsvilleCondensed, sans-serif`;
}

export function drawText(
  ctx: Ctx,
  value: string,
  x: number,
  y: number,
  size: number,
  width: number,
  italic = false,
  color = '#fff',
  align: CanvasTextAlign = 'center',
) {
  ctx.save();
  setCondensedFont(ctx, size, italic);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value.toUpperCase(), x, y, width);
  ctx.restore();
}

export function drawTrackedText(
  ctx: Ctx,
  value: string,
  x: number,
  y: number,
  size: number,
  spacing: number,
  width: number,
  italic = false,
  color = '#fff',
) {
  ctx.save();
  ctx.font = italic ? `italic 800 ${size}px BotsvilleCondensed, sans-serif` : `800 ${size}px Arial, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  const letters = [...value.toUpperCase()];
  const length = letters.reduce((sum, c) => sum + ctx.measureText(c).width, 0) + Math.max(0, letters.length - 1) * spacing;
  ctx.translate(x, y);
  ctx.scale(Math.min(1, width / Math.max(1, length)), 1);
  let cursor = -length / 2;
  for (const c of letters) {
    ctx.fillText(c, cursor, 0);
    cursor += ctx.measureText(c).width + spacing;
  }
  ctx.restore();
}

export function wrapWords(ctx: Ctx, value: string, width: number): string[] {
  const words = value.toUpperCase().trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function fitText(ctx: Ctx, value: string, width: number, height: number, start = 38, minSize = 10): TextLayout {
  let size = start;
  let lines: string[];
  do {
    setCondensedFont(ctx, size);
    lines = wrapWords(ctx, value, width);
    if (lines.length * size * 1.04 <= height && lines.every(line => ctx.measureText(line).width <= width)) break;
    size--;
  } while (size > minSize);
  return { lines, size, leading: size * 1.04 };
}

export function drawLines(
  ctx: Ctx,
  layout: TextLayout,
  x: number,
  y: number,
  width: number,
  color = '#fff',
  align: CanvasTextAlign = 'center',
) {
  layout.lines.forEach((line, i) => {
    drawText(ctx, line, x, y + (i - (layout.lines.length - 1) / 2) * layout.leading, layout.size, width, false, color, align);
  });
}

export function drawContain(
  ctx: Ctx,
  image: ImageBitmap,
  x: number,
  y: number,
  w: number,
  h: number,
  bottom = false,
) {
  const scale = Math.min(w / image.width, h / image.height);
  const dw = image.width * scale;
  const dh = image.height * scale;
  ctx.drawImage(image, x + (w - dw) / 2, y + (bottom ? h - dh : (h - dh) / 2), dw, dh);
}

export function drawCover(ctx: Ctx, image: ImageBitmap, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / image.width, h / image.height);
  const dw = image.width * scale;
  const dh = image.height * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(image, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

export function drawTeamMark(
  ctx: Ctx,
  assets: Map<string, ImageBitmap>,
  team: FixtureTeam | null,
  x: number,
  y: number,
  size: number,
  strokeColor: string,
  fillColor = '#191717',
) {
  const image = team?.logo ? assets.get(team.logo) : undefined;
  if (image) {
    drawContain(ctx, image, x - size / 2, y - size / 2, size, size);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.43);
  ctx.lineTo(size * 0.36, -size * 0.25);
  ctx.lineTo(size * 0.27, size * 0.22);
  ctx.lineTo(0, size * 0.43);
  ctx.lineTo(-size * 0.27, size * 0.22);
  ctx.lineTo(-size * 0.36, -size * 0.25);
  ctx.closePath();
  ctx.fillStyle = fillColor;
  ctx.fill();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2;
  ctx.stroke();
  drawText(ctx, team?.tag || 'TBD', 0, 0, size * 0.27, size * 0.6);
  ctx.restore();
}

export async function loadPosterAssets(urls: string[], signal: AbortSignal) {
  const assets = new Map<string, ImageBitmap>();
  let missing = 0;
  await Promise.all(urls.map(async url => {
    try {
      const response = await fetch(optimizeImageUrl(url, { width: 1200, quality: 95 }), {
        signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
      });
      if (!response.ok) throw new Error('Image unavailable');
      const image = await createImageBitmap(await response.blob());
      if (signal.aborted) image.close();
      else assets.set(url, image);
    } catch {
      if (!signal.aborted) missing++;
    }
  }));
  if (signal.aborted) {
    assets.forEach(image => image.close());
    signal.throwIfAborted();
  }
  return { assets, missing };
}
