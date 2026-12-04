import { getCatalog } from '@/domain/catalog';
import type { DemoProfile } from '@/domain/types';
import { drillsById, sessionDateFormat, sessionResults, sessionTypeLabels, type TrainingSession } from './hosted-training-data';
import styles from './live-portal.module.css';
import trainingStyles from './hosted-player-training.module.css';

export function SessionHistoryEntries({ sessions, label, showNotes = false, expandLatest = false }: {
  sessions: TrainingSession[];
  label: string;
  showNotes?: boolean;
  expandLatest?: boolean;
}) {
  return <ul className={styles.list} aria-label={label}>
    {sessions.map((session, index) => {
      const results = sessionResults(session);
      return <li key={session.revision}>
        <details className={trainingStyles.history} open={expandLatest && index === 0 ? true : undefined}>
          <summary>
            <time dateTime={session.date}>{sessionDateFormat.format(new Date(`${session.date}T12:00:00Z`))}</time>
            {session.type && ` · ${sessionTypeLabels[session.type]}`}
          </summary>
          {showNotes && session.note && <p className={trainingStyles.note}>{session.note}</p>}
          {results.length ? <ul className={trainingStyles.changes}>
            {results.map(({ id, result }) => <li key={id}>{drillsById.get(id)?.title ?? id} · {result}</li>)}
          </ul> : <p className={styles.muted}>Practice session</p>}
        </details>
      </li>;
    })}
  </ul>;
}

export function DemoAssessmentHistory({ profile }: { profile: DemoProfile }) {
  const { challenges } = getCatalog(profile.catalogVersion);
  const drills = new Map(challenges.map((drill) => [drill.id, drill]));

  return <section className={styles.panel} aria-labelledby="demo-assessment-history">
    <h2 id="demo-assessment-history">Demo assessment history</h2>
    {profile.history.length === 0 ? <p className={styles.muted}>No sample assessments recorded.</p>
      : <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption>Sample scores from the original demo profile</caption>
          <thead><tr><th scope="col">Date</th><th scope="col">Drill</th><th scope="col">Score</th></tr></thead>
          <tbody>{profile.history.map(({ date, challengeId, score }, index) => {
            const drill = drills.get(challengeId);
            return <tr key={`${date}:${challengeId}:${index}`}>
              <td><time dateTime={date}>{sessionDateFormat.format(new Date(`${date}T12:00:00Z`))}</time></td>
              <td>{drill?.title ?? challengeId}</td>
              <td>{score}{drill && ` ${drill.unit}`}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
  </section>;
}
