'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { createUserWithEmailAndPassword, inMemoryPersistence, onAuthStateChanged, sendEmailVerification, sendPasswordResetEmail, setPersistence, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { clientAuth, localAccounts } from '@/client/firebase-auth';
import { selectedPortalPath, safeReturnPath } from '@/client/auth-path';
import { clearServerSession, exchangeServerSession } from '@/client/account-session';
import { SiteShell } from './site-shell';
import styles from './live-portal.module.css';

function authMessage(error: unknown): string {
  const code = (error as { code?: string }).code;
  if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found'].includes(code ?? '')) return 'The email or password is incorrect.';
  if (code === 'auth/too-many-requests') return 'Too many attempts. Wait a moment before trying again.';
  if (code === 'auth/email-already-in-use') return 'This email already has an account. Choose Sign in.';
  if (code === 'auth/weak-password') return 'Use a stronger password with at least 8 characters.';
  if (code === 'auth/network-request-failed') return 'Cannot reach the account service. Check your connection and try again.';
  return error instanceof Error && !code?.startsWith('auth/') ? error.message : 'Could not complete this account action. Try again.';
}

export function AccountForm({ reset = false }: { reset?: boolean }) {
  const [user, setUser] = useState<User | null>(null);
  const [register, setRegister] = useState(false);
  const [accountType, setAccountType] = useState('parent');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reauthEmail, setReauthEmail] = useState('');
  const [returnPath, setReturnPath] = useState<string | null>(null);

  useEffect(() => {
    const requested = new URL(window.location.href).searchParams.get('return_to');
    if (requested) setReturnPath(safeReturnPath(requested));
    try { return onAuthStateChanged(clientAuth(), setUser); }
    catch (failure) { setError(authMessage(failure)); }
  }, []);

  async function enter(account: User) {
    await account.reload();
    setUser(clientAuth().currentUser);
    if (!account.emailVerified) { setNotice('Verify your email, then choose Check verification.'); return; }
    const idToken = await account.getIdToken(true);
    await exchangeServerSession(idToken, async () => {
      setReauthEmail(account.email ?? '');
      try { await signOut(clientAuth()); }
      finally { setUser(null); setNotice(''); }
    });
    {
      const enrollment = await fetch(accountType === 'trainer' ? '/api/auth/trainer/' : '/api/auth/parent/', { method: 'POST', cache: 'no-store' });
      const enrolled = await enrollment.json().catch(() => null);
      if (!enrollment.ok) throw new Error(enrolled?.error?.message ?? 'Account access could not be saved. Try again.');
    }
    let destination = returnPath;
    if (!destination) {
      const sessionResponse = await fetch('/api/auth/session/', { cache: 'no-store' });
      const session = await sessionResponse.json().catch(() => null);
      if (!sessionResponse.ok) throw new Error(session?.error?.message ?? 'Your account access could not be checked. Try again.');
      destination = session.trainer ? '/trainer/' : '/family/';
    }
    window.location.assign(selectedPortalPath(destination, accountType));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email') ?? '').trim();
    try {
      const auth = clientAuth();
      await setPersistence(auth, inMemoryPersistence);
      if (reset) {
        await sendPasswordResetEmail(auth, email);
        setNotice(localAccounts ? 'Reset requested. The local emulator terminal shows the reset link.' : 'If this email has an account, a reset link will arrive shortly.');
      } else if (register) {
        await clearServerSession();
        const result = await createUserWithEmailAndPassword(auth, email, String(data.get('password')));
        setUser(result.user);
        await sendEmailVerification(result.user);
        setNotice(localAccounts ? 'Account created. The local emulator terminal shows the verification link.' : 'Check your email to verify your account.');
      } else {
        await clearServerSession();
        const result = await signInWithEmailAndPassword(auth, email, String(data.get('password')));
        await enter(result.user);
      }
    } catch (failure) {
      if (reset && (failure as { code?: string }).code === 'auth/user-not-found') setNotice('If this email has an account, a reset link will arrive shortly.');
      else setError(authMessage(failure));
    } finally { setBusy(false); }
  }

  async function accountAction(action: 'check' | 'resend' | 'signout') {
    if (!user) return;
    setBusy(true); setError('');
    try {
      if (action === 'signout') {
        try { await clearServerSession(); }
        finally { await signOut(clientAuth()); setNotice(''); setReauthEmail(''); }
      }
      else if (action === 'resend') {
        await sendEmailVerification(user);
        setNotice(localAccounts ? 'Verification link is in the local emulator terminal.' : 'Verification email requested.');
      } else await enter(user);
    } catch (failure) { setError(authMessage(failure)); }
    finally { setBusy(false); }
  }

  const loginPath = `/login/${returnPath ? `?return_to=${encodeURIComponent(returnPath)}` : ''}`;
  return <SiteShell showFooterPreview={false}><main id="main" className={styles.account}>
    <Link href="/" className={styles.back}>TTG home</Link>
    <p className={styles.eyebrow}>YOUR WORK. YOUR PROGRESS.</p>
    <h1>{reset ? 'RESET PASSWORD.' : register ? 'CREATE ACCOUNT.' : 'WELCOME BACK.'}</h1>
    <p>Parents see linked players. Trainers can sign up to manage their own roster.</p>
    {localAccounts && <p className={styles.localNotice}>Local sandbox · Fictional accounts only.</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    {notice && <p className={styles.notice} role="status">{notice}</p>}
    {!reset && user ? <section className={styles.panel}>
      <p>Signed in as <strong>{user.email}</strong>.</p>
      <button className={styles.primary} disabled={busy} onClick={() => void accountAction('check')}>{busy ? 'Checking…' : user.emailVerified ? 'Open portal' : 'Check verification'}</button>
      {!user.emailVerified && <button className={styles.secondary} disabled={busy} onClick={() => void accountAction('resend')}>Resend verification email</button>}
      <button className={styles.textButton} disabled={busy} onClick={() => void accountAction('signout')}>Use another account</button>
    </section> : <form onSubmit={submit} className={styles.form}>
      {!reset && <label>Account type<select value={accountType} disabled={busy} onChange={(event) => setAccountType(event.target.value)}>
        <option value="parent">Parent</option><option value="trainer">Trainer</option>
      </select></label>}
      <label>Email<input name="email" type="email" autoComplete="email" defaultValue={reauthEmail} required maxLength={254} disabled={busy} /></label>
      {!reset && <label>Password<input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} required minLength={register ? 8 : undefined} disabled={busy} /></label>}
      <button className={styles.primary} disabled={busy}>{busy ? 'Working…' : reset ? 'Send reset link' : register ? 'Create account' : 'Sign in'}</button>
      {!reset && <button type="button" disabled={busy} className={styles.textButton} onClick={() => { setRegister(!register); setError(''); setNotice(''); }}>{register ? 'Already have an account? Sign in' : 'Create an adult account'}</button>}
    </form>}
    <div className={styles.links}><Link href={reset ? loginPath : `/reset-password/${returnPath ? `?return_to=${encodeURIComponent(returnPath)}` : ''}`}>{reset ? 'Back to sign in' : 'Forgot password?'}</Link><Link href="/preview">Choose your portal</Link></div>
    {!reset && <p className={styles.muted}>Verify your email before opening the portal. Parent access is linked by your trainer. Trainer registration grants access only to your own roster.</p>}
  </main></SiteShell>;
}
