import {
  normalizePlayerName,
  suggestPlayers,
  type StatsPlayer,
  type MatchSide,
} from "./match-performance";

export type OcrWord = {
  text: string;
  confidence: number;
  bbox: { x0: number; x1: number; y0: number; y1: number };
};
export type OcrRow = {
  name: string;
  hero: string;
  kills: number | "";
  deaths: number | "";
  assists: number | "";
  isMvp: boolean;
  side: MatchSide;
  confidence: number;
  raw: string;
  sourceImage?: string;
};

/** Keep the screenshot row and its numbers together even when no roster name matches. */
export function matchScoreboardRows(
  rows: OcrRow[],
  players: StatsPlayer[],
  teamAId: string,
  teamBId: string | null,
) {
  return rows.map((row) => {
    const teamId = row.side === "BLUE" ? teamAId : teamBId;
    const player = suggestPlayers(
      row.name,
      players.filter((player) => player.teamId === teamId),
    ).selected;
    return {
      ...row,
      hero: "",
      sourceName: row.name,
      name: player?.ign ?? row.name,
      playerId: player?.id ?? "",
      role: player?.role ?? "",
    };
  });
}

/** Agreement is evidence, not a guarantee. A conflict or weak read needs manual entry. */
export function agreeStatReads(
  reads: { text: string; confidence: number }[],
): number | "" {
  const confident = reads.filter(
    (read) => read.confidence >= 75 && readStatCell(read.text) !== "",
  );
  if (confident.length < 2) return "";
  const values = new Set(confident.map((read) => readStatCell(read.text)));
  return values.size === 1 ? readStatCell(confident[0].text) : "";
}

/** Relative text cells in the full MLBB post-game screen, including mirrored red-side columns. */
export function mlbbTextCells(row: number, right: boolean) {
  const centerY = 0.244 + row * 0.128;
  const statsX = right ? [0.6398, 0.6599, 0.6798] : [0.3195, 0.3395, 0.3595];
  return {
    name: {
      x: right ? 0.697 : 0.19,
      y: centerY - 0.027,
      width: 0.119,
      height: 0.054,
    },
    stats: statsX.map((x) => ({
      x: x - 0.0101,
      y: centerY - 0.024,
      width: 0.0202,
      height: 0.048,
    })),
  };
}
export function readStatCell(text: string): number | "" {
  const clean = text.trim();
  // Never turn unreadable text into zero or guess merged K/D/A digits.
  return /^\d{1,3}$/.test(clean) ? Number(clean) : "";
}

/** Rejoin text on the same visual row, even when OCR splits table columns into blocks. */
export function groupOcrWords(words: OcrWord[]) {
  const lines: { y: number; height: number; words: OcrWord[] }[] = [];
  for (const word of [...words]
    .filter((word) => word.text.trim())
    .sort((a, b) => a.bbox.y0 + a.bbox.y1 - (b.bbox.y0 + b.bbox.y1))) {
    const y = (word.bbox.y0 + word.bbox.y1) / 2,
      height = word.bbox.y1 - word.bbox.y0;
    const line = lines.find(
      (line) =>
        Math.abs(line.y - y) < Math.max(7, Math.min(line.height, height) * 0.7),
    );
    if (line) line.words.push(word);
    else lines.push({ y, height, words: [word] });
  }
  return lines.map((line) => ({
    ...line,
    words: line.words.sort((a, b) => a.bbox.x0 - b.bbox.x0),
  }));
}

/** Conservative text extraction: unknown names/heroes stay editable; nothing is saved here. */
export function parseScoreboard(
  words: OcrWord[],
  side: MatchSide,
  heroes: string[] = [],
) {
  const lines = groupOcrWords(words);
  const rows: OcrRow[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const raw = line.words
      .map((word) => word.text)
      .join(" ")
      .trim();
    // Slash triples are strongest. A plain K/D/A column row must contain a name before its numbers.
    const slash =
      /(?:^|\s)(\d{1,3})\s*[\/|]\s*(\d{1,3})\s*[\/|]\s*(\d{1,3})(?=\s|$)/.exec(
        raw,
      );
    const columns = /(?:^|\s)(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?=\s|$)/.exec(
      raw,
    );
    const stats = slash ?? columns;
    if (!stats) continue;
    let name = raw.slice(0, stats.index).trim();
    let confidence = Math.min(...line.words.map((word) => word.confidence));
    if (
      !name &&
      slash &&
      index > 0 &&
      line.y - lines[index - 1].y < Math.max(line.height * 3, 55)
    ) {
      name = lines[index - 1].words.map((word) => word.text).join(" ");
      confidence = Math.min(confidence, 65);
    }
    const hero =
      [...heroes]
        .sort((a, b) => b.length - a.length)
        .find((hero) =>
          new RegExp(
            `(?:^|\\s)${hero.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s|$)`,
            "i",
          ).test(name),
        ) ?? "";
    if (hero)
      name = name.replace(
        new RegExp(hero.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"),
        "",
      );
    name = name
      .replace(/\b(?:MVP|gold|silver|bronze)\b/gi, "")
      .replace(/^\s*\d+[.)]\s*/, "")
      .trim();
    if (
      !normalizePlayerName(name) ||
      /^(?:total|team|victory|defeat|kills|deaths|assists|damage|duration|gold|K D A)$/i.test(
        name,
      )
    )
      continue;
    if (name.length > 50) {
      name = name.slice(0, 50);
      confidence = Math.min(confidence, 40);
    }
    rows.push({
      name,
      hero,
      kills: Number(stats[1]),
      deaths: Number(stats[2]),
      assists: Number(stats[3]),
      side,
      confidence: slash ? confidence : Math.min(confidence, 75),
      isMvp: /\bMVP\b/i.test(raw),
      raw,
    });
  }
  return rows;
}
