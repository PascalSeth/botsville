import { NextRequest } from 'next/server';
import { requireAdmin, apiError, apiSuccess } from '@/lib/api-utils';
import { prisma } from '@/lib/prisma';
import { rebuildTournamentGroupStandings } from '@/lib/tournament-standings';

export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin('TOURNAMENT_ADMIN');
    const { id } = await params;
    const tournament = await prisma.tournament.findUnique({ where: { id }, select: { deletedAt: true } });
    if (!tournament || tournament.deletedAt) return apiError('Tournament not found', 404);
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM tournaments WHERE id = ${id} FOR UPDATE`;
      return rebuildTournamentGroupStandings(tx, id);
    }, { isolationLevel: 'Serializable', timeout: 30000 });
    return apiSuccess({ message: 'Group standings recalculated from recorded results.', ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to recalculate standings';
    if (message.includes('Unauthorized')) return apiError(message, 401);
    if (message.includes('Forbidden')) return apiError(message, 403);
    return apiError(message, 500);
  }
}
