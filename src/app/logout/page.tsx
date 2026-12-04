import type { Metadata } from 'next';
import { AccountLogout } from '@/components/account-logout';
export const metadata: Metadata = { title: 'Sign out | TTG', robots: { index: false, follow: false } };
export default function LogoutPage() { return <AccountLogout />; }
