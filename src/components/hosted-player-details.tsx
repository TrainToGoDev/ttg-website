'use client';

import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { categoryLabels, developmentCatalog, tierLabels } from '@/domain/catalog';
import { calculateProgress } from '@/domain/progression';
import type { AgeBand, Category, Challenge, DemoProfile, HighestSteps, PlayerProgress, Tier } from '@/domain/types';
import { AttributeBars } from './attribute-bars';
import { BadgeCollection } from './badge-collection';
import { DrillProgressChart } from './drill-progress-chart';
import { demoDrillProgress, savedDrillProgress } from './drill-progress-data';
import { drillGroups, sessionDateFormat, type TrainingSession } from './hosted-training-data';
import { DemoAssessmentHistory, SessionHistoryEntries } from './hosted-training-history';
import styles from './live-portal.module.css';
import trainingStyles from './hosted-player-training.module.css';

const tabs = ['Skills', 'Badges', 'Progress'] as const;
type Tab = typeof tabs[number];
type PlayerTraining = {
  ageBand: AgeBand;
  steps: HighestSteps;
  approvals: Partial<Record<string, string>>;
  sessions: TrainingSession[];
};
type ApprovalActions = (category: Category, tier: Tier, index: number, drills: readonly Challenge[]) => ReactNode;

export const playerSessionHistoryId = 'player-session-history';

function PlayerBadges({ training, progress, approvalActions, approvalFeedback }: {
  training: PlayerTraining;
  progress: PlayerProgress;
  approvalActions?: ApprovalActions;
  approvalFeedback?: ReactNode;
}) {
  const { steps, approvals } = training;
  return <>
    <section className={styles.panel} aria-labelledby="player-category-approvals">
      <h2 id="player-category-approvals">Category approvals</h2>
      {approvalFeedback}
      {drillGroups.map(({ category, groups }) => <details className={trainingStyles.group} key={category}>
        <summary>{categoryLabels[category]}</summary>
        <ul className={styles.list} aria-label={`${categoryLabels[category]} approvals`}>
          {groups.map(({ tier, drills }, index) => {
            const approvedAt = approvals[`${category}:${tier}`];
            const completed = drills.filter(({ id }) => steps[id] === 5).length;
            return <li key={tier}>
              <div className={trainingStyles.heading}>
                <div>
                  <strong>{tierLabels[tier]}</strong>
                  <p className={styles.muted}>{completed} of {drills.length} drills at Goal</p>
                </div>
                {approvedAt ? <span className={styles.status}>Approved · <time dateTime={approvedAt}>
                  {sessionDateFormat.format(new Date(approvedAt))}
                </time></span> : approvalActions?.(category, tier, index, drills) ??
                  <span className={styles.muted}>Pending</span>}
              </div>
            </li>;
          })}
        </ul>
      </details>)}
    </section>
    <section className={styles.panel} aria-labelledby="player-badge-collection">
      <h2 id="player-badge-collection">Badge collection</h2>
      <BadgeCollection progress={progress} />
    </section>
  </>;
}

export function HostedPlayerDetails({
  training, demoProfile, initialTab = 'Skills', sessionActions, sessionFeedback, earlierSessions, trainer = false,
  approvalActions, approvalFeedback,
}: {
  training: PlayerTraining | null;
  demoProfile?: DemoProfile;
  initialTab?: 'Skills' | 'Progress';
  sessionActions?: ReactNode;
  sessionFeedback?: ReactNode;
  earlierSessions?: ReactNode;
  trainer?: boolean;
  approvalActions?: ApprovalActions;
  approvalFeedback?: ReactNode;
}) {
  const prefix = useId();
  const [tab, setTab] = useState<Tab>(initialTab);
  const tabId = (name: Tab) => `${prefix}-tab-${name}`;
  const panelId = (name: Tab) => `${prefix}-panel-${name}`;

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: Tab;
    switch (event.key) {
      case 'ArrowRight': next = tabs[(index + 1) % tabs.length]; break;
      case 'ArrowLeft': next = tabs[(index + tabs.length - 1) % tabs.length]; break;
      case 'Home': next = tabs[0]; break;
      case 'End': next = tabs[tabs.length - 1]; break;
      default: return;
    }
    event.preventDefault();
    setTab(next);
    document.getElementById(tabId(next))?.focus();
  }

  const approvedSteps = Object.fromEntries(developmentCatalog.challenges
    .filter(({ category, tier }) => training?.approvals[`${category}:${tier}`])
    .map(({ id }) => [id, 5 as const]));
  const progress = calculateProgress(developmentCatalog, approvedSteps);
  const unavailable = sessionFeedback ?? <p role="status">Loading training records…</p>;

  return <div className={styles.details}>
    <div className={styles.tabs} role="tablist" aria-label="Player details">
      {tabs.map((name, index) => <button key={name} id={tabId(name)} type="button" role="tab"
        aria-selected={tab === name} aria-controls={panelId(name)} tabIndex={tab === name ? 0 : -1}
        onClick={() => setTab(name)} onKeyDown={(event) => moveTab(event, index)}>{name}</button>)}
    </div>
    <section role="tabpanel" id={panelId('Skills')} aria-labelledby={tabId('Skills')} tabIndex={0} hidden={tab !== 'Skills'}>
      {training ? <AttributeBars catalog={developmentCatalog} ageBand={training.ageBand}
        progress={progress} highestSteps={training.steps} trainer={trainer} /> : unavailable}
    </section>
    <section role="tabpanel" id={panelId('Badges')} aria-labelledby={tabId('Badges')} tabIndex={0} hidden={tab !== 'Badges'}>
      <div className={styles.details}>
        {training ? <PlayerBadges training={training} progress={progress} approvalActions={approvalActions} approvalFeedback={approvalFeedback} /> : unavailable}
      </div>
    </section>
    <section role="tabpanel" id={panelId('Progress')} aria-labelledby={tabId('Progress')} tabIndex={0} hidden={tab !== 'Progress'}>
      <div className={styles.details}>
        {(training || demoProfile) && <DrillProgressChart series={savedDrillProgress(training?.sessions ?? [])}
          demoSeries={demoProfile ? demoDrillProgress(demoProfile) : []} />}
        <section className={styles.panel} id={playerSessionHistoryId} aria-labelledby="player-sessions-title">
          <h2 id="player-sessions-title">Session history</h2>
          {training ? sessionFeedback : unavailable}
          {sessionActions}
          {training && (training.sessions.length > 0
            ? <SessionHistoryEntries sessions={training.sessions} label="Session history" showNotes={trainer} expandLatest />
            : <p className={styles.muted}>No sessions saved yet.</p>)}
          {earlierSessions}
        </section>
        {demoProfile && <DemoAssessmentHistory profile={demoProfile} />}
      </div>
    </section>
  </div>;
}
