import type { Metadata } from 'next';
import { HostedParentRoster } from '@/components/hosted-parent-view';

export const metadata: Metadata = { title: 'Parent view | TTG' };

export default function FamilyPage() {
  return <HostedParentRoster />;
}
