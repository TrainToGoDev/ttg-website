import { notFound } from 'next/navigation';
import { demoProfiles } from '@/domain/demo';
import { PlayerDashboard } from '@/components/player-dashboard';
export default async function PlayerPage({ params }: { params: Promise<{ playerId: string }> }) {
  const { playerId } = await params;
  const player = demoProfiles.find(profile=>profile.id===playerId);
  if (!player) notFound();
  return <PlayerDashboard player={player}/>;
}

export function generateStaticParams() { return demoProfiles.map(({ id }) => ({ playerId: id })); }
export const dynamicParams = false;
