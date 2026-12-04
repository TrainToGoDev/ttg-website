import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export const ownerEmail = 'owner@ttg.test';
export const trainerEmail = 'trainer@ttg.test';

export function makeEnv(overrides = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../drizzle/0000_trainer_players.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('../drizzle/0001_trainer_training.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('../drizzle/0002_trainer_parent_access.sql', import.meta.url), 'utf8'));
  const objects = new Map();
  return {
    TTG_OWNER_EMAIL: ownerEmail,
    TTG_TRAINER_EMAILS: trainerEmail,
    DB: {
      prepare(sql) {
        const statement = db.prepare(sql);
        const bound = (values) => {
          const all = () => ({ results: statement.all(...values) });
          return {
            async first() { return statement.get(...values) ?? null; },
            async all() { return all(); },
            async run() { return { success: true, meta: { changes: statement.run(...values).changes } }; },
            allInBatch: all,
          };
        };
        return { ...bound([]), bind(...values) { return bound(values); } };
      },
      async batch(statements) {
        db.exec('BEGIN');
        try {
          const results = statements.map((statement) => statement.allInBatch());
          db.exec('COMMIT');
          return results;
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      },
    },
    BUCKET: {
      objects,
      async put(key, bytes) {
        objects.set(key, new Uint8Array(bytes));
        await this.afterPut?.();
      },
      async get(key) { return objects.has(key) ? { body: objects.get(key) } : null; },
      async delete(key) { objects.delete(key); },
    },
    ...overrides,
  };
}
