import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoDrillProgress, savedDrillProgress } from '../src/components/drill-progress-data.ts';
import { demoProfiles } from '../src/domain/demo.ts';

test('charts recorded counts and milestones in date order, including same-day and older results', () => {
  const id = 'bh-control-between';
  const [series] = savedDrillProgress([
    { revision: 6, date: '2026-11-09', steps: { [id]: 4 }, counts: { [id]: [48] } },
    { revision: 5, date: '2026-11-08', steps: { [id]: 0 }, counts: { [id]: [0] } },
    { revision: 4, date: '2026-11-09', steps: { [id]: 5 }, counts: { [id]: [50] } },
    { revision: 3, date: '2026-11-05', steps: {}, practiced: [id] },
    { revision: 2, date: '2026-11-05', steps: { [id]: 1 } },
  ]);
  assert.equal(series.countLabel, 'Reps in 30 seconds');
  assert.deepEqual(series.points.map(({ key, count, milestone }) => [key, count, milestone]), [
    ['2', null, 1], ['5', 0, 0], ['4', 50, 5], ['6', 48, 4],
  ]);
});

test('shows exact shooting sections and plots the lowest complete section used for scoring', () => {
  const id = 'sh-control-form';
  const [series] = savedDrillProgress([
    { revision: 1, date: '2026-11-08', steps: {}, counts: { [id]: [4, null, 4] } },
    { revision: 2, date: '2026-11-09', steps: { [id]: 2 }, counts: { [id]: [4, 2, 4] } },
  ]);
  assert.deepEqual(series.points.map(({ count, milestone, details }) => [count, milestone, details]), [
    [null, null, 'Spot 1 4/5 makes · Spot 3 4/5 makes (partial)'],
    [2, 2, 'Spot 1 4/5 makes · Spot 2 2/5 makes · Spot 3 4/5 makes'],
  ]);
});

test('plots fictional assessment counts using the demo catalog and separates empty histories', () => {
  const [jordan, , alex] = demoProfiles;
  const [series] = demoDrillProgress(jordan);
  assert.equal(series.id, 'bh-control-between');
  assert.deepEqual(series.points.map(({ count, milestone }) => [count, milestone]), [[15, 1], [32, 3], [50, 5]]);
  assert.deepEqual(demoDrillProgress(alex), []);
  assert.deepEqual(savedDrillProgress([]), []);
});
