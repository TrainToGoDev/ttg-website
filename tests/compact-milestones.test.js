import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ageBands, developmentCatalog, getCatalog } from '../src/domain/catalog.ts';
import { highestLeadUpStep, normalizeMilestoneSteps, reachedMilestone } from '../worker/milestones.js';

test('drills with repeated checkpoints use two lead-up steps and the original Goal', () => {
  const previous = getCatalog('ttg-development-2026-11-15-v4');
  const changed = new Map([
    ['bh-control-combo', [7, 12, 15]],
    ['fi-shift-euro-inside', [1, 2, 4]],
    ['fi-shift-spin-floater', [1, 2, 4]],
    ['fi-elite-double-clutch', [1, 2, 4]],
    ['fi-elite-backboard-hook', [1, 2, 4]],
    ['fi-elite-off-leg-scoop', [1, 2, 4]],
  ]);
  for (const [index, drill] of developmentCatalog.challenges.entries()) {
    if (!changed.has(drill.id)) {
      assert.equal(drill, previous.challenges[index]);
      continue;
    }

    const [b1, b2, goal] = changed.get(drill.id);
    assert.equal(drill.benchmark, previous.challenges[index].benchmark);
    assert.equal(highestLeadUpStep(drill), 2);
    for (const band of ageBands) {
      assert.deepEqual(drill.targets[band], { b1, b2, goal });
      assert.equal(reachedMilestone(drill, band, b1 - 1), 0);
      assert.equal(reachedMilestone(drill, band, b1), 1);
      assert.equal(reachedMilestone(drill, band, goal - 1), 2);
      assert.equal(reachedMilestone(drill, band, goal), 5);
    }
  }
  assert.deepEqual(normalizeMilestoneSteps({
    'fi-shift-euro-inside': 4, 'fi-shift-spin-floater': 3, 'fi-elite-double-clutch': 5,
    'fi-control-mikan': 4, 'sh-control-midrange': 4,
  }, developmentCatalog.challenges), {
    'fi-shift-euro-inside': 2, 'fi-shift-spin-floater': 2, 'fi-elite-double-clutch': 5,
    'fi-control-mikan': 4, 'sh-control-midrange': 2,
  });
});
