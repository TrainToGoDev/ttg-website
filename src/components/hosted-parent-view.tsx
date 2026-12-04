'use client';

import { usePrivatePage } from '@/client/use-private-page';

import { useEffect, useState } from 'react';
import { demoProfiles } from '@/domain/demo';
import type { AgeBand, HighestSteps } from '@/domain/types';
import type { TrainingSession } from './hosted-training-data';
import { HostedPlayerDetails } from './hosted-player-details';
import { PlayerCard } from './player-card';
import { SiteShell } from './site-shell';
import styles from './live-portal.module.css';

type Player = { id: string; displayName: string; age: number | null; demoProfileId?: string };
type Training = {
  ageBand: AgeBand;
  player: Player;
  revision: number;
  steps: HighestSteps;
  approvals: Partial<Record<string, string>>;
  sessions: TrainingSession[];
  nextBefore: number | null;
};

const playersApi = '/api/family/players';
const familyPath = '/family/';
const playerPath = (id: string) => `${familyPath}players/${id}/`;
const signOut = `/logout/?return_to=${encodeURIComponent(familyPath)}`;
const playerPagePattern = /^\/family\/players\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\/$/;
class ParentRequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', signal });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new ParentRequestError(response.status, result?.error?.message ?? 'Player records could not be loaded. Try again.');
  }
  return result as T;
}

function errorMessage(failure: unknown) {
  return failure instanceof Error ? failure.message : 'Player records could not be loaded. Try again.';
}

function ParentSignIn({ title, returnPath }: { title: string; returnPath: string }) {
  const signIn = `/login/?return_to=${encodeURIComponent(returnPath)}`;
  return <section className={styles.panel}>
    <h2>{title}</h2>
    <p className={styles.muted}>Use the email address your trainer linked to your player.</p>
    <div><a className={styles.primary} href={signIn} target="_top">Sign in to TTG</a></div>
  </section>;
}

function playerErrorMessage(failure: unknown) {
  return failure instanceof ParentRequestError && [403, 404].includes(failure.status)
    ? 'Player unavailable.' : errorMessage(failure);
}

export function HostedParentPlayer() {
  usePrivatePage();
  const [training, setTraining] = useState<Training | null>(null);
  const [signedOutPath, setSignedOutPath] = useState('');
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const profile = training?.player;

  useEffect(() => {
    const id = playerPagePattern.exec(window.location.pathname)?.[1];
    if (!id) {
      setError('Player unavailable.');
      return;
    }
    const controller = new AbortController();
    void request<Training>(`${playersApi}/${id}/training`, controller.signal).then((result) => {
      if (!controller.signal.aborted) setTraining(result);
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      if (failure instanceof ParentRequestError && failure.status === 401) setSignedOutPath(playerPath(id));
      else setError(playerErrorMessage(failure));
    });
    return () => controller.abort();
  }, []);

  async function loadEarlierSessions() {
    if (!training?.nextBefore || loadingMore) return;
    const id = training.player.id;
    const path = `${playersApi}/${id}/training`;
    setLoadingMore(true);
    setError('');
    try {
      const earlier = await request<Training>(`${path}?before=${training.nextBefore}`);
      if (earlier.revision !== training.revision) {
        setTraining(await request<Training>(path));
      } else {
        setTraining({ ...earlier, sessions: [...training.sessions, ...earlier.sessions] });
      }
    } catch (failure) {
      if (failure instanceof ParentRequestError && [401, 403, 404].includes(failure.status)) setTraining(null);
      if (failure instanceof ParentRequestError && failure.status === 401) setSignedOutPath(playerPath(id));
      else setError(playerErrorMessage(failure));
    } finally {
      setLoadingMore(false);
    }
  }

  const content = signedOutPath ? <ParentSignIn title="Sign in to see this player" returnPath={signedOutPath} />
  : !training ? <p role={error ? 'alert' : 'status'} className={error ? styles.error : styles.busy}>{error || 'Loading player training records…'}</p>
  : <div className={styles.columns}>
    <aside className={styles.cardColumn}><PlayerCard name={training.player.displayName} age={training.player.age} /></aside>
    <HostedPlayerDetails training={training}
      demoProfile={demoProfiles.find(({ id }) => id === training.player.demoProfileId)}
      sessionFeedback={error && <p className={styles.error} role="alert">{error}</p>}
      earlierSessions={training.nextBefore !== null && <button type="button" className={styles.secondary} disabled={loadingMore}
        onClick={() => void loadEarlierSessions()}>{loadingMore ? 'Loading earlier sessions…' : 'Load earlier sessions'}</button>} />
  </div>;

  return <SiteShell showFooterPreview={false} signOutHref={profile ? signOut : undefined}>
    <main id="main" className={styles.container}>
      <a className={styles.profileBack} href={familyPath}>← Back to roster</a>
      <div className={styles.heading}>
        <div><p className={styles.eyebrow}>PARENT VIEW</p><h1 style={{ overflowWrap: 'anywhere' }}>{profile?.displayName ?? 'Player training'}</h1></div>
      </div>
      {content}
    </main>
  </SiteShell>;
}

export function HostedParentRoster() {
  usePrivatePage();
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void request<{ players: Player[] }>(playersApi, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setPlayers(result.players);
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      if (failure instanceof ParentRequestError && failure.status === 401) setSignedOut(true);
      else setError(errorMessage(failure));
    });
    return () => controller.abort();
  }, []);

  return <SiteShell showFooterPreview={false} signOutHref={players !== null ? signOut : undefined}>
    <main id="main" className={styles.container}>
      <div className={styles.heading}>
        <div><p className={styles.eyebrow}>PARENT VIEW</p><h1>Your players</h1></div>
      </div>
      <div className={styles.details}>
        {signedOut ? <ParentSignIn title="Sign in to see your players" returnPath={familyPath} />
        : error ? <p role="alert" className={styles.error}>{error} <a className={styles.back} href={familyPath}>Reload players</a></p>
        : !players ? <p role="status">Loading linked players…</p>
        : players.length === 0 ? <section className={styles.panel}><h2>No linked players yet</h2><p className={styles.muted}>Your trainer can link a player using your sign-in email.</p></section>
        : <div className={styles.grid}>{players.map((item) => (
          <article className={styles.tile} key={item.id}>
            <h2 style={{ overflowWrap: 'anywhere' }}>{item.displayName}</h2>
            <a className={styles.secondary} href={playerPath(item.id)}
              aria-label={`See progress for ${item.displayName}`}>See progress</a>
          </article>
        ))}</div>}
      </div>
    </main>
  </SiteShell>;
}
