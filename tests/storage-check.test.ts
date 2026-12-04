import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

function check(mode: 'ready' | 'missing' | 'schema' | 'network') {
  const program = `
    process.env.CLOUDFLARE_ACCOUNT_ID = '0123456789abcdef0123456789abcdef';
    process.env.CLOUDFLARE_D1_DATABASE_ID = '11111111-2222-4333-8444-555555555555';
    process.env.CLOUDFLARE_D1_API_TOKEN = 'private-test-credential';
    delete process.env.R2_BUCKET;
    if (${JSON.stringify(mode)} === 'missing') delete process.env.CLOUDFLARE_D1_API_TOKEN;
    globalThis.fetch = async (_url, options) => {
      if (${JSON.stringify(mode)} === 'network') throw new Error(process.env.CLOUDFLARE_D1_API_TOKEN);
      const result = results => ({success:true, results, meta:{changes:0}});
      const names = values => values.map(name => ({name}));
      const body = JSON.parse(options.body);
      const results = body.batch ? [
        result(names(${JSON.stringify(mode)} === 'schema' ? [] : ['id','trainer_id','request_key','request_hash','display_name','age','age_band','media_consent','consent_revision','photo_key','parent_email'])),
        result(names(['player_id','revision','request_key','request_hash','state_json','session_date','session_note','session_steps_json'])),
        result(names(['trainer_training_sessions','trainer_players_parent'])),
      ] : [result([{players:0,training_records:0}])];
      return Response.json({success:true,result:results});
    };
    await import(${JSON.stringify(new URL('../scripts/check-storage.ts', import.meta.url).href)});
  `;
  return spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', program], { encoding: 'utf8' });
}

test('storage checker verifies schema and reports counts without printing credentials', () => {
  const result = check('ready');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { database: 'verified', counts: { players: 0, training_records: 0 }, photoStorage: 'not-configured' });
  assert.doesNotMatch(result.stdout + result.stderr, /private-test-credential/);
});

test('storage checker rejects missing configuration and incompatible tables', () => {
  for (const mode of ['missing', 'schema'] as const) {
    const result = check(mode);
    assert.equal(result.status, 1);
    assert.equal(JSON.parse(result.stderr).database, mode === 'missing' ? 'not-configured' : 'schema-mismatch');
  }
});

test('storage checker reports connection failure without exposing the provider error', () => {
  const result = check('network');
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stderr).database, 'not-verified');
  assert.doesNotMatch(result.stdout + result.stderr, /private-test-credential/);
});
