import { createD1Database } from '../src/server/cloudflare-storage.ts';

const required = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_D1_DATABASE_ID', 'CLOUDFLARE_D1_API_TOKEN'] as const;
const missing = required.filter((key) => !process.env[key]);
if (missing.length) {
  console.error(JSON.stringify({ database: 'not-configured', missing }));
  process.exit(1);
}

try {
  const db = createD1Database({
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID!,
    databaseId: process.env.CLOUDFLARE_D1_DATABASE_ID!,
    apiToken: process.env.CLOUDFLARE_D1_API_TOKEN!,
  });
  const tables: Record<string, string[]> = {
    trainer_players: ['id', 'trainer_id', 'request_key', 'request_hash', 'display_name', 'age', 'age_band', 'media_consent', 'consent_revision', 'photo_key', 'parent_email'],
    trainer_training: ['player_id', 'revision', 'request_key', 'request_hash', 'state_json', 'session_date', 'session_note', 'session_steps_json'],
  };
  const [players, training, indexes] = await db.batch([
    db.prepare('PRAGMA table_info(trainer_players)'),
    db.prepare('PRAGMA table_info(trainer_training)'),
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name IN ('trainer_training_sessions', 'trainer_players_parent')"),
  ]);
  const missingColumns = Object.entries(tables).flatMap(([table, columns], index) => {
    const names = new Set([players, training][index].results.map((row) => row.name));
    return columns.filter((column) => !names.has(column)).map((column) => `${table}.${column}`);
  });
  if (missingColumns.length || indexes.results.length !== 2) {
    console.error(JSON.stringify({ database: 'schema-mismatch', missingColumns, requiredIndexesPresent: indexes.results.length }));
    process.exitCode = 1;
  } else {
    const counts = await db.prepare('SELECT (SELECT COUNT(*) FROM trainer_players) AS players, (SELECT COUNT(*) FROM trainer_training) AS training_records').first();
    console.log(JSON.stringify({ database: 'verified', counts, photoStorage: process.env.R2_BUCKET ? 'configured-but-not-tested' : 'not-configured' }));
  }
} catch {
  console.error(JSON.stringify({ database: 'not-verified', reason: 'Could not verify the database connection. Check network access and server credentials. No records were changed.' }));
  process.exitCode = 1;
}
