'use client';

import { useState, type ReactNode } from 'react';
import { highestLeadUpStep } from '../../worker/milestones.js';
import type { DrillProgressSeries } from './drill-progress-data';
import { drillsById, sessionDateFormat, sessionMilestoneLabels } from './hosted-training-data';
import portalStyles from './live-portal.module.css';
import styles from './drill-progress-chart.module.css';

type Point = DrillProgressSeries['points'][number];
type Source = 'saved' | 'demo';
type Tick = { value: number; label: string };

const milestoneTicks = sessionMilestoneLabels.map((label, value) => ({ value, label }));
const dateLabel = (date: string) => sessionDateFormat.format(new Date(`${date}T12:00:00Z`));

function Trend({ label, points, metric, ticks, positions }: {
  label: string;
  points: readonly Point[];
  metric: 'count' | 'milestone';
  ticks: Tick[];
  positions: number[];
}) {
  const values = points.map((point) => point[metric]);
  if (values.every((value) => value === null)) return <div className={styles.trend}>
    <h3>{label}</h3>
    <p className={portalStyles.muted}>{metric === 'count' ? 'No complete counts recorded.' : 'No milestones recorded.'}</p>
  </div>;

  const max = metric === 'milestone' ? ticks.length - 1 : ticks[ticks.length - 1].value;
  const y = (value: number) => {
    const position = metric === 'milestone' && value === 5 ? max : value;
    return (1 - position / max) * 100;
  };
  const line = values.map((value, index) => {
    if (value === null) return '';
    const command = index > 0 && values[index - 1] !== null ? 'L' : 'M';
    return `${command}${positions[index]},${y(value)}`;
  }).join(' ');

  return <div className={`${styles.trend} ${metric === 'milestone' ? styles.milestone : ''}`}>
    <h3>{label}</h3>
    <div className={styles.graph}>
      <div className={styles.verticalAxis} aria-hidden="true">
        {ticks.map(({ value, label: tick }) => <span key={value} style={{ top: `${y(value)}%` }}>{tick}</span>)}
      </div>
      <svg className={styles.plot} role="img" aria-label={`${metric === 'milestone' ? 'Milestones' : label} over time`}>
        {ticks.map(({ value }) => <line key={value} className={styles.gridLine}
          x1="0%" x2="100%" y1={`${y(value)}%`} y2={`${y(value)}%`} />)}
        <svg viewBox="0 0 100 100" width="100%" height="100%" preserveAspectRatio="none">
          <path className={styles.line} d={line} vectorEffect="non-scaling-stroke" />
        </svg>
        {values.map((value, index) => value !== null && <circle key={points[index].key} className={styles.marker}
          cx={`${positions[index]}%`} cy={`${y(value)}%`} r="3.5" />)}
      </svg>
    </div>
  </div>;
}

export function DrillProgressChart({ series, demoSeries = [], loading, olderSessions }: {
  series: readonly DrillProgressSeries[];
  demoSeries?: readonly DrillProgressSeries[];
  loading?: boolean;
  olderSessions?: ReactNode;
}) {
  const [choice, setChoice] = useState<Source>();
  const [drillId, setDrillId] = useState('');
  const canSwitchSource = series.length > 0 && demoSeries.length > 0;
  const source = canSwitchSource && choice ? choice : series.length ? 'saved' : 'demo';
  const drills = source === 'saved' ? series : demoSeries;
  const drill = drills.find(({ id }) => id === drillId)
    ?? drills.find(({ points }) => points.some(({ count }) => count !== null))
    ?? drills.find(({ points }) => points.some(({ milestone }) => milestone !== null))
    ?? drills[0];
  const points = drill?.points ?? [];
  const challenge = drill && drillsById.get(drill.id);
  const lastLeadUpStep = highestLeadUpStep(challenge);
  const visibleMilestoneTicks = milestoneTicks.filter(({ value }) => value <= lastLeadUpStep || value === 5);
  const first = points[0]?.date;
  const last = points[points.length - 1]?.date;
  const positions = points.map((_, index) => points.length > 1 ? index / (points.length - 1) * 100 : 50);
  const maxCount = points.reduce((max, { count }) => Math.max(max, count ?? 0), 1);
  const step = Math.ceil(maxCount / 4);
  const countTicks = Array.from({ length: Math.ceil(maxCount / step) + 1 }, (_, index) => ({
    value: index * step, label: String(index * step),
  }));

  return <section className={portalStyles.panel} aria-labelledby="trainer-progress">
    <h2 id="trainer-progress">Progress</h2>
    {drill ? <>
      <div className={`${portalStyles.form} ${styles.controls}`}>
        {canSwitchSource && <label>Progress source
          <select value={source} onChange={(event) => {
            setChoice(event.target.value as Source);
            setDrillId('');
          }}>
            <option value="saved">Saved sessions</option>
            <option value="demo">Demo sessions</option>
          </select>
        </label>}
        <label>Drill
          <select value={drill.id} onChange={(event) => setDrillId(event.target.value)}>
            {drills.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
          </select>
        </label>
      </div>
      {source === 'demo' && !canSwitchSource && <p className={portalStyles.muted}>Showing demo sessions.</p>}
      {points.length > 0 ? <>
        <div className={styles.trends}>
          <Trend label={drill.countLabel} metric="count" points={points} positions={positions} ticks={countTicks} />
          <Trend label="Milestone" metric="milestone" points={points} positions={positions} ticks={visibleMilestoneTicks} />
          <div className={`${styles.dateAxis} ${first === last ? styles.singleDate : ''}`} aria-hidden="true">
            <span>{dateLabel(first)}</span>
            {first !== last && <span>{dateLabel(last)}</span>}
          </div>
          {points.length > 1 && <p className={`${portalStyles.muted} ${styles.axisLabel}`}>Sessions in date order</p>}
        </div>
        <details className={styles.details}>
          <summary>View results by date</summary>
          <table>
            <caption className="sr-only">{drill.title} results by date</caption>
            <thead><tr><th scope="col">Date</th><th scope="col">Result</th><th scope="col">Milestone</th></tr></thead>
            <tbody>{points.map(({ key, date, details, milestone }) => <tr key={key}>
              <th scope="row"><time dateTime={date}>{dateLabel(date)}</time></th>
              <td>{details}</td>
              <td>{milestone === null ? '—' : sessionMilestoneLabels[milestone]}</td>
            </tr>)}</tbody>
          </table>
        </details>
      </> : <p className={portalStyles.muted}>No results for this drill yet.</p>}
    </> : loading ? <p role="status">Loading drill progress…</p> : <p className={portalStyles.muted}>No drill results recorded yet.</p>}
    {olderSessions && <div>{olderSessions}</div>}
  </section>;
}
