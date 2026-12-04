import type { Metadata } from 'next';
import { HostedParentRoster } from '@/components/hosted-parent-view';
import { DemoPlayerGrid } from '@/components/preview-overview';

export const metadata: Metadata = { title: 'Parent view | TTG' };

export default function FamilyPage() {
  return <HostedParentRoster demoPlayers={<DemoPlayerGrid />} />;
}
