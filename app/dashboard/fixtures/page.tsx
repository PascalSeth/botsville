import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth-config';
import { FIXTURE_ROLES } from '@/lib/fixtures';
import FixturesWorkspace from './FixturesWorkspace';

export const metadata = { title: 'Fixtures | Botsville Dashboard' };

export default async function FixturesPage({ searchParams }: { searchParams: Promise<{ tournamentId?: string; date?: string }> }) {
  const session = await auth();
  if (!session?.user?.id) redirect('/login?callbackUrl=/dashboard/fixtures');
  if (!session.user.role || !FIXTURE_ROLES.includes(session.user.role)) redirect('/dashboard');
  const requested = await searchParams;
  return <FixturesWorkspace requestedTournamentId={requested.tournamentId || ''} requestedDate={requested.date || ''} />;
}
