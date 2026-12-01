type ScheduledMatch = {
  id: string;
  scheduledAt: string;
  lobby?: 'LOBBY_A' | 'LOBBY_B';
};

// A full seven-series matchday fits on one page, including both broadcasts.
export const MATCHES_PER_PAGE = 7;

export function getMatchSchedulePage<T extends ScheduledMatch>(matches: T[], requestedPage: number) {
  const totalPages = Math.max(1, Math.ceil(matches.length / MATCHES_PER_PAGE));
  const currentPage = Math.max(1, Math.min(requestedPage, totalPages));
  const offset = (currentPage - 1) * MATCHES_PER_PAGE;
  // Paginate every fixture together so broadcasts cannot disappear on later pages.
  const pageMatches = matches.slice(offset, offset + MATCHES_PER_PAGE);
  const featured = pageMatches.filter(match => match.lobby === 'LOBBY_A')
    .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
  const remaining = pageMatches.filter(match => match.lobby !== 'LOBBY_A');

  return {
    featured,
    remaining,
    currentPage,
    totalPages,
    startIndex: matches.length ? offset + 1 : 0,
    endIndex: Math.min(offset + MATCHES_PER_PAGE, matches.length),
  };
}
