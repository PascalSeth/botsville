import type { StandingRow, StandingVariant } from './StandingsTable';
import { optimizeImageUrl } from '@/lib/image-utils';

interface ExportOptions {
  rows: StandingRow[];
  label: string;
  context: string;
  variant: StandingVariant;
}

// Load only CORS-readable images so a third-party logo cannot taint the PNG.
async function loadLogo(source: string | null): Promise<ImageBitmap | null> {
  if (!source) return null;
  try {
    const response = await fetch(optimizeImageUrl(source, { width: 120, quality: 90 }), {
      mode: 'cors', signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    return await createImageBitmap(await response.blob());
  } catch {
    return null;
  }
}

function wrapText(ctx: CanvasRenderingContext2D, value: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of value.trim().split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= width) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const character of word) {
      if (line && ctx.measureText(line + character).width > width) {
        lines.push(line);
        line = '';
      }
      line += character;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

export async function exportStandingsPng({ rows, label, context, variant }: ExportOptions) {
  if (!rows.length) throw new Error('There are no standings to export.');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image export is unavailable in this browser.');

  // The export has its own fixed-width layout, independent of screen size,
  // scrolling, expanded details, navigation, and other page controls.
  const width = 1080;
  const margin = 36;
  const tableWidth = width - margin * 2;
  ctx.font = '600 18px Arial, sans-serif';
  const contextLines = wrapText(ctx, label === context ? context : `${context} · ${label}`, 820);
  const headerY = 180 + contextLines.length * 24;
  ctx.font = '700 22px Arial, sans-serif';
  const entries = rows.map(row => {
    const lines = wrapText(ctx, row.team.name.toUpperCase(), 480);
    return { row, lines, height: Math.max(58, lines.length * 25 + 20) };
  });
  const tableBottom = headerY + 44 + entries.reduce((sum, entry) => sum + entry.height, 0);
  canvas.width = width;
  canvas.height = tableBottom + 100;

  const [brand, ...logos] = await Promise.all([
    loadLogo('/mlbb_logo.png'), ...rows.map(row => loadLogo(row.team.logo)),
  ]);
  const missingLogos = rows.filter((row, index) => row.team.logo && !logos[index]).length;
  const gold = '#eab64b';

  function text(value: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', weight = 600, maxWidth?: number) {
    ctx!.font = `${weight} ${size}px Arial, sans-serif`;
    ctx!.fillStyle = color;
    ctx!.textAlign = align;
    ctx!.textBaseline = 'middle';
    ctx!.fillText(value, x, y, maxWidth);
  }

  function drawLogo(logo: ImageBitmap | null, x: number, y: number, size: number, initials: string) {
    if (logo) {
      const ratio = Math.min(size / logo.width, size / logo.height);
      const w = logo.width * ratio;
      const h = logo.height * ratio;
      ctx!.drawImage(logo, x + (size - w) / 2, y + (size - h) / 2, w, h);
    } else {
      ctx!.fillStyle = '#252932';
      ctx!.fillRect(x, y, size, size);
      text(initials.slice(0, 3), x + size / 2, y + size / 2, 14, '#c7ccd6', 'center');
    }
  }

  try {
    ctx.fillStyle = '#090b10';
    ctx.fillRect(0, 0, width, canvas.height);
    ctx.fillStyle = '#12151d';
    ctx.beginPath();
    ctx.moveTo(780, 0); ctx.lineTo(width, 0); ctx.lineTo(width, headerY - 25); ctx.lineTo(620, headerY - 25); ctx.closePath(); ctx.fill();
    ctx.fillStyle = gold;
    ctx.fillRect(margin, 0, 100, 4);
    drawLogo(brand, margin, 28, 48, 'BV');
    text('BOTSVILLE', 98, 44, 18, '#f3f3f5', 'left', 800);
    text('MOBILE LEGENDS · GHANA', 98, 66, 11, '#9299a8');
    text('TEAM STANDINGS', margin, 121, 43, '#f3f3f5', 'left', 900);
    contextLines.forEach((line, index) => text(line, margin, 164 + index * 24, 18, gold));
    text(String(rows.length).padStart(2, '0'), width - margin, 117, 32, gold, 'right', 800);
    text('TEAMS', width - margin, 145, 12, '#9299a8', 'right');

    ctx.fillStyle = '#211d16';
    ctx.fillRect(margin, headerY, tableWidth, 44);
    ctx.fillStyle = gold;
    ctx.fillRect(margin, headerY, tableWidth, 2);
    const columns = { rank: 76, team: 178, wins: 748, losses: 824, third: 900, points: 992 };
    const thirdLabel = variant === 'group' ? 'D' : variant === 'overview' ? 'TIER' : 'FF';
    text('#', columns.rank, headerY + 24, 14, '#b8b9be', 'center');
    text('TEAM', columns.team, headerY + 24, 14, '#b8b9be');
    for (const [name, x] of [['W', columns.wins], ['L', columns.losses], [thirdLabel, columns.third], ['PTS', columns.points]] as const) {
      text(name, x, headerY + 24, 14, name === 'PTS' ? gold : '#b8b9be', 'center');
    }
    let y = headerY + 44;
    entries.forEach(({ row, lines, height }, index) => {
      const centerY = y + height / 2;
      ctx.fillStyle = index % 2 ? '#101319' : '#15181f';
      ctx.fillRect(margin, y, tableWidth, height);
      if (row.rank === 1) { ctx.fillStyle = gold; ctx.fillRect(margin, y, 3, height); }
      const change = variant === 'season' && row.previousRank ? row.previousRank - row.rank : 0;
      text(String(row.rank), columns.rank, centerY - (change ? 5 : 0), 22, row.rank <= 3 ? gold : '#c4c8d1', 'center', 800);
      if (change) text(`${change > 0 ? '↑' : '↓'} ${Math.abs(change)}`, columns.rank, centerY + 17, 12, change > 0 ? '#6bdd9b' : '#ff7a86', 'center');
      drawLogo(logos[index], 115, centerY - 22, 44, row.team.tag || row.team.name);
      lines.forEach((line, lineIndex) => text(line, columns.team, centerY + (lineIndex - (lines.length - 1) / 2) * 25, 22, '#edf0f5', 'left', 700));
      text(String(row.wins), columns.wins, centerY, 22, '#ecedf0', 'center', 700, 68);
      text(String(row.losses), columns.losses, centerY, 22, '#9aa1af', 'center', 600, 68);
      const third = variant === 'group' ? row.draws ?? 0 : variant === 'overview' ? row.tier === 'S_PLUS' ? 'S+' : row.tier || '—' : row.forfeits ?? 0;
      text(String(third), columns.third, centerY, 20, '#9aa1af', 'center', 600, 68);
      ctx.fillStyle = '#eab64b10';
      ctx.fillRect(946, y + 6, 92, height - 12);
      text(row.points.toLocaleString(), columns.points, centerY, 27, gold, 'center', 800, 80);
      ctx.fillStyle = '#ffffff0c';
      ctx.fillRect(margin, y + height - 1, tableWidth, 1);
      y += height;
    });
    ctx.strokeStyle = '#2b2f38';
    ctx.strokeRect(margin + .5, headerY + .5, tableWidth - 1, tableBottom - headerY - 1);
    const stage = variant === 'group' ? 'GROUP STAGE' : variant === 'monthly' ? 'MONTHLY RANKINGS' : variant === 'overview' ? 'TEAM OVERVIEW' : 'SEASON RANKINGS';
    text(stage, margin, tableBottom + 33, 12, gold);
    text(`W  Wins    L  Losses    ${thirdLabel}  ${variant === 'group' ? 'Draws' : variant === 'overview' ? 'Season tier' : 'Forfeits'}    PTS  Points`, margin, tableBottom + 62, 12, '#9299a8');
    text(`EXPORTED ${new Date().toISOString().slice(0, 10)}`, width - margin, tableBottom + 33, 11, '#9299a8', 'right');
    text('BOTSVILLE · MLBB GHANA', width - margin, tableBottom + 62, 11, '#9299a8', 'right');

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(result => result ? resolve(result) : reject(new Error('Could not create the PNG. Please try again.')), 'image/png');
    });
    const nameParts = label === context ? [context, 'standings'] : [context, label, 'standings'];
    const slug = nameParts.join('-').normalize('NFKD').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().replace(/^botsville-/, '').slice(0, 150);
    const filename = `botsville-${slug}.png`;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return { missingLogos };
  } finally {
    brand?.close();
    logos.forEach(logo => logo?.close());
  }
}
