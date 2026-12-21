import type { DoubleElimMatch } from '@/app/components/sections/DoubleElimBracket';

export interface BracketExportOptions {
  title: string;
  subtitle?: string;
  matches: DoubleElimMatch[];
}

const ROUTES: Record<number, { winTo: number | 'CHAMPION'; loseTo: number | 'ELIMINATED'; aLabel: string; bLabel: string; aIsDrop?: boolean; bIsDrop?: boolean }> = {
  1: { winTo: 7, loseTo: 5, aLabel: 'Seed #1', bLabel: 'Seed #8' },
  2: { winTo: 7, loseTo: 5, aLabel: 'Seed #5', bLabel: 'Seed #4' },
  3: { winTo: 8, loseTo: 6, aLabel: 'Seed #3', bLabel: 'Seed #6' },
  4: { winTo: 8, loseTo: 6, aLabel: 'Seed #7', bLabel: 'Seed #2' },
  5: { winTo: 9, loseTo: 'ELIMINATED', aLabel: 'Loser of 1', bLabel: 'Loser of 2', aIsDrop: true, bIsDrop: true },
  6: { winTo: 10, loseTo: 'ELIMINATED', aLabel: 'Loser of 3', bLabel: 'Loser of 4', aIsDrop: true, bIsDrop: true },
  7: { winTo: 11, loseTo: 10, aLabel: 'Winner of 1', bLabel: 'Winner of 2' },
  8: { winTo: 11, loseTo: 9, aLabel: 'Winner of 3', bLabel: 'Winner of 4' },
  9: { winTo: 12, loseTo: 'ELIMINATED', aLabel: 'Loser of 8', bLabel: 'Winner of 5', aIsDrop: true },
  10: { winTo: 12, loseTo: 'ELIMINATED', aLabel: 'Loser of 7', bLabel: 'Winner of 6', aIsDrop: true },
  11: { winTo: 14, loseTo: 13, aLabel: 'Winner of 7', bLabel: 'Winner of 8' },
  12: { winTo: 13, loseTo: 'ELIMINATED', aLabel: 'Winner of 9', bLabel: 'Winner of 10' },
  13: { winTo: 14, loseTo: 'ELIMINATED', aLabel: 'Loser of 11', bLabel: 'Winner of 12', aIsDrop: true },
  14: { winTo: 'CHAMPION', loseTo: 'ELIMINATED', aLabel: 'Winner of 11', bLabel: 'Winner of 13' },
  15: { winTo: 'CHAMPION', loseTo: 'ELIMINATED', aLabel: 'Bracket Reset', bLabel: '(If necessary)' },
};

const DEFAULT_BO: Record<number, number> = {
  1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3, 9: 3, 10: 3,
  11: 5, 12: 5, 13: 5, 14: 7, 15: 7,
};

function fmtDate(iso?: string) {
  if (!iso) return 'TBD';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'TBD';
  const day = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Accra' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Accra' });
  return `${day} · ${time}`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) {
    out = out.slice(0, -1);
  }
  return out + '…';
}

function loadSafeImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 3500);
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = url;
  });
}

function getOutcome(m?: DoubleElimMatch) {
  if (!m) return { isLive: false, isDone: false, aWon: false, bWon: false };
  const isLive = m.status === 'LIVE';
  const isDone = m.status === 'COMPLETED' || m.status === 'FORFEITED';
  const aId = m.teamA?.id ?? null;
  const bId = m.teamB?.id ?? null;
  const aWon = Boolean(isDone && aId && (m.winnerId === aId || m.scoreA > m.scoreB));
  const bWon = Boolean(isDone && bId && (m.winnerId === bId || m.scoreB > m.scoreA));
  return { isLive, isDone, aWon, bWon };
}

export async function exportDoubleElimBracketPng({ title, subtitle, matches }: BracketExportOptions): Promise<void> {
  const W = 2400;
  const H = 1380;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const byPos = new Map<number, DoubleElimMatch>();
  const logoUrls = new Set<string>();
  for (const m of matches) {
    if (m.bracketPosition) byPos.set(m.bracketPosition, m);
    if (m.teamA?.logo) logoUrls.add(m.teamA.logo);
    if (m.teamB?.logo) logoUrls.add(m.teamB.logo);
  }

  // Preload logos safely (CORS-protected; falls back to initials if blocked)
  const logoMap = new Map<string, HTMLImageElement>();
  await Promise.all(
    Array.from(logoUrls).map(async (url) => {
      const img = await loadSafeImage(url);
      if (img) logoMap.set(url, img);
    })
  );

  // ── Background ──────────────────────────────────────────────
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0d121a');
  bg.addColorStop(0.55, '#090c11');
  bg.addColorStop(1, '#07090d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient top-right gold glow + bottom-left crimson glow
  const glow1 = ctx.createRadialGradient(W * 0.85, 110, 20, W * 0.85, 110, 620);
  glow1.addColorStop(0, 'rgba(234, 182, 75, 0.14)');
  glow1.addColorStop(1, 'rgba(234, 182, 75, 0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(W * 0.14, H * 0.85, 20, W * 0.14, H * 0.85, 560);
  glow2.addColorStop(0, 'rgba(239, 68, 68, 0.08)');
  glow2.addColorStop(1, 'rgba(239, 68, 68, 0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // Top gold accent bar
  const topBar = ctx.createLinearGradient(0, 0, W, 0);
  topBar.addColorStop(0, '#eab64b');
  topBar.addColorStop(0.5, '#f5d07a');
  topBar.addColorStop(1, '#ef4444');
  ctx.fillStyle = topBar;
  ctx.fillRect(0, 0, W, 6);

  // ── Header ──────────────────────────────────────────────────
  const padX = 88;
  ctx.fillStyle = '#eab64b';
  ctx.font = '800 18px "Segoe UI", Arial, sans-serif';
  ctx.fillText('BOTSVILLE GHANA  ·  DOUBLE ELIMINATION PLAYOFFS  ·  TOP 8', padX, 74);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 44px "Segoe UI", Arial, sans-serif';
  ctx.fillText(title.toUpperCase(), padX, 126);

  if (subtitle) {
    ctx.fillStyle = '#9aa6a4';
    ctx.font = '600 22px "Segoe UI", Arial, sans-serif';
    ctx.fillText(subtitle, padX, 160);
  }

  // Legend pills top right
  const legendItems = [
    { label: 'BO3 · EARLY ROUNDS', bg: 'rgba(16,185,129,0.14)', border: 'rgba(16,185,129,0.45)', color: '#34d399' },
    { label: 'BO5 · FINALS', bg: 'rgba(234,182,75,0.14)', border: 'rgba(234,182,75,0.5)', color: '#f3c86a' },
    { label: 'BO7 · GRAND FINAL', bg: 'rgba(239,68,68,0.16)', border: 'rgba(239,68,68,0.55)', color: '#f87171' },
  ];
  let lx = W - padX;
  ctx.font = '800 16px "Segoe UI", Arial, sans-serif';
  for (let i = legendItems.length - 1; i >= 0; i--) {
    const item = legendItems[i];
    const tw = ctx.measureText(item.label).width;
    const pw = tw + 28;
    lx -= pw;
    roundRect(ctx, lx, 84, pw, 36, 7);
    ctx.fillStyle = item.bg;
    ctx.fill();
    ctx.strokeStyle = item.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = item.color;
    ctx.fillText(item.label, lx + 14, 108);
    lx -= 12;
  }

  // Divider below header
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, 186);
  ctx.lineTo(W - padX, 186);
  ctx.stroke();

  // ── Layout Coordinates ──────────────────────────────────────
  const colW = 470;
  const colGap = 114;
  const colX = [
    padX + 26,
    padX + 26 + (colW + colGap),
    padX + 26 + (colW + colGap) * 2,
    padX + 26 + (colW + colGap) * 3,
  ];
  const cardH = 114;

  // Section header helper
  const drawSectionHeader = (label: string, note: string, y: number, color: string) => {
    ctx.fillStyle = color;
    ctx.font = '800 18px "Segoe UI", Arial, sans-serif';
    ctx.fillText(label, padX, y);
    ctx.fillStyle = '#7b8786';
    ctx.font = '600 16px "Segoe UI", Arial, sans-serif';
    const nw = ctx.measureText(note).width;
    ctx.fillText(note, W - padX - nw, y);
  };

  // Column header helper
  const drawColHeader = (x: number, y: number, label: string, bo: number, isGf = false) => {
    roundRect(ctx, x, y, colW, 38, 7);
    ctx.fillStyle = isGf ? 'rgba(234,182,75,0.14)' : 'rgba(255,255,255,0.04)';
    ctx.fill();
    ctx.strokeStyle = isGf ? 'rgba(234,182,75,0.5)' : 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = isGf ? '#fde68a' : '#c3ccca';
    ctx.font = '800 15px "Segoe UI", Arial, sans-serif';
    ctx.fillText(label.toUpperCase(), x + 14, y + 24);

    const boText = `BO${bo}`;
    ctx.font = '800 13px "Segoe UI", Arial, sans-serif';
    const bw = ctx.measureText(boText).width + 18;
    const bx = x + colW - bw - 10;
    roundRect(ctx, bx, y + 8, bw, 22, 4);
    ctx.fillStyle = bo >= 7 ? 'rgba(239,68,68,0.2)' : bo >= 5 ? 'rgba(234,182,75,0.18)' : 'rgba(16,185,129,0.16)';
    ctx.fill();
    ctx.fillStyle = bo >= 7 ? '#f87171' : bo >= 5 ? '#f3c86a' : '#34d399';
    ctx.fillText(boText, bx + 9, y + 23);
  };

  // Card drawer
  const drawMatchCard = (num: number, x: number, y: number) => {
    const m = byPos.get(num);
    const route = ROUTES[num];
    const bo = m?.bestOf ?? DEFAULT_BO[num] ?? 3;
    const { isLive, isDone, aWon, bWon } = getOutcome(m);
    const isGf = num === 14 || num === 15;
    const isElim = route.loseTo === 'ELIMINATED';

    // Match number on the left
    ctx.fillStyle = isGf ? '#eab64b' : '#7b8786';
    ctx.font = '800 17px monospace';
    const numStr = String(num);
    const nw = ctx.measureText(numStr).width;
    ctx.fillText(numStr, x - 12 - nw, y + cardH / 2 + 6);

    // Card frame
    roundRect(ctx, x, y, colW, cardH, 10);
    ctx.fillStyle = isGf ? '#17151a' : '#131820';
    ctx.fill();
    ctx.strokeStyle = isLive
      ? '#ef4444'
      : isGf
      ? 'rgba(234,182,75,0.6)'
      : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = isGf || isLive ? 2 : 1.5;
    ctx.stroke();

    // Top meta strip (30px)
    ctx.save();
    roundRect(ctx, x, y, colW, cardH, 10);
    ctx.clip();

    ctx.fillStyle = '#0e1218';
    ctx.fillRect(x, y, colW, 30);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y + 30);
    ctx.lineTo(x + colW, y + 30);
    ctx.stroke();

    ctx.fillStyle = isLive ? '#f87171' : '#8d9998';
    ctx.font = '700 13px "Segoe UI", Arial, sans-serif';
    ctx.fillText(isLive ? '● LIVE NOW' : fmtDate(m?.scheduledAt), x + 12, y + 20);

    const boLabel = `BO${bo}`;
    ctx.font = '800 12px "Segoe UI", Arial, sans-serif';
    const boW = ctx.measureText(boLabel).width + 14;
    const boX = x + colW - boW - 8;
    roundRect(ctx, boX, y + 6, boW, 18, 4);
    ctx.fillStyle = bo >= 7 ? 'rgba(239,68,68,0.22)' : bo >= 5 ? 'rgba(234,182,75,0.2)' : 'rgba(16,185,129,0.18)';
    ctx.fill();
    ctx.fillStyle = bo >= 7 ? '#fca5a5' : bo >= 5 ? '#f5d07a' : '#6ee7b7';
    ctx.fillText(boLabel, boX + 7, y + 19);

    // Draw 2 team rows (42px each)
    const rows = [
      {
        team: m?.teamA?.id ? m.teamA : null,
        score: m?.scoreA ?? 0,
        won: aWon,
        dropped: Boolean(isDone && bWon && !isElim),
        eliminated: Boolean(isDone && bWon && isElim),
        placeholder: route.aLabel,
        isDropSlot: route.aIsDrop,
      },
      {
        team: m?.teamB?.id ? m.teamB : null,
        score: m?.scoreB ?? 0,
        won: bWon,
        dropped: Boolean(isDone && aWon && !isElim),
        eliminated: Boolean(isDone && aWon && isElim),
        placeholder: route.bLabel,
        isDropSlot: route.bIsDrop,
      },
    ];

    rows.forEach((r, idx) => {
      const ry = y + 30 + idx * 42;
      if (idx === 1) {
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.beginPath();
        ctx.moveTo(x, ry);
        ctx.lineTo(x + colW, ry);
        ctx.stroke();
      }

      // Row tint
      if (r.won) {
        ctx.fillStyle = isGf ? 'rgba(234,182,75,0.22)' : 'rgba(16,185,129,0.16)';
        ctx.fillRect(x, ry, colW, 42);
      } else if (r.eliminated) {
        ctx.fillStyle = 'rgba(239,68,68,0.14)';
        ctx.fillRect(x, ry, colW, 42);
      } else if (r.dropped) {
        ctx.fillStyle = 'rgba(249,115,22,0.12)';
        ctx.fillRect(x, ry, colW, 42);
      } else if (r.isDropSlot && !r.team) {
        ctx.fillStyle = 'rgba(249,115,22,0.06)';
        ctx.fillRect(x, ry, colW, 42);
      }

      // Seed box (38px)
      ctx.fillStyle = r.won
        ? isGf ? 'rgba(234,182,75,0.34)' : 'rgba(16,185,129,0.26)'
        : r.eliminated
        ? 'rgba(239,68,68,0.24)'
        : r.dropped
        ? 'rgba(249,115,22,0.24)'
        : '#1b222c';
      ctx.fillRect(x, ry, 38, 42);

      ctx.fillStyle = r.team?.seed ? '#e6ece8' : r.isDropSlot ? '#fb923c' : '#566261';
      ctx.font = '800 15px monospace';
      const seedStr = r.team?.seed ? String(r.team.seed) : r.isDropSlot ? '↓' : '';
      const sw = ctx.measureText(seedStr).width;
      ctx.fillText(seedStr, x + (38 - sw) / 2, ry + 26);

      // Logo (if present and loaded)
      let nameX = x + 50;
      if (r.team) {
        const logoImg = r.team.logo ? logoMap.get(r.team.logo) : undefined;
        if (logoImg) {
          ctx.save();
          if (r.eliminated) ctx.globalAlpha = 0.45;
          ctx.drawImage(logoImg, x + 48, ry + 9, 24, 24);
          ctx.restore();
        } else {
          roundRect(ctx, x + 48, ry + 9, 24, 24, 4);
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fill();
          ctx.fillStyle = '#9aa6a4';
          ctx.font = '800 10px monospace';
          const abbr = r.team.tag.slice(0, 2).toUpperCase();
          ctx.fillText(abbr, x + 53, ry + 25);
        }
        nameX = x + 82;
      }

      // Outcome pill (if done)
      let badgeWidth = 0;
      const badgeLabel = r.won ? (isGf ? 'CHAMP' : 'WIN') : r.eliminated ? 'ELIM' : r.dropped ? `↓ M${route.loseTo}` : '';
      if (badgeLabel) {
        ctx.font = '900 11px "Segoe UI", Arial, sans-serif';
        badgeWidth = ctx.measureText(badgeLabel).width + 14;
        const bx = x + colW - 44 - badgeWidth - 8;
        roundRect(ctx, bx, ry + 11, badgeWidth, 20, 4);
        ctx.fillStyle = r.won
          ? isGf ? '#eab64b' : 'rgba(16,185,129,0.28)'
          : r.eliminated
          ? 'rgba(239,68,68,0.28)'
          : 'rgba(249,115,22,0.26)';
        ctx.fill();
        ctx.fillStyle = r.won
          ? isGf ? '#120d03' : '#6ee7b7'
          : r.eliminated
          ? '#fca5a5'
          : '#fdba74';
        ctx.fillText(badgeLabel, bx + 7, ry + 25);
      }

      // Team name or placeholder
      const maxNameW = colW - (nameX - x) - 52 - (badgeWidth ? badgeWidth + 12 : 0);
      ctx.font = r.team ? '800 16px "Segoe UI", Arial, sans-serif' : 'italic 600 15px "Segoe UI", Arial, sans-serif';
      ctx.fillStyle = r.eliminated
        ? '#9d7d80'
        : r.team
        ? '#f3f6f2'
        : r.isDropSlot
        ? '#fdba74'
        : '#748180';
      const displayText = truncateText(ctx, r.team ? r.team.name.toUpperCase() : r.placeholder, maxNameW);
      ctx.fillText(displayText, nameX, ry + 26);

      // Crimson strike-through on eliminated team
      if (r.eliminated && r.team) {
        const tw = ctx.measureText(displayText).width;
        ctx.strokeStyle = 'rgba(239,68,68,0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(nameX, ry + 21);
        ctx.lineTo(nameX + tw, ry + 21);
        ctx.stroke();
      }

      // Score box (44px right)
      ctx.fillStyle = r.won
        ? isGf ? 'rgba(234,182,75,0.34)' : 'rgba(16,185,129,0.28)'
        : r.eliminated
        ? 'rgba(239,68,68,0.18)'
        : r.dropped
        ? 'rgba(249,115,22,0.16)'
        : '#0f141b';
      ctx.fillRect(x + colW - 44, ry, 44, 42);

      const scoreText = isLive || isDone ? String(r.score) : '–';
      ctx.fillStyle = r.won ? (isGf ? '#fde047' : '#6ee7b7') : r.eliminated ? '#f87171' : '#8b9796';
      ctx.font = '800 18px monospace';
      const scW = ctx.measureText(scoreText).width;
      ctx.fillText(scoreText, x + colW - 44 + (44 - scW) / 2, ry + 27);
    });

    ctx.restore();
  };

  // Connector helpers
  const drawFork = (x1: number, yTop: number, yBot: number, x2: number, yMid: number, done: boolean) => {
    const midX = x1 + (x2 - x1) / 2;
    ctx.strokeStyle = done ? '#34d399' : 'rgba(255,255,255,0.24)';
    ctx.lineWidth = done ? 2.5 : 2;
    ctx.beginPath();
    ctx.moveTo(x1, yTop);
    ctx.lineTo(midX, yTop);
    ctx.lineTo(midX, yBot);
    ctx.lineTo(x1, yBot);
    ctx.moveTo(midX, yMid);
    ctx.lineTo(x2, yMid);
    ctx.stroke();
  };

  const drawStraight = (x1: number, y: number, x2: number, done: boolean) => {
    ctx.strokeStyle = done ? '#34d399' : 'rgba(255,255,255,0.24)';
    ctx.lineWidth = done ? 2.5 : 2;
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
  };

  // ── UPPER BRACKET ───────────────────────────────────────────
  drawSectionHeader('UPPER BRACKET', '1ST VS 8TH · 4TH VS 5TH · 3RD VS 6TH · 2ND VS 7TH', 224, '#eab64b');
  drawColHeader(colX[0], 242, 'Upper Quarterfinals', 3);
  drawColHeader(colX[1], 242, 'Upper Semifinals', 3);
  drawColHeader(colX[2], 242, 'Upper Final', 5);
  drawColHeader(colX[3], 242, 'Grand Final', 7, true);

  const ubY1 = [298, 428, 578, 708];
  const ubY2 = [
    (ubY1[0] + ubY1[1]) / 2,
    (ubY1[2] + ubY1[3]) / 2,
  ];
  const ubY3 = (ubY2[0] + ubY2[1]) / 2;

  drawMatchCard(1, colX[0], ubY1[0]);
  drawMatchCard(2, colX[0], ubY1[1]);
  drawMatchCard(3, colX[0], ubY1[2]);
  drawMatchCard(4, colX[0], ubY1[3]);
  drawMatchCard(7, colX[1], ubY2[0]);
  drawMatchCard(8, colX[1], ubY2[1]);
  drawMatchCard(11, colX[2], ubY3);
  drawMatchCard(14, colX[3], ubY3);

  const half = cardH / 2;
  drawFork(colX[0] + colW, ubY1[0] + half, ubY1[1] + half, colX[1] - 24, ubY2[0] + half, getOutcome(byPos.get(1)).isDone && getOutcome(byPos.get(2)).isDone);
  drawFork(colX[0] + colW, ubY1[2] + half, ubY1[3] + half, colX[1] - 24, ubY2[1] + half, getOutcome(byPos.get(3)).isDone && getOutcome(byPos.get(4)).isDone);
  drawFork(colX[1] + colW, ubY2[0] + half, ubY2[1] + half, colX[2] - 24, ubY3 + half, getOutcome(byPos.get(7)).isDone && getOutcome(byPos.get(8)).isDone);
  drawStraight(colX[2] + colW, ubY3 + half, colX[3] - 24, getOutcome(byPos.get(11)).isDone);

  // ── DROP-DOWN BRIDGE ────────────────────────────────────────
  const bridgeY = 868;
  ctx.strokeStyle = 'rgba(249,115,22,0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, bridgeY);
  ctx.lineTo(W - padX, bridgeY);
  ctx.stroke();

  const bridgeLabel = '↓  UPPER BRACKET LOSERS DROP DOWN  ·  LOWER BRACKET LOSS = ELIMINATION';
  ctx.font = '800 14px "Segoe UI", Arial, sans-serif';
  const blW = ctx.measureText(bridgeLabel).width + 36;
  const blX = (W - blW) / 2;
  roundRect(ctx, blX, bridgeY - 16, blW, 32, 16);
  ctx.fillStyle = '#18110c';
  ctx.fill();
  ctx.strokeStyle = 'rgba(249,115,22,0.55)';
  ctx.stroke();
  ctx.fillStyle = '#fb923c';
  ctx.fillText(bridgeLabel, blX + 18, bridgeY + 5);

  // ── LOWER BRACKET ───────────────────────────────────────────
  drawSectionHeader('LOWER BRACKET · ELIMINATION ZONE', 'CROSS-SEEDED: L(M8) → M9  ·  L(M7) → M10  ·  L(M11) → M13', 922, '#f87171');
  drawColHeader(colX[0], 940, 'Lower Round 1', 3);
  drawColHeader(colX[1], 940, 'Lower Quarterfinals', 3);
  drawColHeader(colX[2], 940, 'Lower Semifinal', 5);
  drawColHeader(colX[3], 940, 'Lower Final', 5);

  const lbY1 = [996, 1138];
  const lbMid = (lbY1[0] + lbY1[1]) / 2;

  drawMatchCard(5, colX[0], lbY1[0]);
  drawMatchCard(6, colX[0], lbY1[1]);
  drawMatchCard(9, colX[1], lbY1[0]);
  drawMatchCard(10, colX[1], lbY1[1]);
  drawMatchCard(12, colX[2], lbMid);
  drawMatchCard(13, colX[3], lbMid);

  drawStraight(colX[0] + colW, lbY1[0] + half, colX[1] - 24, getOutcome(byPos.get(5)).isDone);
  drawStraight(colX[0] + colW, lbY1[1] + half, colX[1] - 24, getOutcome(byPos.get(6)).isDone);
  drawFork(colX[1] + colW, lbY1[0] + half, lbY1[1] + half, colX[2] - 24, lbMid + half, getOutcome(byPos.get(9)).isDone && getOutcome(byPos.get(10)).isDone);
  drawStraight(colX[2] + colW, lbMid + half, colX[3] - 24, getOutcome(byPos.get(12)).isDone);

  // ── Footer ──────────────────────────────────────────────────
  ctx.fillStyle = '#5f6b6a';
  ctx.font = '700 14px "Segoe UI", Arial, sans-serif';
  ctx.fillText('BOTSVILLE ESPORTS GHANA  ·  ALL TIMES IN GMT (ACCRA)', padX, H - 34);
  const stamp = `EXPORTED ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).toUpperCase()}`;
  const stW = ctx.measureText(stamp).width;
  ctx.fillText(stamp, W - padX - stW, H - 34);

  // Trigger download
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'playoffs-bracket';
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Failed to generate PNG');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slug}-bracket.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
