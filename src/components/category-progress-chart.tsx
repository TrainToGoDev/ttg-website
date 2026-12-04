import { categoryLabels } from '@/domain/catalog';
import type { SkillHistoryPoint } from '@/domain/skill-history';
import styles from './category-progress-chart.module.css';

const series = [
  { category: 'ball-handling', style: styles.ballHandling, radius: 6 },
  { category: 'finishing', style: styles.finishing, radius: 4 },
  { category: 'shooting', style: styles.shooting, radius: 2 },
] as const;
const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const shortDateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export function CategoryProgressChart({ points, demo = false }: { points: readonly SkillHistoryPoint[]; demo?: boolean }) {
  const latest = points[points.length - 1];
  const largestCount = points.reduce((max, { passed }) => Math.max(max, ...Object.values(passed)), 1);
  const tickStep = Math.ceil(largestCount / 4);
  const intervals = Math.ceil(largestCount / tickStep);
  const upperBound = intervals * tickStep;
  const ticks = Array.from({ length: intervals + 1 }, (_, index) => index * tickStep);
  const countY = (count: number) => (upperBound - count) / upperBound * 100;
  const start = Date.parse(points[0]?.date);
  const end = Date.parse(latest?.date);
  const multipleDates = points.length > 1;
  const dateX = (date: string) => multipleDates ? (Date.parse(date) - start) / (end - start) * 100 : 50;

  return (
    <section className={styles.panel}>
      <h2>Skill progress over time</h2>
      {latest ? <>
        <p className={styles.description}>
          Each date shows the total drills passed in each skill after that day’s {demo ? 'demo results' : 'trainer confirmations'}.
        </p>
        <ul className={styles.legend} aria-label="Drills passed by skill">
          {series.map(({ category, style }) => (
            <li key={category} className={style}>
              <span>
                <svg width="26" height="10" aria-hidden="true">
                  <line className={styles.seriesLine} x1="1" x2="25" y1="5" y2="5" />
                </svg>
                {categoryLabels[category]}
              </span>
              <strong>{latest.passed[category]}</strong>
            </li>
          ))}
        </ul>
        <div className={styles.graph}>
          <div className={styles.countAxis} aria-hidden="true">
            {ticks.map((tick) => <span key={tick} style={{ top: `${countY(tick)}%` }}>{tick}</span>)}
          </div>
          <svg className={styles.plot} role="img" aria-label="Drills passed over time">
            {ticks.map((tick) => {
              const y = `${countY(tick)}%`;
              return <line key={tick} className={styles.gridLine} x1="0%" x2="100%" y1={y} y2={y} />;
            })}
            {multipleDates && <svg viewBox="0 0 100 100" width="100%" height="100%" preserveAspectRatio="none">
              {series.map(({ category, style }) => (
                <polyline
                  key={category}
                  className={`${style} ${styles.seriesLine}`}
                  points={points.map(({ date, passed }) => `${dateX(date)},${countY(passed[category])}`).join(' ')}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>}
            {series.map(({ category, style, radius }) => (
              <circle
                key={category}
                className={`${style} ${styles.marker}`}
                cx={`${dateX(latest.date)}%`}
                cy={`${countY(latest.passed[category])}%`}
                r={radius}
              />
            ))}
          </svg>
          <div className={`${styles.dateAxis} ${multipleDates ? '' : styles.singleDate}`} aria-hidden="true">
            <span>{dateFormat.format(start)}</span>
            {points.length > 2 && <span className={styles.middleDate}>{shortDateFormat.format((start + end) / 2)}</span>}
            {multipleDates && <span>{dateFormat.format(end)}</span>}
          </div>
        </div>
        <details className={styles.details}>
          <summary>View drills passed by date</summary>
          <table>
            <caption className="sr-only">Drills passed by skill and date</caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                {series.map(({ category }) => <th key={category} scope="col">{categoryLabels[category]}</th>)}
              </tr>
            </thead>
            <tbody>
              {points.map(({ date, passed }) => (
                <tr key={date}>
                  <th scope="row"><time dateTime={date}>{dateFormat.format(Date.parse(date))}</time></th>
                  {series.map(({ category }) => <td key={category}>{passed[category]}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </> : <div className={styles.empty}>
        {demo && <h3>BUILDING A BASELINE.</h3>}
        <p className={styles.description}>{demo ? 'No fictional test history yet.' : 'No trainer-confirmed results yet.'}</p>
      </div>}
    </section>
  );
}
