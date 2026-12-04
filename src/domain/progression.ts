import { reachedMilestone } from '../../worker/milestones.js';
import { badgeDefinitions, categories, tiers } from './catalog.ts';
import type { AgeBand, Catalog, CategoryProgress, Challenge, HighestStep, HighestSteps, PlayerProgress } from './types';

const rewardColors = { control: 'White', shift: 'Orange', elite: 'Black with gold text' };

export function formatBenchmark(challenge: Challenge): string {
  const { benchmark, durationSeconds, unit } = challenge;
  if (!benchmark) return '';
  const score = benchmark.maxMakes && benchmark.minimum !== benchmark.maxMakes
    ? `${benchmark.minimum}/${benchmark.maxMakes}` : String(benchmark.minimum);
  const time = durationSeconds === 105 ? '1 minute, 45 seconds' : `${durationSeconds} seconds`;
  return `${score} ${benchmark.consecutive ? 'consecutive ' : ''}${unit}${benchmark.sections.length > 1 ? ' at each listed section' : ''}${durationSeconds ? ` in ${time}` : ''}`;
}

export function scoreStep(challenge: Challenge, ageBand: AgeBand, score: number): HighestStep {
  return reachedMilestone(challenge, ageBand, score) as HighestStep;
}

export function passedDrillCount({ completed }: CategoryProgress): number {
  return completed.control + completed.shift + completed.elite;
}

export function calculateProgress(catalog: Catalog, highestSteps: HighestSteps): PlayerProgress {
  const knownIds = new Set(catalog.challenges.map(({ id }) => id));
  for (const [id, step] of Object.entries(highestSteps)) {
    if (!knownIds.has(id) || !Number.isInteger(step) || step < 0 || step > 5) {
      throw new Error('Preview progress requires a known drill and a whole milestone step from 0 to 5.');
    }
  }

  const categoryProgress = Object.fromEntries(categories.map((category) => {
    const progress: CategoryProgress = {
      unlockedTier: 'control',
      completed: { control: 0, shift: 0, elite: 0 },
      required: { control: 0, shift: 0, elite: 0 },
      stageComplete: { control: false, shift: false, elite: false },
    };
    let unlocked = true;
    for (const [index, tier] of tiers.entries()) {
      const drills = catalog.challenges.filter((drill) => drill.category === category && drill.tier === tier);
      if (drills.length === 0) throw new Error('Every category stage requires at least one drill.');
      progress.required[tier] = drills.length;
      if (!unlocked) continue;
      // Unset targets are visible in the preview, but never receive demonstration credit.
      progress.completed[tier] = drills.filter((drill) =>
        highestSteps[drill.id] === 5 && (drill.benchmark || Object.keys(drill.targets).length),
      ).length;
      progress.stageComplete[tier] = progress.completed[tier] === drills.length;
      if (progress.stageComplete[tier]) {
        progress.unlockedTier = tiers[index + 1] ?? 'complete';
      } else {
        progress.unlockedTier = tier;
        unlocked = false;
      }
    }
    return [category, progress];
  })) as PlayerProgress['categories'];

  const allEliteComplete = categories.every((category) => categoryProgress[category].stageComplete.elite);
  return {
    categories: categoryProgress,
    allEliteComplete,
    badges: badgeDefinitions.map((badge) => ({
      ...badge, earned: categoryProgress[badge.category].stageComplete[badge.tier],
    })),
    wristbands: tiers.flatMap((tier) => categories.map((category) => ({
      id: `wristband-${category}-${tier}`, category, tier, color: rewardColors[tier],
      earned: categoryProgress[category].stageComplete[tier],
    }))),
    shirts: tiers.map((tier) => ({
      id: `shirt-${tier}`, tier, color: rewardColors[tier],
      earned: categories.every((category) => categoryProgress[category].stageComplete[tier]),
    })),
    tradingCard: { id: 'trading-card-full-program', earned: allEliteComplete },
  };
}
