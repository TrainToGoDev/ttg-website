'use client';

import { useEffect, useRef, useState } from 'react';
import { categoryLabels, tierLabels, tiers } from '@/domain/catalog';
import { demoProfiles } from '@/domain/demo';
import type { AgeBand, Category, HighestSteps, Tier } from '@/domain/types';
import { SessionForm } from './hosted-add-session';
import { HostedPlayerDetails } from './hosted-player-details';
import type { SavedPlayer } from './hosted-roster-client';
import type { TrainingSession } from './hosted-training-data';
import styles from './live-portal.module.css';

type Training = {
  ageBand: AgeBand;
  revision: number;
  steps: HighestSteps;
  approvals: Partial<Record<string, string>>;
  sessions: TrainingSession[];
  nextBefore: number | null;
};

class TrainingRequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function requestTraining(path: string, options?: RequestInit): Promise<Training> {
  const response = await fetch(path, { ...options, cache: 'no-store' });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new TrainingRequestError(response.status, result?.error?.message ?? 'Training records could not be loaded. Try again.');
  }
  return result;
}

export function HostedPlayerTraining({ player, disabled, initialTab, onDraftChange, onBusyChange }: {
  initialTab?: 'Skills' | 'Progress';
  player: SavedPlayer;
  disabled: boolean;
  onDraftChange: (open: boolean) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const path = `/api/trainer/players/${player.id}/training`;
  const [training, setTraining] = useState<Training | null>(null);
  const [draft, setDraft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadRequired, setReloadRequired] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [feedbackArea, setFeedbackArea] = useState<'session' | 'approval'>('session');
  const pending = useRef<{ body: string; key: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void requestTraining(path, { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setTraining(result);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [path]);

  async function load(before?: number) {
    setBusy(true); setError(''); setMessage('');
    if (before) setFeedbackArea('session');
    try {
      const result = await requestTraining(before ? `${path}?before=${before}` : path);
      setTraining((current) => before && current
        ? { ...current, sessions: [...current.sessions, ...result.sessions], nextBefore: result.nextBefore }
        : result);
      if (!before) {
        setReloadRequired(false);
        setMessage('Latest training records loaded.');
      } else if (result.revision !== training?.revision) {
        setReloadRequired(true);
        setError('Training progress changed. Reload it before saving again.');
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Training records could not be loaded. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function approve(category: Category, tier: Tier) {
    if (!training || busy || disabled || reloadRequired || draft) return;
    const body = JSON.stringify({ action: 'approval', category, tier, revision: training.revision });
    if (pending.current?.body !== body) pending.current = { body, key: crypto.randomUUID() };
    setFeedbackArea('approval');
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await requestTraining(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': pending.current.key },
        body,
      });
      setTraining(result);
      pending.current = null;
      setMessage(`${categoryLabels[category]} ${tierLabels[tier]} approved.`);
    } catch (failure) {
      if (failure instanceof TrainingRequestError && failure.status === 409) setReloadRequired(true);
      setError(failure instanceof Error ? failure.message : 'The change could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function startSession() {
    setError(''); setMessage('');
    setFeedbackArea('session');
    setDraft(true);
    onDraftChange(true);
  }

  function closeSession() {
    setDraft(false);
    onDraftChange(false);
  }

  async function sessionSaved() {
    try {
      setTraining(await requestTraining(path));
      setMessage('Session saved.');
    } catch {
      setReloadRequired(true);
      setError('Session saved. Reload training records to see it.');
    }
    closeSession();
  }

  const nextBefore = training?.nextBefore;
  const earlierSessionsButton = nextBefore != null && <button className={styles.secondary} type="button"
    disabled={busy || disabled || reloadRequired || draft} onClick={() => void load(nextBefore)}>Load earlier sessions</button>;
  const demoProfile = demoProfiles.find(({ id }) => id === player.demoProfileId);
  const feedback = <>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {message && <p className={styles.status} role="status">{message}</p>}
    {((!training && error) || reloadRequired) && <button className={styles.secondary} type="button" disabled={busy || disabled} onClick={() => void load()}>Reload training records</button>}
  </>;

  if (!training) return <div className={styles.details}>
    {error ? feedback : <p role="status">Loading training records…</p>}
  </div>;

  return <HostedPlayerDetails training={training} demoProfile={demoProfile} initialTab={initialTab} trainer
    sessionActions={draft
      ? <SessionForm fixedPlayer={player} disabled={busy || disabled || reloadRequired}
        onCancel={closeSession} onBusyChange={onBusyChange} onSaved={sessionSaved} />
      : <button className={styles.primary} type="button" disabled={busy || disabled || reloadRequired} onClick={startSession}>New session</button>}
    sessionFeedback={feedbackArea === 'session' && feedback}
    earlierSessions={earlierSessionsButton}
    approvalFeedback={<>
      {feedbackArea === 'approval' && feedback}
      <p className={styles.muted}>Approve each tier after every drill reaches Goal and all earlier tiers are approved.</p>
      {draft && <p className={styles.muted}>Save or cancel the session draft before approving a tier.</p>}
    </>}
    approvalActions={(category, tier, index, drills) => {
      const completed = drills.filter(({ id }) => training.steps[id] === 5).length;
      if (completed < drills.length) return null;
      if (!tiers.slice(0, index).every((prior) => training.approvals[`${category}:${prior}`])) {
        return <span className={styles.muted}>Earlier tier required</span>;
      }
      return <button className={styles.secondary} type="button" disabled={busy || disabled || reloadRequired || draft}
        aria-label={`Approve ${categoryLabels[category]} ${tierLabels[tier]}`}
        onClick={() => void approve(category, tier)}>Approve {tierLabels[tier]}</button>;
    }} />;
}
