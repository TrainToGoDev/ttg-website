import { calculateProgress, passedDrillCount, scoreStep } from './progression';
import type { Catalog, Category, DemoProfile, HighestStep, PlayerProgress } from './types';

export interface SkillHistoryPoint {
  date: string;
  passed: Readonly<Record<Category, number>>;
}

export function skillHistoryPoint(date: string, { categories }: PlayerProgress): SkillHistoryPoint {
  return {
    date,
    passed: {
      'ball-handling': passedDrillCount(categories['ball-handling']),
      finishing: passedDrillCount(categories.finishing),
      shooting: passedDrillCount(categories.shooting),
    },
  };
}

export function demoSkillHistory(catalog: Catalog, player: DemoProfile): SkillHistoryPoint[] {
  const steps: Record<string, HighestStep> = {};
  const points = new Map<string, SkillHistoryPoint>();
  const history = [...player.history].sort((a, b) => a.date.localeCompare(b.date));
  for (const { date, challengeId, score } of history) {
    const drill = catalog.challenges.find(({ id }) => id === challengeId);
    if (!drill) continue;
    const step = scoreStep(drill, player.ageBand, score);
    steps[challengeId] = Math.max(steps[challengeId] ?? 0, step) as HighestStep;
    points.set(date, skillHistoryPoint(date, calculateProgress(catalog, steps)));
  }
  return [...points.values()];
}
