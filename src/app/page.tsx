import Link from 'next/link';
import type { Metadata } from 'next';
import { SiteShell } from '@/components/site-shell';
import { PlayerCard } from '@/components/player-card';
import { CompletionReward } from '@/components/completion-reward';
import { Icon } from '@/components/icon';
import { SkillBadge } from '@/components/skill-badge';
import { categoryLabels, developmentCatalog, tiers, tierLabels } from '@/domain/catalog';
import rewardStyles from '@/components/portal.module.css';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Train to Go (TTG) | Basketball Training',
  description: 'Train to Go helps young basketball players build ball handling, finishing, and shooting skills. Trainers check drill results in person so families can see progress.',
};

const trainingSkills = [
  { category: 'ball-handling', icon: 'hand', description: 'Dribble with control and change direction.' },
  { category: 'finishing', icon: 'hoop', description: 'Make layups and other shots close to the basket.' },
  { category: 'shooting', icon: 'shot', description: 'Build a repeatable shot from different spots on the court.' },
] as const;

const tierDescriptions = {
  control: 'Players learn and practice the basic movements for each skill.',
  shift: 'Players build on the basics with harder drills.',
  elite: 'Players practice advanced drills that demand more speed, control, or accuracy.',
};

function SkillGrid() {
  return <div className={styles.skills}>{trainingSkills.map(({ category, icon, description }) => <article key={category}>
    <h3><Icon name={icon} size={24} />{categoryLabels[category]}</h3>
    <p>{description}</p>
    {tiers.map((tier) => {
      const drills = developmentCatalog.challenges.filter((drill) => drill.category === category && drill.tier === tier);
      return <details className={styles.drillGroup} key={tier}>
        <summary className={styles.categoryBadge}>
          <SkillBadge category={category} tier={tier} size={44}/>
          <span>
            <span className="sr-only">{categoryLabels[category]} </span>
            <strong>{tierLabels[tier]}</strong>
            <small>{drills.length} drills</small>
          </span>
        </summary>
        <ul className={styles.drillList} aria-label={`${tierLabels[tier]} drills`} role="list">
          {drills.map(({ id, title }) => <li key={id}>{title}</li>)}
        </ul>
      </details>;
    })}
  </article>)}</div>;
}

const showHomepageRewards = false;

function HomepageRewards() {
  if (!showHomepageRewards) return null;

  return (
    <div className={styles.programDetails}>
      <section id="rewards" className={styles.detailSection} aria-labelledby="rewards-heading">
        <div className={styles.sectionTop}>
          <h2 id="rewards-heading">What players earn</h2>
          <p>Pass one skill at a level to earn its Skill Badge and wristband. Pass all three skills at that level to earn its shirt.</p>
        </div>
        <section aria-label="Stage wristbands" className={rewardStyles.rewardGrid}>
          {tiers.map(tier => <article key={tier}>
            <div className={`${rewardStyles.wristband} ${rewardStyles[tier]}`}>TTG / {tierLabels[tier].toUpperCase()}</div>
            <h3>{tierLabels[tier]}</h3>
            <p>{tier === 'control' ? 'White' : tier === 'shift' ? 'Orange' : 'Black with gold text'}</p>
          </article>)}
        </section>
        <CompletionReward />
      </section>
    </div>
  );
}

export default function Home() {
  return (
    <SiteShell hideFooterDivider showFooterPreview={false} portalLabel="Player portal">
      <main id="main" className={styles.home}>
        <section className={styles.hero}>
          <div>
            <h1>Basketball training <em>without the guesswork</em></h1>
            <p className={styles.intro}>We help players handle the ball under pressure, score with confidence, and bring those skills into their next game.</p>
            <Link className={styles.primary} href="/preview">See how progress is tracked <Icon /></Link>
          </div>
          <figure className={styles.heroVisual}>
            <div className={styles.court} aria-hidden="true"><svg viewBox="0 0 600 600"><circle cx="300" cy="300" r="245"/><circle cx="300" cy="300" r="170"/><path d="M55 300h490M300 55v490M192 75v135h216V75M192 525V390h216v135"/><circle cx="300" cy="180" r="42"/><circle cx="300" cy="420" r="42"/></svg></div>
            <div className={styles.cardHalo}><PlayerCard name="TTG Player" /></div>
          </figure>
        </section>
        <section className={styles.overview} aria-labelledby="offer-heading">
          <h2 id="offer-heading">What is TTG?</h2>
          <div className={styles.offerGrid}>
            <article>
              <h3><Icon name="ball" size={24} />Basketball training</h3>
              <p>TTG is a basketball training program that helps improve players' scoring and dribbling. Trainers and parents can follow their progress in the TTG dashboard.</p>
            </article>
            <article>
              <h3><Icon name="target" size={24} />Clear drill goals</h3>
              <p>Trainers track results against clear drill targets and log them after each session.</p>
            </article>
            <article>
              <h3><Icon name="chart" size={24} />Badges show progress</h3>
              <p>TTG programs use badges to show the current level of each player within each category.</p>
            </article>
          </div>
        </section>
        <section id="program" className={styles.overview} aria-labelledby="program-heading">
          <h2 id="program-heading">How do badges work?</h2>
          <p className={styles.badgeExplanation}>Badges are earned after a player passes every drill's target goal at their current level. Each level  builds on the one before, providing enough challenge to improve the player's skill gradually over time.</p>
          <ul className={styles.levelBadges} aria-label="Progression levels" role="list">
            {tiers.map((tier) => (
              <li key={tier}>
                <h3><SkillBadge tier={tier} size={48} />{tierLabels[tier]}</h3>
                <p>{tierDescriptions[tier]}</p>
              </li>
            ))}
          </ul>
        </section>
        <section id="system" className={styles.overview} aria-labelledby="skills-heading">
          <h2 id="skills-heading">What players practice</h2>
          <SkillGrid />
        </section>
        <HomepageRewards />
        <section id="contact" className={`${rewardStyles.completionReward} ${styles.contactPanel}`} aria-labelledby="contact-heading">
          <div className={styles.contactCopy}>
            <h2 id="contact-heading">Want to work with us?</h2>
            <p>Talk to the TTG team about basketball training for your player.</p>
          </div>
          <div className={`${rewardStyles.physicalCard} ${styles.contactCard}`} aria-hidden="true">
            <span className={rewardStyles.physicalLogo} />
            <Icon name="ball" size={38} />
          </div>
        </section>
      </main>
    </SiteShell>
  );
}
