import type { Metadata } from 'next';
import { AccountForm } from '@/components/account-form';
export const metadata: Metadata = { title: 'Reset password | TTG', robots: { index: false, follow: false } };
export default function ResetPasswordPage() { return <AccountForm reset />; }
