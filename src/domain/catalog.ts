import type { AgeBand, BadgeDefinition, Catalog, Category, Challenge, PassingBenchmark, Thresholds, Tier } from './types';

export const categories: readonly Category[] = Object.freeze(['ball-handling', 'shooting', 'finishing']);
export const tiers: readonly Tier[] = Object.freeze(['control', 'shift', 'elite']);
export const ageBands: readonly AgeBand[] = Object.freeze(['8-10', '11-13', '14+']);

export const categoryLabels: Readonly<Record<Category, string>> = Object.freeze({
  'ball-handling': 'Ball Handling', shooting: 'Shooting', finishing: 'Finishing',
});
export const tierLabels: Readonly<Record<Tier, string>> = Object.freeze({
  control: 'Control', shift: 'Shift', elite: 'Elite',
});

const countingRules: Record<Category, string> = {
  'ball-handling': 'Count clean reps in 30 seconds. A loose basketball or dropped tennis ball does not count; the clock keeps running. Count a combo only after the full sequence.',
  shooting: 'Count makes in 60 seconds with a rebounder. Use the stated setup and correct form; misses do not count.',
  finishing: 'Count makes in 60 seconds. A travel, wrong read, incorrect footwork, or missed finish does not count.',
};

function drill(
  id: string,
  title: string,
  category: Category,
  tier: Tier,
  instructions: string,
  scores?: readonly [number, number, number, number, number],
): Challenge {
  const thresholds: Thresholds | undefined = scores && Object.freeze({
    b1: scores[0], b2: scores[1], b3: scores[2], b4: scores[3], goal: scores[4],
  });
  const targets = thresholds
    ? { '8-10': thresholds, '11-13': thresholds, '14+': thresholds }
    : {};
  return Object.freeze({
    id, title, category, tier,
    durationSeconds: category === 'ball-handling' ? 30 : 60,
    unit: category === 'ball-handling' ? 'reps' : 'makes',
    instructions: `${instructions} ${countingRules[category]}`,
    targets: Object.freeze(targets),
  });
}

// Historical catalog for profiles and assessments already pinned to this version.
export const catalog: Catalog = Object.freeze({
  version: 'ttg-preview-2026-11-05-v1',
  ageBands,
  challenges: Object.freeze([
    drill('bh-control-between', 'Between the legs', 'ball-handling', 'control',
      'Stay stationary. One completed between-the-legs transfer counts as one rep.', [15, 25, 32, 38, 45]),
    drill('bh-control-behind', 'Behind the back', 'ball-handling', 'control',
      'Stay stationary. One completed behind-the-back transfer counts as one rep.', [22, 37, 48, 58, 68]),
    drill('bh-control-combo', 'Cross → between → behind', 'ball-handling', 'control',
      'Stay stationary. Complete the crossover, between-the-legs, and behind-the-back sequence for one rep.', [7, 12, 15, 18, 21]),
    drill('bh-shift-crossover-right', 'Over-cone crossover, right hand', 'ball-handling', 'shift',
      'Test the right hand separately. Complete a crossover over the cone for one rep.', [16, 26, 33, 40, 47]),
    drill('bh-shift-crossover-left', 'Over-cone crossover, left hand', 'ball-handling', 'shift',
      'Test the left hand separately. Complete a crossover over the cone for one rep.', [15, 25, 32, 38, 45]),
    drill('bh-shift-between', 'Over-cone crossover → between', 'ball-handling', 'shift',
      'Complete the over-cone crossover and between-the-legs sequence for one rep.', [5, 8, 11, 13, 15]),
    drill('bh-shift-behind', 'Over-cone crossover → behind', 'ball-handling', 'shift',
      'Complete the over-cone crossover and behind-the-back sequence for one rep.', [5, 8, 10, 12, 14]),
    drill('bh-shift-combo', 'Over-cone crossover → between → behind', 'ball-handling', 'shift',
      'Complete the full over-cone crossover, between-the-legs, and behind-the-back sequence for one rep.', [3, 6, 7, 9, 10]),
    drill('bh-elite-cross-catch', 'Tennis-ball toss → crossover → catch', 'ball-handling', 'elite',
      'Toss the tennis ball, complete a crossover before it comes down, and catch it for one rep.'),
    drill('bh-elite-between-catch', 'Tennis-ball toss → between → catch', 'ball-handling', 'elite',
      'Toss the tennis ball, complete a between-the-legs transfer, and catch it for one rep.'),
    drill('bh-elite-behind-catch', 'Tennis-ball toss → behind → catch', 'ball-handling', 'elite',
      'Toss the tennis ball, complete a behind-the-back transfer, and catch it for one rep.'),
    drill('bh-elite-combo-catch', 'Tennis-ball toss → cross → between → behind → catch', 'ball-handling', 'elite',
      'Toss the tennis ball, complete cross, between, and behind, then catch it for one rep.'),

    drill('sh-control-form', 'Form shooting', 'shooting', 'control',
      'Shoot one-handed at close range. Keep the elbow in and hold the follow-through.'),
    drill('sh-control-free-throw', 'Free throws', 'shooting', 'control',
      'Shoot from the free-throw line. One made free throw counts as one make.'),
    drill('sh-control-midrange', 'Spot-up mid-range', 'shooting', 'control',
      'Rotate through five mid-range spots. One made shot counts as one make.'),
    drill('sh-control-catch', 'Catch-and-shoot off a pass', 'shooting', 'control',
      'Set the feet before the catch. One made shot counts as one make.'),
    drill('sh-shift-cross-pullup', 'Over-cone crossover → pull-up', 'shooting', 'shift',
      'Complete the crossover over the cone and make the pull-up shot.'),
    drill('sh-shift-between-pullup', 'Over-cone crossover → between → pull-up', 'shooting', 'shift',
      'Complete both moves over the cone and make the pull-up shot.'),
    drill('sh-shift-behind-pullup', 'Over-cone crossover → behind → pull-up', 'shooting', 'shift',
      'Complete both moves over the cone and make the pull-up shot.'),
    drill('sh-shift-combo-stepback', 'Over-cone crossover → between → behind → step-back', 'shooting', 'shift',
      'Complete the three-move sequence over the cone and make the step-back shot.'),
    drill('sh-elite-called-spot', 'Called-spot shot', 'shooting', 'elite',
      'Sprint to the spot the trainer calls, catch, and make the shot from the correct spot.'),
    drill('sh-elite-closeout', 'Closeout pull-up', 'shooting', 'elite',
      'The trainer closes out with a pad. Take one dribble and make the pull-up over the contest.'),
    drill('sh-elite-sprint-three', 'Sprint-back three', 'shooting', 'elite',
      'Touch half court, sprint back, catch, and make a three-point shot.'),
    drill('sh-elite-read-react', 'Read-and-react', 'shooting', 'elite',
      'Read the trainer: hand up means shoot; hand down means attack and pull up. Count only a correct read followed by a make.'),

    drill('fi-control-mikan', 'Mikan drill', 'finishing', 'control',
      'Alternate sides of the rim. One made finish counts as one make.'),
    drill('fi-control-weak-hand', 'Weak-hand layup', 'finishing', 'control',
      'Finish with the weak hand off the correct foot.'),
    drill('fi-control-reverse', 'Reverse layup', 'finishing', 'control',
      'Finish on the far side of the rim.'),
    drill('fi-control-power', 'Power layup', 'finishing', 'control',
      'Use a two-foot jump stop and finish off two feet.'),
    drill('fi-shift-cross-layup', 'Over-cone crossover → layup', 'finishing', 'shift',
      'Complete the crossover over the cone and make the layup.'),
    drill('fi-shift-euro', 'Over-cone crossover → euro step', 'finishing', 'shift',
      'Complete the crossover over the cone and finish off the euro step.'),
    drill('fi-shift-floater', 'Over-cone crossover → floater', 'finishing', 'shift',
      'Complete the crossover over the cone and make the floater.'),
    drill('fi-shift-between-euro', 'Over-cone crossover → between → euro step', 'finishing', 'shift',
      'Complete the crossover, between-the-legs, and euro-step sequence before finishing.'),
    drill('fi-elite-contact-layup', 'Contact layup', 'finishing', 'elite',
      'The trainer bumps with a pad on the gather. Make the layup through contact.'),
    drill('fi-elite-contact-euro', 'Contact euro step', 'finishing', 'elite',
      'The trainer applies a pad bump on the first step. Make the finish through contact.'),
    drill('fi-elite-called-finish', 'Called finish', 'finishing', 'elite',
      'The trainer calls layup, reverse, euro, or floater mid-drive. Count only the correct finish followed by a make.'),
    drill('fi-elite-up-under', 'Pad-contested jump stop → up-and-under', 'finishing', 'elite',
      'Use a jump stop, then make the up-and-under against a pad contest without traveling.'),
  ]),
});

const sides = ['Left side', 'Right side'];
const fiveSpots = ['Spot 1', 'Spot 2', 'Spot 3', 'Spot 4', 'Spot 5'];

function developmentDrill(
  id: string,
  title: string,
  category: Category,
  tier: Tier,
  instructions: string,
  benchmark: PassingBenchmark,
): Challenge {
  const isBallHandling = category === 'ball-handling';
  const rules = isBallHandling
    ? 'Count only properly completed repetitions in 30 seconds.'
    : 'Players receive two attempts. Reach the benchmark in every required section within one attempt.';
  const gameSpeed = (category === 'finishing' && tier === 'elite') || (category === 'shooting' && tier !== 'control')
    ? ' Perform the drill at game speed.' : '';
  const standardNote = isBallHandling && tier !== 'shift' ? ' This drill name is provisional.'
    : category === 'shooting' ? ' This drill uses the current working shooting standard.' : '';
  return Object.freeze({
    id, title, category, tier,
    durationSeconds: isBallHandling ? 30 : null,
    unit: isBallHandling ? 'reps' : 'makes',
    instructions: `${instructions} ${rules}${gameSpeed}${standardNote}`,
    targets: Object.freeze({}),
    benchmark: Object.freeze({ ...benchmark, sections: Object.freeze([...benchmark.sections]) }),
  });
}

const benchmarkCatalog: Catalog = Object.freeze({
  version: 'ttg-development-2026-11-10-v2',
  ageBands,
  challenges: Object.freeze([
    developmentDrill('bh-control-between', 'Between-the-Legs', 'ball-handling', 'control',
      'Count one repetition for each clean between-the-legs transfer.', { minimum: 50, sections: ['Reps'] }),
    developmentDrill('bh-control-behind', 'Behind-the-Back', 'ball-handling', 'control',
      'Count one repetition for each clean behind-the-back transfer.', { minimum: 70, sections: ['Reps'] }),
    developmentDrill('bh-control-combo', 'Combination Drill', 'ball-handling', 'control',
      'Count one repetition after the full crossover, between-the-legs, and behind-the-back sequence.', { minimum: 15, sections: ['Reps'] }),
    developmentDrill('bh-shift-crossover-right', 'Right-Hand Over Cone', 'ball-handling', 'shift',
      'Count one repetition for each clean right-hand crossover over the cone.', { minimum: 65, sections: ['Reps'] }),
    developmentDrill('bh-shift-crossover-left', 'Left-Hand Over Cone', 'ball-handling', 'shift',
      'Count one repetition for each clean left-hand crossover over the cone.', { minimum: 65, sections: ['Reps'] }),
    developmentDrill('bh-shift-between', 'Over-Cone Between-the-Legs', 'ball-handling', 'shift',
      'Complete the over-cone crossover and between-the-legs sequence for one repetition.', { minimum: 20, sections: ['Reps'] }),
    developmentDrill('bh-shift-behind', 'Over-Cone Behind-the-Back', 'ball-handling', 'shift',
      'Complete the over-cone crossover and behind-the-back sequence for one repetition.', { minimum: 20, sections: ['Reps'] }),
    developmentDrill('bh-shift-combo', 'Over-Cone Combo', 'ball-handling', 'shift',
      'Complete the over-cone crossover, between-the-legs, and behind-the-back sequence for one repetition.', { minimum: 15, sections: ['Reps'] }),
    developmentDrill('bh-elite-between-catch', 'Tennis-Ball Toss → Between-the-Legs → Catch', 'ball-handling', 'elite',
      'Toss the tennis ball, complete the between-the-legs transfer, then catch the tennis ball.', { minimum: 25, sections: ['Reps'] }),
    developmentDrill('bh-elite-behind-catch', 'Tennis-Ball Toss → Behind-the-Back → Catch', 'ball-handling', 'elite',
      'Toss the tennis ball, complete the behind-the-back transfer, then catch the tennis ball.', { minimum: 25, sections: ['Reps'] }),
    developmentDrill('bh-elite-combo-catch', 'Tennis-Ball Toss → Combination → Catch', 'ball-handling', 'elite',
      'Toss the tennis ball, complete the crossover, between-the-legs, and behind-the-back sequence, then catch the tennis ball.', { minimum: 6, sections: ['Reps'] }),

    developmentDrill('fi-control-mikan', 'Mikan Drill', 'finishing', 'control',
      'Alternate sides of the rim. Record consecutive makes until the first miss or 20 makes.', { minimum: 20, maxMakes: 20, consecutive: true, sections: ['Consecutive makes'] }),
    developmentDrill('fi-control-elbow-reverse', 'Elbow Rip → Reverse Layup', 'finishing', 'control',
      'Rip from each elbow and finish with a reverse layup. Take 12 shots from each elbow per attempt.', { minimum: 10, maxMakes: 12, sections: ['Left elbow', 'Right elbow'] }),
    developmentDrill('fi-control-jump-stop', 'Jump-Stop Two-Foot Layups', 'finishing', 'control',
      'Jump stop and finish off two feet. Take 12 shots with each hand per attempt.', { minimum: 9, maxMakes: 12, sections: ['Left hand', 'Right hand'] }),
    developmentDrill('fi-shift-euro-inside', 'Euro-Step → Opposite-Side Inside-Hand Finish', 'finishing', 'shift',
      'Euro-step to the opposite side and finish with the inside hand. Take five shots per side in each attempt.', { minimum: 4, maxMakes: 5, sections: sides }),
    developmentDrill('fi-shift-middle-floater', 'Middle Floaters', 'finishing', 'shift',
      'Take 10 floaters from the middle per attempt.', { minimum: 8, maxMakes: 10, sections: ['Middle'] }),
    developmentDrill('fi-shift-spin-floater', 'Spin Move → Jump-Stop → Floater', 'finishing', 'shift',
      'Spin, jump stop, then finish with a floater. Take five shots per side in each attempt.', { minimum: 4, maxMakes: 5, sections: sides }),
    developmentDrill('fi-elite-double-clutch', 'In-and-Out Crossover → Double-Clutch Layup', 'finishing', 'elite',
      'Complete an in-and-out crossover and finish with a double-clutch layup. Take five shots per side in each attempt.', { minimum: 4, maxMakes: 5, sections: sides }),
    developmentDrill('fi-elite-backboard-hook', 'Hesitation Crossover → Driving Hook Shot off Backboard', 'finishing', 'elite',
      'Hesitate, cross over, and drive into a hook shot. Count only hooks that use the backboard. Take five shots per spot in each attempt.', { minimum: 4, maxMakes: 5, sections: ['Left spot', 'Right spot'] }),
    developmentDrill('fi-elite-off-leg-scoop', 'Off-Leg Scoop Layup Above the Box', 'finishing', 'elite',
      'Finish with the same-side hand and foot. Count only makes that hit the backboard above the square. Take five shots per side in each attempt.', { minimum: 4, maxMakes: 5, sections: sides }),

    developmentDrill('sh-control-form', 'Short-Range Form Shooting', 'shooting', 'control',
      'Shoot from three spots about 5 feet from the basket. Take five shots per spot in each attempt.', { minimum: 4, maxMakes: 5, sections: fiveSpots.slice(0, 3) }),
    developmentDrill('sh-control-midrange', 'Midrange Catch-and-Shoot', 'shooting', 'control',
      'Catch and shoot from five midrange spots. Take five shots per spot in each attempt.', { minimum: 3, maxMakes: 5, sections: fiveSpots }),
    developmentDrill('sh-control-one-dribble', 'One-Dribble Pull-Ups', 'shooting', 'control',
      'Take one dribble into a pull-up. Take five shots in each direction per attempt.', { minimum: 3, maxMakes: 5, sections: ['Left direction', 'Right direction'] }),
    developmentDrill('sh-shift-crossover-pullup', 'Crossover → Pull-Up Jumper', 'shooting', 'shift',
      'Cross over into a pull-up jumper. Take five shots per side in each attempt.', { minimum: 4, maxMakes: 5, sections: sides }),
    developmentDrill('sh-shift-catch-three', 'Catch-and-Shoot Three-Pointers', 'shooting', 'shift',
      'Catch and shoot from five spots beyond the three-point line. Take five shots per spot in each attempt.', { minimum: 3, maxMakes: 5, sections: fiveSpots }),
    developmentDrill('sh-shift-hesitation-pullup', 'Hesitation → Pull-Up Jumper', 'shooting', 'shift',
      'Hesitate into a pull-up jumper. Take five shots per side in each attempt.', { minimum: 4, maxMakes: 5, sections: sides }),
    developmentDrill('sh-elite-stepback-three', 'Between-the-Legs → Step-Back Three', 'shooting', 'elite',
      'Go between the legs and step back beyond the three-point line. Take five shots per side in each attempt.', { minimum: 3, maxMakes: 5, sections: sides }),
    developmentDrill('sh-elite-crossover-three', 'In-and-Out Crossover → Pull-Up Three', 'shooting', 'elite',
      'Complete an in-and-out crossover into a pull-up three. Take five shots per side in each attempt.', { minimum: 3, maxMakes: 5, sections: sides }),
    developmentDrill('sh-elite-sprint-three', 'Sprint → Catch-and-Shoot Three', 'shooting', 'elite',
      'Sprint to the spot, then catch and shoot a three. Take five shots per side in each attempt.', { minimum: 4, maxMakes: 5, sections: sides }),
  ]),
});

const previousDevelopmentCatalog: Catalog = Object.freeze({
  ...benchmarkCatalog,
  version: 'ttg-development-2026-11-10-v3',
  challenges: Object.freeze(benchmarkCatalog.challenges.map((challenge) => {
    const goal = challenge.benchmark!.minimum;
    if (challenge.category === 'shooting') {
      const targets = Object.freeze({ b1: 1, b2: 2, ...(goal === 4 ? { b3: 3 } : {}), goal });
      return Object.freeze({ ...challenge, targets: Object.freeze({ '8-10': targets, '11-13': targets, '14+': targets }) });
    }
    const approved = catalog.challenges.find(({ id }) => id === challenge.id)?.targets['8-10'];
    const percentages = [33, 55, 70, 85];
    let previous = 1;
    const [b1, b2, b3, b4] = (['b1', 'b2', 'b3', 'b4'] as const).map((step, index) => {
      const original = approved?.[step];
      const target = original !== undefined && original < goal ? original : Math.round(goal * percentages[index] / 100);
      // Small Goals can share milestone scores. Goal must still require a higher score.
      previous = Math.max(previous, Math.min(goal - 1, target));
      return previous;
    });
    const targets = Object.freeze({ b1, b2, b3, b4, goal });
    return Object.freeze({ ...challenge, targets: Object.freeze({ '8-10': targets, '11-13': targets, '14+': targets }) });
  })),
});

function shootingSeriesDrill(
  id: string,
  title: string,
  tier: 'shift' | 'elite',
  instructions: string,
  benchmark: PassingBenchmark,
  durationSeconds: Challenge['durationSeconds'],
  unit: Challenge['unit'] = 'makes',
): Challenge {
  const goal = benchmark.minimum;
  const targets = Object.freeze({
    b1: 1, ...(goal > 2 ? { b2: 2 } : {}), ...(goal > 3 ? { b3: 3 } : {}), ...(goal > 4 ? { b4: 4 } : {}), goal,
  });
  return Object.freeze({
    id, title, category: 'shooting', tier, instructions, durationSeconds, unit,
    benchmark: Object.freeze({ ...benchmark, sections: Object.freeze([...benchmark.sections]) }),
    targets: Object.freeze({ '8-10': targets, '11-13': targets, '14+': targets }),
  });
}

export const retiredShootingDrills = previousDevelopmentCatalog.challenges.filter(({ category, tier }) =>
  category === 'shooting' && tier !== 'control',
);

const shootingSeriesCatalog: Catalog = Object.freeze({
  ...previousDevelopmentCatalog,
  version: 'ttg-development-2026-11-15-v4',
  challenges: Object.freeze([
    ...previousDevelopmentCatalog.challenges.filter((drill) => !retiredShootingDrills.includes(drill)),
    shootingSeriesDrill('sh-shift-star-shooting', 'Star Shooting', 'shift',
      'Make 8 shots in 1 minute.', { minimum: 8, sections: ['Total'] }, 60),
    shootingSeriesDrill('sh-shift-half-court-corner', 'Half-Court to Corner', 'shift',
      'Move from half court to the corner and make 5 shots.', { minimum: 5, sections: ['Total'] }, null),
    shootingSeriesDrill('sh-shift-midrange-pullups', 'Mid-Range Pull-Ups', 'shift',
      'Move elbow to elbow and make 10 pull-up shots in 1 minute.', { minimum: 10, sections: ['Elbow to elbow'] }, 60),
    shootingSeriesDrill('sh-elite-two-in-a-row', 'Two in a Row Without Missing', 'elite',
      'At each of the five spots, make two shots in a row, then complete a second pair. Count only completed pairs of consecutive makes.',
      { minimum: 2, sections: fiveSpots }, null, 'pairs of consecutive makes'),
    shootingSeriesDrill('sh-elite-three-in-a-row', 'Three in a Row – Shooting Challenge', 'elite',
      'Make three consecutive shots at each listed location within 1 minute, 45 seconds total.',
      { minimum: 3, consecutive: true, sections: ['Baseline to baseline', 'Wing to wing', 'Slot to slot', 'Top of the key'] }, 105),
  ]),
});

export const developmentCatalog: Catalog = Object.freeze({
  ...shootingSeriesCatalog,
  version: 'ttg-development-2026-11-16-v5',
  challenges: Object.freeze(shootingSeriesCatalog.challenges.map((challenge) => {
    const thresholds = challenge.targets['8-10'];
    if (!thresholds || thresholds.b3 === undefined || thresholds.b4 === undefined) return challenge;
    const { b1, b2, b3, b4, goal } = thresholds;
    if (b1 !== b2 && b2 !== b3 && b3 !== b4) return challenge;
    // Drills with repeated checkpoints use two distinct targets before Goal.
    const targets = Object.freeze({ b1, b2: [b2, b3, b4].find((target) => target !== b1), goal });
    return Object.freeze({ ...challenge, targets: Object.freeze({ '8-10': targets, '11-13': targets, '14+': targets }) });
  })),
});

const catalogVersions: Readonly<Record<string, Catalog>> = Object.freeze({
  [catalog.version]: catalog,
  [benchmarkCatalog.version]: benchmarkCatalog,
  [previousDevelopmentCatalog.version]: previousDevelopmentCatalog,
  [shootingSeriesCatalog.version]: shootingSeriesCatalog,
  [developmentCatalog.version]: developmentCatalog,
});

export function getCatalog(version: string): Catalog {
  if (!Object.hasOwn(catalogVersions, version)) throw new Error(`Unknown catalog version: ${version}`);
  return catalogVersions[version];
}

export const badgeDefinitions: readonly BadgeDefinition[] = Object.freeze([
  { id: 'close-control', name: 'Close Control', category: 'ball-handling', tier: 'control', finish: 'bronze' },
  { id: 'pure-release', name: 'Pure Release', category: 'shooting', tier: 'control', finish: 'bronze' },
  { id: 'soft-touch', name: 'Soft Touch', category: 'finishing', tier: 'control', finish: 'bronze' },
  { id: 'change-maker', name: 'Change Maker', category: 'ball-handling', tier: 'shift', finish: 'silver' },
  { id: 'rise-and-fire', name: 'Rise & Fire', category: 'shooting', tier: 'shift', finish: 'silver' },
  { id: 'lane-weaver', name: 'Lane Weaver', category: 'finishing', tier: 'shift', finish: 'silver' },
  { id: 'handle-architect', name: 'Handle Architect', category: 'ball-handling', tier: 'elite', finish: 'gold' },
  { id: 'pressure-proof', name: 'Pressure Proof', category: 'shooting', tier: 'elite', finish: 'gold' },
  { id: 'rim-authority', name: 'Rim Authority', category: 'finishing', tier: 'elite', finish: 'gold' },
].map((badge) => Object.freeze(badge as BadgeDefinition)));
