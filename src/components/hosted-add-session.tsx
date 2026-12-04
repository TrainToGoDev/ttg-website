'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { categoryLabels, tierLabels } from '@/domain/catalog';
import { formatBenchmark } from '@/domain/progression';
import type { HighestSteps } from '@/domain/types';
import { requestRoster, RosterError, type SavedPlayer } from './hosted-roster-client';
import { countLabel, countSections, drillGroups, drillNames, drillsById, milestoneLabels, sessionDateFormat, sessionMilestoneLabels, sessionTypeLabels, trainingToday, type DrillCounts, type SessionType } from './hosted-training-data';
import styles from './live-portal.module.css';
import trainingStyles from './hosted-player-training.module.css';
import formStyles from './hosted-add-session.module.css';

type Performance = { note: string; steps?: HighestSteps; counts?: DrillCounts };
type SessionSummary = { id: number; date: string; type: SessionType; players: string[] };
type SessionHistory = { sessions: SessionSummary[]; nextBefore: number | null };
type SessionDetails = Omit<SessionSummary, 'players'> & {
  version: number;
  legacy: boolean;
  drillIds: string[];
  players: ({ id: string } & Performance)[];
};
const sessionsApi = '/api/trainer/sessions';

function playerLabel({ displayName, age }: Pick<SavedPlayer, 'displayName' | 'age'>) {
  return age === null ? displayName : `${displayName} · Age ${age}`;
}

export function SessionForm({ players = [], fixedPlayer, existing, disabled, onSaved, onCancel, onBusyChange }: {
  players?: SavedPlayer[];
  fixedPlayer?: SavedPlayer;
  existing?: SessionDetails;
  disabled: boolean;
  onSaved: (count: number) => Promise<void>;
  onCancel: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [type, setType] = useState<SessionType>(existing?.type ?? 'individual');
  const [date, setDate] = useState(() => existing?.date ?? trainingToday());
  const [playerId, setPlayerId] = useState(players.length === 1 ? players[0].id : '');
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [drillIds, setDrillIds] = useState(existing?.drillIds ?? []);
  const [performance, setPerformance] = useState<Record<string, Performance>>(
    () => Object.fromEntries(existing?.players.map(({ id, note, steps = {}, counts = {} }) => [id, {
      note,
      counts,
      steps: Object.fromEntries(Object.entries(steps).filter(([drill]) => !Object.hasOwn(counts, drill))),
    }]) ?? []),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsRetry, setNeedsRetry] = useState(false);
  const [conflicted, setConflicted] = useState(false);
  const pending = useRef<{ body: string; key: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const fixedSession = existing || fixedPlayer;
  const allowsNoteOnly = Boolean(fixedPlayer || existing?.legacy || existing?.drillIds.length === 0);
  const selected = fixedPlayer ? [fixedPlayer] : existing?.players.map(({ id }) => players.find((player) => player.id === id) ?? {
    id, displayName: 'Player unavailable', age: null,
  }) ?? players.filter(({ id }) => type === 'individual' ? id === playerId : groupIds.includes(id));

  useEffect(() => heading.current?.focus(), []);

  function updatePerformance(id: string, update: (current: Performance) => Performance) {
    setPerformance((current) => ({ ...current, [id]: update(current[id] ?? { note: '' }) }));
  }

  function removeDrill(id: string) {
    setDrillIds((current) => current.filter((drill) => drill !== id));
    setPerformance((current) => Object.fromEntries(Object.entries(current).map(([player, result]) => {
      const steps = { ...result.steps };
      const counts = { ...result.counts };
      delete steps[id];
      delete counts[id];
      return [player, { ...result, steps, counts }];
    })));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || disabled || conflicted) return;
    if (!needsRetry || !pending.current) {
      if (type === 'group' && selected.length < 2) {
        setError('Select at least two players for a group session.');
        return;
      }
      if (!drillIds.length && !allowsNoteOnly) {
        setError('Choose at least one drill worked on during the session.');
        return;
      }

      const body = JSON.stringify({
        ...(existing ? { version: existing.version } : { type }), date, drillIds,
        players: selected.map(({ id }) => {
          const { note = '', steps = {}, counts = {} } = performance[id] ?? {};
          const measured = Object.fromEntries(Object.entries(counts).filter(([drill, values]) =>
            drillIds.includes(drill) && values.some((value) => value !== null)));
          const historical = Object.fromEntries(Object.entries(steps).filter(([drill]) =>
            drillIds.includes(drill) && !Object.hasOwn(measured, drill)));
          return {
            id, note,
            ...(Object.keys(historical).length ? { steps: historical } : {}),
            ...(Object.keys(measured).length ? { counts: measured } : {}),
          };
        }),
      });
      if (pending.current?.body !== body) pending.current = { body, key: crypto.randomUUID() };
    }
    const { body, key } = pending.current;
    setBusy(true);
    setError('');
    onBusyChange(true);
    try {
      const { saved } = await requestRoster<{ saved: number }>(existing ? `${sessionsApi}/${existing.id}` : sessionsApi, {
        method: existing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
        body,
      });
      await onSaved(saved);
    } catch (failure) {
      const unconfirmed = !(failure instanceof RosterError) || failure.status < 400 || failure.status >= 500;
      const stale = Boolean(existing && failure instanceof RosterError && failure.status === 409);
      setConflicted(stale);
      setNeedsRetry(unconfirmed);
      setError(stale ? 'This session changed. Cancel and reopen it to load the latest version.' : unconfirmed
        ? 'The save could not be confirmed. Retry to confirm the same session.'
        : failure.message);
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  const label = existing ? 'Edit training session' : 'Add training session';
  return <form className={styles.form} aria-label={label} onSubmit={save}>
    <h3 className={formStyles.editorHeading} tabIndex={-1} ref={heading}>{label}</h3>
    <fieldset className={formStyles.fields} disabled={busy || disabled || needsRetry || conflicted}>
      <div className={styles.row}>
        {fixedSession ? <p className={styles.muted}>{sessionTypeLabels[type]}</p> : <label>Session type
          <select value={type} onChange={(event) => setType(event.target.value as SessionType)}>
            {Object.entries(sessionTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>}
        <label>Session date
          <input type="date" required max={trainingToday()} value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
      </div>
      {!fixedSession && (type === 'individual' ? <label>Player
        <select required value={playerId} onChange={(event) => setPlayerId(event.target.value)}>
          <option value="">Select a player</option>
          {players.map((player) => <option key={player.id} value={player.id}>{playerLabel(player)}</option>)}
        </select>
      </label> : <fieldset className={formStyles.section}>
        <legend>Players</legend>
        <p className={styles.muted}>Select at least two players.</p>
        <div className={formStyles.choices}>
          {players.map((player) => <label key={player.id} className={`${styles.check} ${formStyles.choice}`}>
            <input type="checkbox" checked={groupIds.includes(player.id)} onChange={({ target }) => {
              const { checked } = target;
              setGroupIds((ids) => checked ? [...ids, player.id] : ids.filter((id) => id !== player.id));
            }} />
            <span>{playerLabel(player)}</span>
          </label>)}
        </div>
      </fieldset>)}
      <fieldset className={formStyles.section}>
        <legend>Drills worked on</legend>
        <label>Add a drill
          <select value="" onChange={({ target }) => {
            if (target.value) setDrillIds([...drillIds, target.value]);
          }} disabled={drillIds.length === drillNames.size}>
            <option value="">{drillIds.length === drillNames.size ? 'All drills added' : 'Choose a drill'}</option>
            {drillGroups.flatMap(({ category, groups }) => groups.map(({ tier, drills }) => {
              const available = drills.filter(({ id }) => !drillIds.includes(id));
              return available.length > 0 && <optgroup key={`${category}:${tier}`} label={`${categoryLabels[category]} · ${tierLabels[tier]}`}>
                {available.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
              </optgroup>;
            }))}
          </select>
        </label>
        {drillIds.length > 0 && <ul className={formStyles.drills}>
          {drillIds.map((id) => <li key={id}>
            <span>{drillsById.get(id)?.title ?? id}</span>
            <button className={styles.textButton} type="button" aria-label={`Remove ${drillsById.get(id)?.title ?? id}`}
              onClick={() => removeDrill(id)}>Remove</button>
          </li>)}
        </ul>}
      </fieldset>
      {selected.length > 0 && (drillIds.length > 0 || allowsNoteOnly) && <div className={formStyles.fields}>
        <div>
          <h3>Player performance</h3>
          {drillIds.length > 0 && <p className={styles.muted}>
            Leave counts blank for unmeasured drills. Enter a count for every section of a drill to update progress.
          </p>}
        </div>
        <div className={formStyles.choices}>
          {selected.map(({ id, displayName, age }) => <fieldset key={id} className={formStyles.section}>
            <legend>{playerLabel({ displayName, age })}</legend>
            {drillIds.map((drillId) => {
              const drill = drillsById.get(drillId);
              const sections = countSections(drill);
              const counts = performance[id]?.counts?.[drillId];
              const previousStep = performance[id]?.steps?.[drillId];
              return <fieldset className={formStyles.countGroup} key={drillId}>
                <legend>{drill?.title ?? drillId}</legend>
                {drill?.benchmark && <p className={styles.small}>Goal · {formatBenchmark(drill)}</p>}
                {previousStep !== undefined && !counts?.some((value) => value !== null) && <p className={styles.muted}>
                  Previously recorded · {(existing?.legacy ? milestoneLabels : sessionMilestoneLabels)[previousStep]}
                </p>}
                <div className={formStyles.countFields}>
                  {sections.map((section, index) => <label key={section}>{countLabel(drill, section)}
                    <input type="number" inputMode="numeric" min={0} max={drill?.benchmark?.maxMakes} step={1}
                      value={counts?.[index] ?? ''} onChange={({ target }) => {
                        const value = target.value === '' ? null : target.valueAsNumber;
                        updatePerformance(id, (current) => ({
                          ...current,
                          counts: { ...current.counts, [drillId]: sections.map((_, part) =>
                            part === index ? value : current.counts?.[drillId]?.[part] ?? null) },
                        }));
                      }} />
                  </label>)}
                </div>
              </fieldset>;
            })}
            <label>Performance notes (optional)
              <textarea maxLength={1000} value={performance[id]?.note ?? ''}
                onChange={({ target }) => {
                  const { value } = target;
                  updatePerformance(id, (current) => ({ ...current, note: value }));
                }} />
            </label>
          </fieldset>)}
        </div>
      </div>}
    </fieldset>
    {error && <p className={styles.error} role="alert">{error}</p>}
    <div className={styles.actions}>
      <button className={styles.primary} disabled={busy || disabled || conflicted}>
        {busy ? 'Saving session…' : needsRetry ? 'Retry save' : existing ? 'Save changes' : 'Save session'}
      </button>
      <button className={styles.secondary} type="button" disabled={busy || disabled} onClick={onCancel}>Cancel</button>
    </div>
  </form>;
}

export function HostedRosterSessions({ players, disabled, emptyAction, onPreparePlayers, onSaved, onBusyChange, onDraftChange }: {
  players: SavedPlayer[];
  disabled: boolean;
  emptyAction?: ReactNode;
  onPreparePlayers?: () => Promise<void>;
  onSaved: () => Promise<void>;
  onBusyChange: (busy: boolean) => void;
  onDraftChange: (open: boolean) => void;
}) {
  const [editor, setEditor] = useState<SessionDetails | 'add' | null>(null);
  const [openingId, setOpeningId] = useState<number | null>(null);
  const [history, setHistory] = useState<SessionHistory | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [editError, setEditError] = useState('');
  const [addError, setAddError] = useState('');
  const [message, setMessage] = useState<{ mode: 'add' | 'edit'; text: string } | null>(null);
  const historyRequest = useRef<AbortController | null>(null);
  const hasPlayers = players.length > 0;
  const editorActive = editor !== null || openingId !== null;
  const playerNames = new Map(players.map(({ id, displayName }) => [id, displayName]));

  const loadHistory = useCallback(async (before?: number) => {
    historyRequest.current?.abort();
    const controller = new AbortController();
    historyRequest.current = controller;
    setLoadingHistory(true);
    setHistoryError('');
    try {
      const result = await requestRoster<SessionHistory>(before ? `${sessionsApi}?before=${before}` : sessionsApi, {
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setHistory((current) => before && current
          ? { sessions: [...current.sessions, ...result.sessions], nextBefore: result.nextBefore }
          : result);
      }
    } catch (failure) {
      if (!controller.signal.aborted) setHistoryError(failure instanceof Error ? failure.message : 'Session history could not be loaded.');
    } finally {
      if (!controller.signal.aborted) setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    if (hasPlayers) void loadHistory();
    return () => historyRequest.current?.abort();
  }, [hasPlayers, loadHistory]);

  async function openEdit(id: number) {
    if (disabled || editorActive) return;
    onDraftChange(true);
    setOpeningId(id);
    setEditError('');
    setMessage(null);
    try {
      setEditor(await requestRoster<SessionDetails>(`${sessionsApi}/${id}`));
    } catch (failure) {
      setEditError(failure instanceof Error ? failure.message : 'The session could not be loaded.');
      onDraftChange(false);
    } finally {
      setOpeningId(null);
    }
  }

  async function openAdd() {
    if (disabled || editorActive) return;
    onDraftChange(true);
    setMessage(null);
    setAddError('');
    if (onPreparePlayers) {
      onBusyChange(true);
      try {
        await onPreparePlayers();
      } catch (failure) {
        setAddError(failure instanceof Error ? failure.message : 'The demo players could not be opened. Try again.');
        onDraftChange(false);
        return;
      } finally {
        onBusyChange(false);
      }
    }
    setEditor('add');
  }

  function closeEditor() {
    setEditor(null);
    onDraftChange(false);
  }

  function renderEditor(existing?: SessionDetails) {
    return <SessionForm key={existing?.id ?? 'add'} players={players} existing={existing}
      disabled={disabled} onCancel={closeEditor} onBusyChange={onBusyChange} onSaved={async (count) => {
        await Promise.all([onSaved(), loadHistory()]);
        closeEditor();
        const profiles = count === 1 ? 'the player’s profile' : `${count} player profiles`;
        setMessage(existing
          ? { mode: 'edit', text: `Session updated on ${profiles}.` }
          : { mode: 'add', text: `Session saved to ${profiles}.` });
      }} />;
  }

  return <>
    {hasPlayers && <section className={styles.panel} aria-labelledby="roster-session-history">
      <h2 id="roster-session-history">Session history</h2>
      {message?.mode === 'edit' && <p className={styles.status} role="status">{message.text}</p>}
      {editError && <p className={styles.error} role="alert">{editError}</p>}
      {historyError && <div className={styles.form}>
        <p className={styles.error} role="alert">{historyError}</p>
        <div><button className={styles.secondary} type="button" disabled={disabled || editorActive}
          onClick={() => void loadHistory()}>Reload session history</button></div>
      </div>}
      {!history && !historyError && <p role="status">Loading session history…</p>}
      {history && !history.sessions.length && <p className={styles.muted}>No sessions saved yet.</p>}
      {Boolean(history?.sessions.length) && <ul className={styles.list}>
        {history?.sessions.map(({ id, date, type, players: ids }) => {
          const formattedDate = sessionDateFormat.format(new Date(`${date}T12:00:00Z`));
          const names = ids.map((playerId) => playerNames.get(playerId) ?? 'Player unavailable').join(', ');
          return <li key={id}>
            <div className={formStyles.historyRow}>
              <div className={formStyles.sessionSummary}>
                <p><time dateTime={date}>{formattedDate}</time> · {sessionTypeLabels[type]}</p>
                <p className={styles.muted}>{names}</p>
              </div>
              <button className={styles.secondary} type="button" disabled={disabled || editorActive}
                aria-label={`Edit session on ${formattedDate} for ${names}`}
                onClick={() => void openEdit(id)}>{openingId === id ? 'Opening…' : 'Edit session'}</button>
            </div>
            {editor && editor !== 'add' && editor.id === id && renderEditor(editor)}
          </li>;
        })}
      </ul>}
      {history?.nextBefore != null && <div><button className={styles.secondary} type="button"
        disabled={disabled || editorActive || loadingHistory}
        onClick={() => void loadHistory(history.nextBefore ?? undefined)}>
        {loadingHistory ? 'Loading earlier sessions…' : 'Load earlier sessions'}
      </button></div>}
    </section>}
    <section className={styles.panel} aria-labelledby="roster-add-session">
      <div className={trainingStyles.heading}>
        <h2 id="roster-add-session">Add session</h2>
        {(hasPlayers || onPreparePlayers) && editor !== 'add' && <button className={styles.primary} type="button"
          disabled={disabled || editorActive} onClick={() => void openAdd()}>Add session</button>}
      </div>
      {!hasPlayers && emptyAction}
      {addError && <p className={styles.error} role="alert">{addError}</p>}
      {message?.mode === 'add' && <p className={styles.status} role="status">{message.text}</p>}
      {editor === 'add' && renderEditor()}
    </section>
  </>;
}
