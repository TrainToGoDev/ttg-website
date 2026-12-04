import { notFound } from 'next/navigation';
import { demoProfiles } from '@/domain/demo';
import { PlayerDashboard } from '@/components/player-dashboard';
import LinkedPlayerPage from '../linked/page';
export default async function PlayerPage({ params }: { params: Promise<{ playerId: string }> }) {
  const { playerId } = await params;
  if (/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(playerId)) return <LinkedPlayerPage />;
  const player = demoProfiles.find(profile=>profile.id===playerId);
  if (!player) notFound();
  return <PlayerDashboard player={player}/>;
}

export function generateStaticParams() { return demoProfiles.map(({ id }) => ({ playerId: id })); }
