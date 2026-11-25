import { categoryLabels, tierLabels } from '@/domain/catalog';
import type { PlayerProgress } from '@/domain/types';
import { SkillBadge } from './skill-badge';
import styles from './badge-collection.module.css';

const badgeCategories = ['ball-handling', 'finishing', 'shooting'] as const;

export function BadgeCollection({ progress, evaluationDate, demo = false }: {
  progress: PlayerProgress; evaluationDate?: string; demo?: boolean;
}) {
  return <>
    {evaluationDate && <p className={styles.evaluation}>Latest evaluation <time dateTime={evaluationDate}>{evaluationDate}</time></p>}
    {badgeCategories.map((category) => <section className={styles.category} key={category}>
      <h3>{categoryLabels[category]}</h3>
      <ul className={styles.collection} aria-label={`${categoryLabels[category]} badges`} role="list">
        {progress.badges.filter((badge) => badge.category === category).map((badge) => <li className={styles.badge} key={badge.id} data-badge-id={badge.id} data-earned={badge.earned}>
          <SkillBadge category={category} tier={badge.tier} earned={badge.earned}/>
          <h4>{tierLabels[badge.tier]}</h4>
          <p className={styles.description}>Pass every {tierLabels[badge.tier]} {categoryLabels[category]} drill.</p>
          <p className={styles.status}>{badge.earned ? 'Earned' : 'Locked'}{demo && ' · Fictional demo'}</p>
        </li>)}
      </ul>
    </section>)}
  </>;
}
