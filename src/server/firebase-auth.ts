import 'server-only';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { AuthError, requireSessionIdentity } from './firebase-auth-core';
import { keylessCredential } from './firebase-credential';
import { accountAccess } from './account-access';

export function firebaseAuth() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId || projectId !== process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID) throw new AuthError(503, 'Account services are not configured consistently.');
  const emulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const browserEmulator = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL;
  if (emulator || browserEmulator || projectId.startsWith('demo-')) {
    const loopback = /^(localhost|127\.0\.0\.1):\d+$/.test(emulator ?? '');
    if (!projectId.startsWith('demo-') || !loopback || !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(browserEmulator ?? '') || process.env.VERCEL) {
      throw new AuthError(503, 'Local account testing requires a local demo project.');
    }
  }
  const existing = getApps().find((app) => app.name === 'ttg-vercel-auth');
  if (existing) return getAuth(existing);
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  const credential = emulator ? applicationDefault() : process.env.GCP_AUDIENCE ? keylessCredential()
    : clientEmail && privateKey ? cert({ projectId, clientEmail, privateKey }) : undefined;
  if (!credential) throw new AuthError(503, 'Account service credentials are not configured.');
  return getAuth(initializeApp({ projectId, credential }, 'ttg-vercel-auth'));
}

export async function requireIdentity(request: Request) {
  const identity = await requireSessionIdentity(request, firebaseAuth);
  const account = await firebaseAuth().getUser(identity.id);
  return { ...identity, ...accountAccess(identity.email, account.customClaims) };
}
