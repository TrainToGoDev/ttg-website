// Goal keeps step 5 even when a drill has fewer than four lead-up milestones.
/** @param {Pick<import('../src/domain/types').Challenge, 'targets' | 'benchmark'>} drill
 * @param {import('../src/domain/types').AgeBand} ageBand
 * @param {number} score */
export function reachedMilestone(drill, ageBand, score) {
  const targets = drill.targets?.[ageBand];
  const goal = targets?.goal ?? drill.benchmark?.minimum;
  if (goal !== undefined && score >= goal) return 5;
  if (!targets) return 0;
  return leadUpTargets(targets).filter((target) => score >= target).length;
}

/** @param {import('../src/domain/types').Thresholds} targets */
function leadUpTargets(targets) {
  return [targets.b1, targets.b2, targets.b3, targets.b4].filter((target) => target !== undefined);
}

/** Hosted milestone targets are shared across age bands.
 * @param {Pick<import('../src/domain/types').Challenge, 'targets'> | undefined} drill */
export function highestLeadUpStep(drill) {
  const targets = drill?.targets?.['8-10'];
  return targets ? leadUpTargets(targets).length : 4;
}

// Earlier records may contain intermediate slots that have since been removed.
export function normalizeMilestoneSteps(steps, drills) {
  const normalized = { ...steps };
  for (const drill of drills) {
    const step = normalized[drill.id];
    if (step < 5) normalized[drill.id] = Math.min(step, highestLeadUpStep(drill));
  }
  return normalized;
}
