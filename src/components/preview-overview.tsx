import Link from 'next/link';
import { PlayerCard } from './player-card';
import { Icon } from './icon';
import { getCatalog, categoryLabels, tierLabels } from '@/domain/catalog';
import { demoProfiles } from '@/domain/demo';
import { calculateProgress, formatBenchmark } from '@/domain/progression';
import styles from './portal.module.css';

export function DemoPlayerGrid({ trainer = false }: { trainer?: boolean }) {
  return <div className={styles.profileGrid}>{demoProfiles.map((player) => (
    <article className={styles.profileTile} key={player.id}>
      <div className={styles.profileCard}><PlayerCard name={player.displayName} compact /></div>
      <div className={styles.profileTileBody}>
        {trainer && <span className={styles.eyebrow}>{player.history.length ? 'KEEP BUILDING' : 'BUILDING A BASELINE'}</span>}
        <h3>{player.displayName}</h3>
        {trainer && <p>{player.focus}</p>}
        <Link className={styles.goldLink} href={`/${trainer ? 'trainer' : 'family'}/players/${player.id}`}
          aria-label={trainer ? undefined : `See progress for ${player.displayName}`}>
          {trainer ? 'View training layout' : 'See progress'} <Icon />
        </Link>
      </div>
    </article>
  ))}</div>;
}

export function TrainerAtAGlance() {
  return <section className={styles.panel} aria-labelledby="training-at-a-glance">
    <div className={styles.sectionHeading}><h2 id="training-at-a-glance">TRAINING AT A GLANCE</h2><span>Preview only</span></div>
    <div className={styles.roster}>{demoProfiles.map((player) => {
      const catalog = getCatalog(player.catalogVersion);
      const progress = calculateProgress(catalog, player.highestSteps);
      const step = (id: string) => player.highestSteps[id] ?? 0;
      const goal = catalog.challenges
        .filter(({ category, tier, id }) => progress.categories[category].unlockedTier === tier && step(id) < 5)
        .sort((a, b) => step(b.id) - step(a.id))[0];
      return <Link key={player.id} href={`/trainer/players/${player.id}`}>
        <span className={styles.avatar} aria-hidden="true">{player.displayName[0]}</span>
        <div><strong>{player.displayName}</strong><span>Age {player.age}{goal && ` · ${categoryLabels[goal.category]} ${tierLabels[goal.tier]}`}</span></div>
        <span className={styles.rosterFocus}><b>Next goal:</b> {goal ? `${goal.title} · ${formatBenchmark(goal)}` : 'All drill goals reached'}</span>
        <Icon/>
      </Link>;
    })}</div>
    <p className={styles.muted}>Assessment reminders, attendance, and packages are not connected. Assessment rhythm remains every fourth completed session.</p>
  </section>;
}
