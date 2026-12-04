import { categories, developmentCatalog, retiredShootingDrills, tiers } from '../domain/catalog.ts';
import type { Challenge, HighestSteps } from '@/domain/types';

export type SessionType = 'individual' | 'group';
export type DrillCounts = Readonly<Record<string, readonly (number | null)[]>>;
export type TrainingSession = {
  revision: number;
  date: string;
  note?: string;
  steps: HighestSteps;
  type?: SessionType;
  practiced?: string[];
  counts?: DrillCounts;
};

export const sessionTypeLabels = { individual: 'Individual session', group: 'Group session' };
export const milestoneLabels = ['Not started', 'B1', 'B2', 'B3', 'B4', 'Goal'];
export const sessionMilestoneLabels = ['Below B1', ...milestoneLabels.slice(1)];
export const drillNames = new Map(developmentCatalog.challenges.map(({ id, title }) => [id, title]));
export const drillsById = new Map([...developmentCatalog.challenges, ...retiredShootingDrills].map((drill) => [drill.id, drill]));
export const drillGroups = categories.map((category) => ({
  category,
  groups: tiers.map((tier) => ({
    tier,
    drills: developmentCatalog.challenges.filter((drill) => drill.category === category && drill.tier === tier),
  })),
}));

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
export const sessionDateFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'short', day: 'numeric' });

export function trainingToday() {
  const parts = dayFormat.formatToParts(new Date());
  return ['year', 'month', 'day'].map((part) => parts.find(({ type }) => type === part)?.value).join('-');
}

export function countSections(drill?: Challenge) {
  return drill?.benchmark?.sections.length ? drill.benchmark.sections : [''];
}

export function countLabel(drill: Challenge | undefined, section: string) {
  if (drill?.unit === 'reps') return drill.durationSeconds ? `Reps in ${drill.durationSeconds} seconds` : 'Reps';
  const unit = drill?.benchmark?.consecutive ? 'consecutive makes' : drill?.unit ?? 'makes';
  const location = section === 'Total' || (drill?.benchmark?.consecutive && drill.benchmark.sections.length === 1) ? '' : section;
  return location ? `${location} ${unit}` : unit[0].toUpperCase() + unit.slice(1);
}

export function countResult(id: string, counts: readonly (number | null)[]) {
  const drill = drillsById.get(id);
  const sections = countSections(drill);
  const benchmark = drill?.benchmark;
  const parts = counts.flatMap((count, index) => {
    if (count === null) return [];
    if (!drill) return [String(count)];
    if (drill.unit === 'reps') return [`${count} ${countLabel(drill, '').toLowerCase()}`];
    const section = sections[index] === 'Total' || (benchmark?.consecutive && sections.length === 1) ? '' : sections[index];
    const unit = benchmark?.consecutive ? 'consecutive makes' : drill.unit;
    const total = benchmark?.maxMakes ? `/${benchmark.maxMakes}` : '';
    return [`${section ? `${section} ` : ''}${count}${total} ${unit}`];
  });
  return parts.join(' · ') + (counts.some((count) => count === null) ? ' (partial)' : '');
}

export function sessionResults(session: TrainingSession) {
  const labels = session.type ? sessionMilestoneLabels : milestoneLabels;
  const counts = Object.entries(session.counts ?? {}).filter(([, values]) => values.some((count) => count !== null));
  const measured = new Set(counts.map(([id]) => id));
  return [
    ...counts.map(([id, values]) => ({ id, result: countResult(id, values) })),
    ...Object.entries(session.steps).filter(([id]) => !measured.has(id)).map(([id, step]) => ({ id, result: labels[step] })),
    ...(session.practiced ?? []).filter((id) => !measured.has(id)).map((id) => ({ id, result: 'Practiced' })),
  ];
}
