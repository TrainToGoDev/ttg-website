'use client';

import { useId, useState, type KeyboardEvent } from 'react';
import { categories, categoryLabels, tiers, tierLabels } from '@/domain/catalog';
import { formatBenchmark } from '@/domain/progression';
import type { AgeBand, Catalog, Category, HighestSteps, PlayerProgress, Tier } from '@/domain/types';
import styles from './attribute-bars.module.css';

const steps = ['B1', 'B2', 'B3', 'B4', 'Goal'];

export function AttributeBars({ catalog, ageBand, progress, highestSteps, demo = false, trainer = false }: {
  catalog: Catalog;
  ageBand: AgeBand;
  progress: PlayerProgress;
  highestSteps: HighestSteps;
  demo?: boolean;
  trainer?: boolean;
}) {
  const id = useId();
  const [category, setCategory] = useState<Category>('ball-handling');
  const startingTier = progress.categories['ball-handling'].unlockedTier;
  const [tier, setTier] = useState<Tier>(startingTier === 'complete' ? 'elite' : startingTier);
  const [selectedId, setSelectedId] = useState('');
  const categoryProgress = progress.categories[category];
  const currentTier = categoryProgress.unlockedTier === 'complete' ? 'elite' : categoryProgress.unlockedTier;
  const locked = tiers.indexOf(tier) > tiers.indexOf(currentTier);
  const blurDrills = locked && !trainer;
  const drills = catalog.challenges.filter((drill) => drill.category === category && drill.tier === tier);
  const selected = drills.find((drill) => drill.id === selectedId) ?? drills[0];
  const usesBenchmarks = Boolean(selected.benchmark);
  const completed = demo ? categoryProgress.completed[tier] : drills.filter((drill) => highestSteps[drill.id] === 5).length;

  function selectCategory(next: Category) {
    setCategory(next); setSelectedId('');
    const nextTier = progress.categories[next].unlockedTier;
    setTier(nextTier === 'complete' ? 'elite' : nextTier);
  }
  function moveCategory(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? categories[(index + 1) % categories.length]
      : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? categories[(index + categories.length - 1) % categories.length]
      : event.key === 'Home' ? categories[0] : event.key === 'End' ? categories[categories.length - 1] : null;
    if (next) { event.preventDefault(); selectCategory(next); document.getElementById(`${id}-${next}`)?.focus(); }
  }

  return <section className={styles.panel} aria-label="Skill progression">
    {trainer && <div className={styles.context} aria-live="polite">
      <span>{categoryLabels[category]} / {tierLabels[tier]}{demo ? ' / Demo' : ''}</span>
      <h2>{selected.title}</h2><p>{selected.instructions}</p>
    </div>}
    <div className={styles.categories} role="group" aria-label="Skill categories">
      {categories.map((item, index) => {
        const level = progress.categories[item].unlockedTier;
        return <button className={styles.skillButton} type="button" id={`${id}-${item}`} aria-label={categoryLabels[item]} aria-describedby={`${id}-${item}-level`} aria-pressed={category === item} key={item} onClick={() => selectCategory(item)} onKeyDown={(event) => moveCategory(event, index)}>
          <span>{categoryLabels[item]}</span>
          <strong id={`${id}-${item}-level`}><span className="sr-only">Current level: </span>{level === 'complete' ? 'Complete' : tierLabels[level]}</strong>
        </button>;
      })}
    </div>
    <div className={styles.stageHeading}><h3>{categoryLabels[category]} milestones</h3><span>{completed} / {categoryProgress.required[tier]} {usesBenchmarks ? 'passed' : 'goals'}{demo ? ' · Demo' : ''}</span></div>
    <div className={styles.stages} role="group" aria-label="Stage preview">{tiers.map((item) => <button type="button" aria-pressed={tier === item} key={item} onClick={() => { setTier(item); setSelectedId(''); }}>{tierLabels[item]}</button>)}</div>
    <div className={blurDrills ? styles.lockedArea : undefined}>
      <div className={blurDrills ? `${styles.drills} ${styles.lockedDrills}` : styles.drills} inert={blurDrills}>{drills.map((drill) => {
        const targets = drill.targets[ageBand];
        const goal = targets?.goal ?? drill.benchmark?.minimum;
        const values = [targets?.b1, targets?.b2, targets?.b3, targets?.b4, goal];
        const milestones = steps.flatMap((label, index) =>
          targets && values[index] === undefined ? [] : [{ label, target: values[index], step: index + 1 }]);
        const credit = highestSteps[drill.id] ?? 0;
        const earned = (!demo || !locked) && (targets || (drill.benchmark && credit === 5)) ? credit : 0;
        const next = milestones.find(({ step }) => step > earned);
        const nextUnit = next?.target === 1 ? drill.unit.slice(0, -1) : drill.unit;
        const perSection = (drill.benchmark?.sections.length ?? 0) > 1 ? ' per section' : '';
        const status = goal === undefined ? 'Targets unset' : demo && locked ? 'Locked stage' : earned === 5 ? `Goal complete${demo ? ' · Demo' : ''}`
          : targets && next ? `Next ${next.label} · ${next.target} ${nextUnit}${perSection}` : 'Goal pending';
        const earnedCount = milestones.filter(({ step }) => step <= earned).length;
        const progressText = targets ? `${earnedCount} of ${milestones.length} ${demo ? 'demo ' : ''}milestones earned. ${status}.` : status;
        const title = <><strong>{drill.title}</strong><span>{drill.benchmark ? formatBenchmark(drill) : `${drill.durationSeconds} sec · ${drill.unit}`}</span></>;
        return <article className={styles.drill} data-selected={trainer && selected.id === drill.id} key={drill.id}>
          {trainer ? <button className={styles.drillTitle} type="button" aria-label={`View ${drill.title} instructions`}
            aria-pressed={selected.id === drill.id} onClick={() => setSelectedId(drill.id)}>{title}</button>
            : <div className={styles.drillTitle}>{title}</div>}
          <div className={styles.milestones} style={{ gridTemplateColumns: `repeat(${milestones.length}, minmax(0, 1fr))` }}
            role="progressbar" aria-label={`${drill.title} milestones`} aria-valuemin={0} aria-valuemax={milestones.length} aria-valuenow={earnedCount} aria-valuetext={progressText}>
            {milestones.map(({ label, target, step }) => <div data-step={label} data-earned={target !== undefined && earned >= step} key={label}>
              <span className={styles.segment} /><span className={styles.target}><span>{label}</span><strong>{target ?? '—'}</strong></span>
            </div>)}
          </div>
          <p className={styles.drillStatus}>{status}</p>
        </article>;
      })}</div>
      {blurDrills && <p className={styles.unlockOverlay} role="status">{demo
        ? `Complete all ${tierLabels[tiers[tiers.indexOf(tier) - 1]]} ${usesBenchmarks ? 'tests' : 'goals'} in ${categoryLabels[category]} to unlock this stage.`
        : `This tier unlocks after ${categoryLabels[category]} ${tierLabels[currentTier]} is approved.`}</p>}
    </div>
  </section>;
}
