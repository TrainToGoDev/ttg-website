import type { Metadata } from 'next';
import { AccountForm } from '@/components/account-form';
export const metadata: Metadata = { title: 'Sign in | TTG', robots: { index: false, follow: false } };
export default function LoginPage() { return <AccountForm />; }
