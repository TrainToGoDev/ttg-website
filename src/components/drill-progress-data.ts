import { getCatalog } from '../domain/catalog.ts';
import { scoreStep } from '../domain/progression.ts';
import type { Challenge, DemoProfile, HighestStep } from '../domain/types';
import { countLabel, countResult, drillsById, type TrainingSession } from './hosted-training-data.ts';

export type DrillProgressPoint = {
  key: string;
  date: string;
  count: number | null;
  details: string;
  milestone: HighestStep | null;
};

export type DrillProgressSeries = {
  id: string;
  title: string;
  countLabel: string;
  points: readonly DrillProgressPoint[];
};

type ProgressByDrill = Map<string, Omit<DrillProgressSeries, 'points'> & { points: DrillProgressPoint[] }>;

function addPoint(series: ProgressByDrill, drill: Challenge, point: DrillProgressPoint) {
  const current = series.get(drill.id);
  if (current) {
    current.points.push(point);
    return;
  }
  series.set(drill.id, {
    id: drill.id,
    title: drill.title,
    countLabel: drill.benchmark && drill.benchmark.sections.length > 1 ? `Lowest ${drill.benchmark.consecutive ? 'consecutive makes' : drill.unit} across sections` : countLabel(drill, ''),
    points: [point],
  });
}

function orderedSeries(series: ProgressByDrill) {
  return [...series.values()].sort((a, b) => Number(b.points.some(({ count }) => count !== null)) -
    Number(a.points.some(({ count }) => count !== null)) || b.points.length - a.points.length || a.title.localeCompare(b.title));
}

export function savedDrillProgress(sessions: readonly TrainingSession[]): DrillProgressSeries[] {
  const series: ProgressByDrill = new Map();
  for (const { revision, date, counts, steps } of [...sessions].sort((a, b) => a.date.localeCompare(b.date) || a.revision - b.revision)) {
    const measuredDrills = new Set([...Object.keys(steps), ...Object.keys(counts ?? {})]);
    for (const id of measuredDrills) {
      const drill = drillsById.get(id);
      if (!drill) continue;
      const values = counts?.[id];
      const measured = values && values.some((value) => value !== null);
      const count = values?.length && values.every((value): value is number => value !== null) ? Math.min(...values) : null;
      addPoint(series, drill, {
        key: String(revision),
        date,
        count,
        details: measured ? countResult(id, values) : '—',
        milestone: steps[id] ?? null,
      });
    }
  }
  return orderedSeries(series);
}

export function demoDrillProgress(player: DemoProfile): DrillProgressSeries[] {
  const catalog = getCatalog(player.catalogVersion);
  const series: ProgressByDrill = new Map();
  const history = player.history.map((point, index) => ({ ...point, index })).sort((a, b) => a.date.localeCompare(b.date) || a.index - b.index);
  for (const { date, challengeId, score, index } of history) {
    const drill = catalog.challenges.find(({ id }) => id === challengeId);
    if (!drill) continue;
    addPoint(series, drill, {
      key: String(index),
      date,
      count: score,
      details: `${score} ${drill.benchmark?.consecutive ? 'consecutive ' : ''}${drill.unit}`,
      milestone: scoreStep(drill, player.ageBand, score),
    });
  }
  return orderedSeries(series);
}
