'use client';

import { getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';

let auth: Auth | undefined;
export const localAccounts = Boolean(process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL);

export function clientAuth(): Auth {
  if (auth) return auth;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const emulator = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL;
  if (!projectId || !apiKey || !process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || !process.env.NEXT_PUBLIC_FIREBASE_APP_ID) throw new Error('Account services are not configured yet.');
  if (emulator && (!projectId.startsWith('demo-') || !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(emulator))) throw new Error('Local accounts require a local demo project.');
  const existing = getApps().find((app) => app.name === 'ttg-vercel');
  const app = existing ?? initializeApp({ apiKey, projectId, authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN, appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID }, 'ttg-vercel');
  auth = getAuth(app);
  if (emulator) connectAuthEmulator(auth, emulator, { disableWarnings: true });
  return auth;
}
