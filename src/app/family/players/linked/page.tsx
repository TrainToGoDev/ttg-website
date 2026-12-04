import type { Metadata } from 'next';
import { HostedParentPlayer } from '@/components/hosted-parent-view';

export const metadata: Metadata = { title: 'Player progress | TTG', robots: { index: false, follow: false } };

export default function LinkedPlayerPage() {
  return <HostedParentPlayer />;
}
