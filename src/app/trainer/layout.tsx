import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireIdentity } from '@/server/firebase-auth';
import { AuthError } from '@/server/firebase-auth-core';

export default async function TrainerLayout({ children }: { children: React.ReactNode }) {
  let identity;
  try {
    identity = await requireIdentity(new Request(`${process.env.APP_ORIGIN || 'http://127.0.0.1:3000'}/trainer/`, { headers: await headers() }));
  } catch (error) {
    if (error instanceof AuthError && error.status === 401) redirect('/login/?return_to=%2Ftrainer%2F');
    throw error;
  }
  if (!identity.trainer) redirect('/family/');
  return children;
}
