'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { requestRoster, rosterApi, type SavedPlayer } from './hosted-roster-client';
import styles from './live-portal.module.css';
import previewStyles from './portal.module.css';
import addStyles from './hosted-add-player.module.css';

export function readPlayerIdentity(data: FormData) {
  const age = data.get('age');
  return { displayName: String(data.get('displayName') ?? '').trim(), age: age === null || age === '' ? null : Number(age) };
}

export function PlayerIdentityFields({ player, busy }: { player?: SavedPlayer; busy: boolean }) {
  return <>
    <label>Player name<input name="displayName" maxLength={80} required defaultValue={player?.displayName} disabled={busy} /></label>
    <label>Age<input name="age" type="number" min={1} max={120} step={1} required={!player} defaultValue={player?.age ?? undefined} disabled={busy} /></label>
  </>;
}

function AddPlayerHeading({ demo = false }: { demo?: boolean }) {
  return <summary className={demo ? `${addStyles.summary} ${previewStyles.sectionHeading}` : addStyles.summary}>
    <h2>Add player</h2>
    <span className={addStyles.chevron} aria-hidden="true" />
  </summary>;
}

function AddPlayerForm({ disabled, onAdded, onBusyChange }: {
  disabled: boolean;
  onAdded: (player: SavedPlayer) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<{ body: string; key: string } | null>(null);

  async function addPlayer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || disabled) return;
    const body = JSON.stringify(readPlayerIdentity(new FormData(event.currentTarget)));
    if (pending.current?.body !== body) pending.current = { body, key: crypto.randomUUID() };
    setBusy(true); setError(''); onBusyChange?.(true);
    try {
      const { player } = await requestRoster<{ player: SavedPlayer }>(rosterApi, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': pending.current.key },
        body,
      });
      pending.current = null;
      onAdded(player);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The player could not be added. Try again.');
    } finally {
      setBusy(false); onBusyChange?.(false);
    }
  }

  return <form className={styles.form} aria-label="Add player" onSubmit={addPlayer}>
    <PlayerIdentityFields busy={busy || disabled} />
    <button className={styles.primary} disabled={busy || disabled}>{busy ? 'Adding player…' : 'Add player'}</button>
    {error && <p className={styles.error} role="alert">{error}</p>}
  </form>;
}

const addPlayerReturn = encodeURIComponent('/trainer/?add-player=1#add-player');

export function AddPlayerPanel({ access, demo, disabled, onAdded, onBusyChange }: {
  disabled: boolean;
  access: 'signed-out' | 'denied' | 'ready' | 'error';
  demo: boolean;
  onAdded: (player: SavedPlayer) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const details = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const panel = details.current;
    if (!panel) return;
    const url = new URL(window.location.href);
    const open = url.searchParams.get('add-player') === '1';
    if (open) panel.open = true;
    if (open || url.hash === '#add-player') panel.scrollIntoView({ block: 'nearest' });
  }, []);

  return <details ref={details} id="add-player" className={demo ? `${previewStyles.panel} ${addStyles.demoPanel}` : styles.panel}>
    <AddPlayerHeading demo={demo} />
    {access === 'signed-out' && <div className={styles.details}>
      <p className={styles.muted}>Sign in with your trainer account to add a player to your saved roster.</p>
      <div><a className={styles.primary} href={`/signin-with-chatgpt?return_to=${addPlayerReturn}`} target="_top">Sign in with ChatGPT</a></div>
    </div>}
    {access === 'denied' && <div className={styles.details}>
      <p className={styles.muted}>Trainer access is required to add players.</p>
      <div><a className={styles.secondary} href={`/signout-with-chatgpt?return_to=${addPlayerReturn}`} target="_top">Switch ChatGPT account</a></div>
    </div>}
    {access === 'error' && <div className={styles.details}>
      <p role="alert" className={styles.error}>Trainer access could not be checked.</p>
      <div><a className={styles.secondary} href="/trainer/?add-player=1#add-player">Try again</a></div>
    </div>}
    {access === 'ready' && <AddPlayerForm disabled={disabled} onAdded={onAdded} onBusyChange={onBusyChange} />}
  </details>;
}
