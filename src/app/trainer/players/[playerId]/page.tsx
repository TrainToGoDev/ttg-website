import { notFound, redirect } from 'next/navigation';

export default async function TrainerPlayerPage({ params }: { params: Promise<{ playerId: string }> }) {
  const { playerId } = await params;
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(playerId)) notFound();
  redirect(`/trainer/?player=${playerId}`);
}
