import { notFound } from 'next/navigation';
import LinkedPlayerPage from '../linked/page';

export default async function PlayerPage({ params }: { params: Promise<{ playerId: string }> }) {
  const { playerId } = await params;
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(playerId)) notFound();
  return <LinkedPlayerPage />;
}
