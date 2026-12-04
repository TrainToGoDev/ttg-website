'use client';

import { usePrivatePage } from '@/client/use-private-page';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { categoryLabels, developmentCatalog, tierLabels } from '@/domain/catalog';
import { formatBenchmark } from '@/domain/progression';
import type { Category, Tier } from '@/domain/types';
import { AddPlayerPanel, PlayerIdentityFields, readPlayerIdentity } from './hosted-add-player';
import { HostedRosterSessions } from './hosted-add-session';
import { HostedPlayerTraining } from './hosted-player-training';
import { playerSessionHistoryId } from './hosted-player-details';
import { requestRoster as request, RosterError, rosterApi, type SavedPlayer } from './hosted-roster-client';
import { PlayerCard } from './player-card';
import { SiteShell } from './site-shell';
import { portraitAccept, preparePortrait } from './prepare-portrait';
import styles from './live-portal.module.css';
import editorStyles from './portal.module.css';
import rosterStyles from './hosted-trainer-roster.module.css';

type NextGoal =
  | { kind: 'drill'; drillId: string }
  | { kind: 'approval'; category: Category; tier: Tier }
  | { kind: 'complete' };
type HostedPlayer = SavedPlayer & { nextGoal?: NextGoal };
type Roster = { players: HostedPlayer[]; canRecordConsent: boolean };
const returnPath = encodeURIComponent('/trainer/');
const signIn = `/login/?return_to=${returnPath}`;
const signOut = `/logout/?return_to=${returnPath}`;

function nextGoalLabel(goal: HostedPlayer['nextGoal']) {
  if (goal?.kind === 'complete') return 'All goals approved';
  if (goal?.kind === 'approval') return `${categoryLabels[goal.category]} ${tierLabels[goal.tier]} is ready for approval`;
  const drill = goal && developmentCatalog.challenges.find(({ id }) => id === goal.drillId);
  return drill ? `${drill.title} · ${formatBenchmark(drill)}` : 'Goal unavailable';
}

export function HostedTrainerRoster({ demoRoster }: { demoRoster: ReactNode }) {
  usePrivatePage();
  const [roster, setRoster] = useState<Roster | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [initialTab, setInitialTab] = useState<'Skills' | 'Progress'>('Skills');
  const [pending, setPending] = useState<'save' | 'refresh' | null>(null);
  const [sessionDraftOpen, setSessionDraftOpen] = useState(false);
  const busy = pending !== null;
  const lockRoster = busy || sessionDraftOpen;
  const [access, setAccess] = useState<'loading' | 'signed-out' | 'denied' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const profileHeading = useRef<HTMLHeadingElement>(null);
  const player = roster?.players.find(({ id }) => id === selectedId);

  useEffect(() => {
    const controller = new AbortController();
    void request<Roster>(rosterApi, { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setRoster(result);
      const url = new URL(window.location.href);
      setSelectedId(url.searchParams.get('player'));
      if ([`#${playerSessionHistoryId}`, '#trainer-progress'].includes(url.hash)) setInitialTab('Progress');
      setAccess('ready');
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      if (failure instanceof RosterError && failure.status === 401) setAccess('signed-out');
      else if (failure instanceof RosterError && failure.status === 403) setAccess('denied');
      else { setError(failure instanceof Error ? failure.message : 'The roster could not load.'); setAccess('error'); }
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (selectedId) profileHeading.current?.focus();
  }, [selectedId]);

  function openPlayer(id: string | null) {
    const url = new URL(window.location.href);
    if (id) {
      url.searchParams.set('player', id);
      url.searchParams.delete('add-player');
      if (url.hash === '#add-player') url.hash = '';
    } else {
      url.searchParams.delete('player');
      if ([`#${playerSessionHistoryId}`, '#trainer-progress'].includes(url.hash)) url.hash = '';
    }
    window.history.replaceState(null, '', url);
    setSelectedId(id);
    setInitialTab('Skills');
    setError('');
    setMessage('');
  }

  async function backToRoster() {
    setPending('refresh'); setError(''); setMessage('');
    try {
      setRoster(await request<Roster>(rosterApi));
      openPlayer(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The roster could not be reached. Try again.');
    } finally {
      setPending(null);
    }
  }

  async function refreshGoals() {
    try {
      const { players } = await request<Roster>(rosterApi);
      const goals = new Map(players.map(({ id, nextGoal }) => [id, nextGoal]));
      setRoster((current) => current && {
        ...current,
        players: current.players.map((item) => goals.has(item.id) ? { ...item, nextGoal: goals.get(item.id) } : item),
      });
    } catch {
      setError('The session was saved. Reload the roster to see updated goals.');
    }
  }

  async function save(operation: () => Promise<{ player: HostedPlayer }>, success: string) {
    setPending('save'); setError(''); setMessage('');
    try {
      const { player: saved } = await operation();
      setRoster((current) => current && {
        ...current,
        players: current.players.map((item) => item.id === saved.id ? { ...item, ...saved, parentEmail: saved.parentEmail ?? null } : item),
      });
      setMessage(success);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The player could not be saved. Try again.');
    } finally {
      setPending(null);
    }
  }

  function playerAdded(saved: SavedPlayer) {
    setRoster((current) => current && { ...current, players: [...current.players, saved] });
    openPlayer(saved.id);
    setMessage('Player added to your roster.');
  }

  function editPlayer(event: FormEvent<HTMLFormElement>, current: HostedPlayer) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const { displayName, age } = readPlayerIdentity(data);
    const parentEmail = String(data.get('parentEmail') ?? '').trim().toLowerCase() || null;
    const mediaConsent = data.has('mediaConsent');
    const changes = {
      ...(displayName !== current.displayName ? { displayName } : {}),
      ...(age !== current.age ? { age } : {}),
      ...(parentEmail !== (current.parentEmail ?? null) ? { parentEmail } : {}),
      ...(roster?.canRecordConsent && mediaConsent !== current.mediaConsent ? { mediaConsent } : {}),
    };
    if (!Object.keys(changes).length) {
      setError('');
      setMessage('No profile changes to save.');
      return;
    }
    void save(() => request(`${rosterApi}/${current.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(changes),
    }), 'Profile saved.');
  }

  function uploadPhoto(file: File | undefined, current: HostedPlayer) {
    if (!file) return;
    void save(async () => {
      const portrait = await preparePortrait(file);
      return request(`${rosterApi}/${current.id}/photo`, { method: 'PUT', headers: { 'Content-Type': portrait.type }, body: portrait });
    }, 'Private photo saved.');
  }

  let content: ReactNode;
  if (access === 'loading') content = <p role="status">Loading trainer roster…</p>;
  else if (player) content = <>
    <div className={styles.columns}>
      <aside className={styles.cardColumn}>
        <PlayerCard name={player.displayName} age={player.age} photoSrc={player.photoUrl ?? undefined} />
      </aside>
      <HostedPlayerTraining key={player.id} player={player} disabled={busy} initialTab={initialTab} onDraftChange={setSessionDraftOpen}
        onBusyChange={(saving) => setPending(saving ? 'save' : null)} />
    </div>
  </>;
  else {
    const players = roster?.players ?? [];
    const emptySessionAction = access === 'signed-out'
      ? <div><a className={styles.primary} href={signIn} target="_top">Sign in to TTG</a></div>
      : access === 'denied'
      ? <div><a className={styles.secondary} href={signOut} target="_top">Switch account</a></div>
      : access === 'error'
      ? <div><a className={styles.secondary} href="/trainer/">Reload roster</a></div>
      : <p className={styles.muted}>Starting a session saves the four demo profiles above to your private roster.</p>;

    content = <div className={styles.details}>
      {players.length ? <section aria-label="Player roster" className={styles.panel}>
        <h2>Training at a glance</h2>
        {players.map((item) => {
          const nameId = `trainer-player-${item.id}`;
          return <article className={rosterStyles.row} key={item.id} aria-labelledby={nameId}>
            <div className={rosterStyles.player}>
              <div className={rosterStyles.identity}>
                <h3 id={nameId}>{item.displayName}</h3>
                <p className={styles.muted}>{item.age === null ? 'Age not recorded' : `Age ${item.age}`}</p>
              </div>
              <button className={styles.secondary} type="button" aria-describedby={nameId}
                disabled={lockRoster} onClick={() => openPlayer(item.id)}>Open player</button>
            </div>
            <p className={rosterStyles.goal}><strong>Next goal:</strong> {nextGoalLabel(item.nextGoal)}</p>
            <details className={rosterStyles.editor}>
              <summary>Edit profile</summary>
              <div className={editorStyles.profileFields}>
                <form key={JSON.stringify([item.displayName, item.age, item.parentEmail, item.mediaConsent])}
                  className={styles.form} aria-label="Edit player details" onSubmit={(event) => editPlayer(event, item)}>
                  <PlayerIdentityFields player={item} busy={lockRoster} />
                  <div>
                    <label>Parent sign-in email
                      <input name="parentEmail" type="email" autoComplete="off" maxLength={254} defaultValue={item.parentEmail ?? ''} aria-describedby={`parent-access-${item.id}`} disabled={lockRoster} />
                    </label>
                    <small id={`parent-access-${item.id}`} className={styles.small}>Use the parent’s TTG sign-in email. They can view session history, drill levels, and approvals. Clear the field to remove access.</small>
                  </div>
                  {roster?.canRecordConsent && <label className={styles.check}><input type="checkbox" name="mediaConsent" defaultChecked={item.mediaConsent} disabled={lockRoster} />Parent or guardian media consent recorded</label>}
                  <button className={styles.primary} disabled={lockRoster}>Save profile</button>
                </form>
                <label className={styles.field}>{item.photoUrl ? 'Replace photo' : 'Upload photo'}
                  <input type="file" aria-label="Player photo upload" aria-describedby={`photo-hint-${item.id}`} accept={portraitAccept} disabled={lockRoster || !item.mediaConsent}
                    onChange={(event) => { uploadPhoto(event.target.files?.[0], item); event.target.value = ''; }} />
                </label>
                <p id={`photo-hint-${item.id}`} className={styles.small}>Optional. JPEG, PNG, or WebP up to 4 MiB.</p>
                {!item.mediaConsent && <p className={styles.notice}>Record parent or guardian media consent before uploading a photo.</p>}
              </div>
            </details>
          </article>;
        })}
      </section> : demoRoster}
      <HostedRosterSessions players={players} disabled={busy} emptyAction={emptySessionAction} onSaved={refreshGoals}
        onPreparePlayers={access === 'ready' && !players.length ? async () => {
          setRoster(await request<Roster>(`${rosterApi}/demo-roster`, { method: 'POST' }));
        } : undefined}
        onBusyChange={(saving) => setPending(saving ? 'save' : null)} onDraftChange={setSessionDraftOpen} />
      <AddPlayerPanel access={access} disabled={lockRoster} demo={!players.length} onAdded={playerAdded}
        onBusyChange={(saving) => setPending(saving ? 'save' : null)} />
    </div>;
  }

  return <SiteShell showFooterPreview={false} signOutHref={access === 'ready' ? signOut : undefined}>
    <main id="main" className={styles.container}>
      {player && <button className={styles.profileBack} type="button" disabled={lockRoster}
        onClick={() => void backToRoster()}>← Back to roster</button>}
      <div className={styles.heading}>
        <div><p className={styles.eyebrow}>TRAINER VIEW</p><h1 ref={profileHeading} tabIndex={player ? -1 : undefined}
          style={{ overflowWrap: 'anywhere' }}>{player?.displayName ?? 'Your players'}</h1></div>
        <div className={styles.links}>
          {access === 'signed-out' && <a href={signIn} target="_top">Sign in to TTG</a>}
          {access === 'denied' && <a href={signOut} target="_top">Switch account</a>}
          {access === 'error' && <a href="/trainer/">Reload roster</a>}
        </div>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {pending && <p role="status">{pending === 'refresh' ? 'Refreshing trainer roster…' : 'Saving…'}</p>}
      {message && <p className={styles.notice} role="status">{message}</p>}
      {content}
    </main>
  </SiteShell>;
}
