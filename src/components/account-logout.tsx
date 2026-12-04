'use client';

import { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { clientAuth } from '@/client/firebase-auth';
import { safeReturnPath } from '@/client/auth-path';
import { clearServerSession } from '@/client/account-session';
import { SiteShell } from './site-shell';
import styles from './live-portal.module.css';

export function AccountLogout() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  async function leave() {
    setBusy(true); setError('');
    try {
      try { await clearServerSession(); }
      finally { try { await signOut(clientAuth()); } catch { /* The server cookie controls access when browser auth is unavailable. */ } }
      const returnPath = safeReturnPath(new URL(window.location.href).searchParams.get('return_to'));
      window.location.replace(`/login/?return_to=${encodeURIComponent(returnPath)}`);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Sign-out could not be completed. Try again.'); setBusy(false); }
  }
  useEffect(() => { void leave(); }, []);
  return <SiteShell showFooterPreview={false}><main id="main" className={styles.account}>
    <h1>SIGN OUT.</h1>
    {busy ? <p role="status">Signing out…</p> : <><p role="alert" className={styles.error}>{error}</p><button className={styles.primary} onClick={() => void leave()}>Try sign-out again</button></>}
  </main></SiteShell>;
}
