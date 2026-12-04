export type Category = 'ball-handling' | 'shooting' | 'finishing';
export type Tier = 'control' | 'shift' | 'elite';
export type AgeBand = '8-10' | '11-13' | '14+';
export type HighestStep = 0 | 1 | 2 | 3 | 4 | 5;
export type HighestSteps = Readonly<Record<string, HighestStep>>;

export interface Thresholds {
  readonly b1: number;
  readonly b2?: number;
  readonly b3?: number;
  readonly b4?: number;
  readonly goal: number;
}

export interface PassingBenchmark {
  readonly minimum: number;
  readonly maxMakes?: number;
  readonly consecutive?: true;
  readonly sections: readonly string[];
}

export interface Challenge {
  readonly id: string;
  readonly title: string;
  readonly category: Category;
  readonly tier: Tier;
  readonly durationSeconds: 30 | 60 | 105 | null;
  readonly unit: 'reps' | 'makes' | 'pairs of consecutive makes';
  readonly instructions: string;
  readonly targets: Readonly<Partial<Record<AgeBand, Thresholds>>>;
  readonly benchmark?: PassingBenchmark;
}

export interface Catalog {
  readonly version: string;
  readonly ageBands: readonly AgeBand[];
  readonly challenges: readonly Challenge[];
}

export interface CategoryProgress {
  unlockedTier: Tier | 'complete';
  completed: Record<Tier, number>;
  required: Record<Tier, number>;
  stageComplete: Record<Tier, boolean>;
}

export interface BadgeDefinition {
  readonly id: string;
  readonly name: string;
  readonly category: Category;
  readonly tier: Tier;
  readonly finish: 'bronze' | 'silver' | 'gold';
}

export interface PlayerProgress {
  categories: Record<Category, CategoryProgress>;
  allEliteComplete: boolean;
  badges: (BadgeDefinition & { earned: boolean })[];
  wristbands: { id: string; category: Category; tier: Tier; color: string; earned: boolean }[];
  shirts: { id: string; tier: Tier; color: string; earned: boolean }[];
  tradingCard: { id: 'trading-card-full-program'; earned: boolean };
}

export interface DemoProfile {
  readonly id: string;
  readonly displayName: string;
  readonly age: number;
  readonly ageBand: AgeBand;
  readonly catalogVersion: string;
  readonly highestSteps: HighestSteps;
  readonly history: readonly { date: string; challengeId: string; score: number }[];
  readonly focus: string;
  readonly note: string;
}
