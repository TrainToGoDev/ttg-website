import { developmentCatalog } from './catalog.ts';
import type { DemoProfile } from './types';

// Fictional fixtures for the public, read-only preview. These are not client records.
// No official acceptance is implied.
export const demoProfiles: readonly DemoProfile[] = [
  {
    id: 'demo-jordan',
    displayName: 'Jordan Reed',
    age: 12,
    ageBand: '11-13',
    catalogVersion: developmentCatalog.version,
    highestSteps: {
      'bh-control-between': 5, 'bh-control-behind': 5, 'bh-control-combo': 5,
      'bh-shift-crossover-right': 5, 'bh-shift-crossover-left': 1,
      'fi-control-mikan': 4, 'sh-control-form': 2,
    },
    history: [
      { date: '2026-10-08', challengeId: 'bh-control-between', score: 15 },
      { date: '2026-10-22', challengeId: 'bh-control-between', score: 32 },
      { date: '2026-10-22', challengeId: 'fi-control-mikan', score: 14 },
      { date: '2026-11-05', challengeId: 'bh-control-between', score: 50 },
      { date: '2026-11-05', challengeId: 'bh-control-behind', score: 70 },
      { date: '2026-11-05', challengeId: 'bh-control-combo', score: 21 },
      { date: '2026-11-05', challengeId: 'bh-shift-crossover-right', score: 65 },
      { date: '2026-11-05', challengeId: 'bh-shift-crossover-left', score: 15 },
      { date: '2026-11-05', challengeId: 'fi-control-mikan', score: 18 },
      { date: '2026-11-05', challengeId: 'sh-control-form', score: 2 },
    ],
    focus: 'Build a steady over-cone crossover with each hand.',
    note: 'Fictional trainer note: keep your shoulders low and complete each transfer cleanly.',
  },
  {
    id: 'demo-riley',
    displayName: 'Riley Brooks',
    age: 9,
    ageBand: '8-10',
    catalogVersion: developmentCatalog.version,
    highestSteps: { 'bh-control-between': 3, 'bh-control-behind': 1 },
    history: [
      { date: '2026-10-08', challengeId: 'bh-control-between', score: 15 },
      { date: '2026-10-22', challengeId: 'bh-control-between', score: 25 },
      { date: '2026-11-05', challengeId: 'bh-control-between', score: 32 },
      { date: '2026-11-05', challengeId: 'bh-control-behind', score: 22 },
    ],
    focus: 'Keep the ball close during stationary between-the-legs transfers.',
    note: 'Fictional trainer note: start slowly, then build speed without losing control.',
  },
  {
    id: 'demo-alex',
    displayName: 'Alex Carter',
    age: 14,
    ageBand: '14+',
    catalogVersion: developmentCatalog.version,
    highestSteps: {},
    history: [],
    focus: 'Build a baseline with the approved Ball Handling Control drills.',
    note: 'Fictional trainer note: start with the Control drills in each skill.',
  },
  {
    id: 'demo-maya',
    displayName: 'Maya Torres',
    age: 13,
    ageBand: '11-13',
    catalogVersion: developmentCatalog.version,
    highestSteps: { 'bh-control-between': 2, 'fi-control-mikan': 3 },
    history: [
      { date: '2026-11-05', challengeId: 'bh-control-between', score: 15 },
      { date: '2026-11-10', challengeId: 'bh-control-between', score: 25 },
      { date: '2026-11-10', challengeId: 'fi-control-mikan', score: 14 },
    ],
    focus: 'Build consistency when finishing on either side of the rim.',
    note: 'Fictional trainer note: alternate hands and keep each Mikan finish soft off the glass.',
  },
];
