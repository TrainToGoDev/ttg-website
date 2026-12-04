import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ageBands, developmentCatalog } from '../src/domain/catalog.ts';
import { calculateProgress, formatBenchmark, scoreStep } from '../src/domain/progression.ts';

test('each Shooting count reaches a distinct milestone without moving the passing goal', () => {
  const shooting = developmentCatalog.challenges.filter(({ category }) => category === 'shooting');
  assert.equal(shooting.length, 8);
  for (const drill of shooting) {
    const goal = drill.benchmark.minimum;
    for (const band of ageBands) {
      const targets = drill.targets[band];
      assert.deepEqual(Object.values(targets), [...Array.from({ length: Math.min(goal - 1, 4) }, (_, index) => index + 1), goal], drill.id);
      for (let makes = 0; makes <= (drill.benchmark.maxMakes ?? goal + 1); makes += 1) {
        assert.equal(scoreStep(drill, band, makes), makes >= goal ? 5 : Math.min(makes, 4), `${drill.id} at ${makes} makes`);
      }
    }
  }
});

test('keeps all nine Skill Badges and level rewards', () => {
  const steps = Object.fromEntries(developmentCatalog.challenges.map(({ id }) => [id, 5]));
  const rewards = calculateProgress(developmentCatalog, steps);
  assert.equal(Object.hasOwn(rewards, 'levelBadges'), false);
  assert.equal(rewards.badges.filter(({ earned }) => earned).length, 9);
  assert.equal(rewards.wristbands.filter(({ earned }) => earned).length, 9);
  assert.equal(rewards.shirts.filter(({ earned }) => earned).length, 3);
  assert.equal(rewards.tradingCard.earned, true);
});

test('shooting series exposes the required time limits, locations, and scoring units', () => {
  const shooting = developmentCatalog.challenges.filter(({ category, tier }) => category === 'shooting' && tier !== 'control');
  assert.deepEqual(shooting.map(formatBenchmark), [
    '8 makes in 60 seconds',
    '5 makes',
    '10 makes in 60 seconds',
    '2 pairs of consecutive makes at each listed section',
    '3 consecutive makes at each listed section in 1 minute, 45 seconds',
  ]);
  assert.deepEqual(shooting[2].benchmark.sections, ['Elbow to elbow']);
  assert.equal(shooting[3].benchmark.sections.length, 5);
  assert.deepEqual(shooting[4].benchmark.sections, ['Baseline to baseline', 'Wing to wing', 'Slot to slot', 'Top of the key']);
});
