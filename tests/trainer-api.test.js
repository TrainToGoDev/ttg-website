import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleTrainerApi } from '../worker/trainer-api.js';
import { handleFamilyApi } from '../worker/family-api.js';
import { developmentCatalog, getCatalog, retiredShootingDrills, tiers } from '../src/domain/catalog.ts';
import { demoProfiles } from '../src/domain/demo.ts';
import { makeEnv, ownerEmail, trainerEmail } from './helper.js';

const origin = 'https://ttg.test';
const roster = '/api/trainer/players';
const owner = { id: 'owner-id', email: ownerEmail };
const trainer = { id: 'trainer-id', email: trainerEmail };
const portrait = Buffer.from('UklGRjgAAABXRUJQVlA4ICwAAACQAQCdASoMAAwAAUAmJaACdLoAA5gA/uveLrvFpRr/8gP/8gP/8gP/48gAAA==', 'base64');
const replacement = Buffer.from('UklGRjYAAABXRUJQVlA4ICoAAABwAQCdASoMAAwAAUAmJaACdAFAAAD++kXL/6FD//0KH//oUP/oTQuwAAA=', 'base64');

function call(env, path = roster, { method = 'GET', actor = owner, body, key, writeOrigin = origin, catalog = developmentCatalog } = {}) {
  const headers = new Headers();
  if (actor) {
    headers.set('oai-authenticated-user-id', actor.id);
    headers.set('oai-authenticated-user-email', actor.email);
  }
  if (method !== 'GET' && writeOrigin) headers.set('Origin', writeOrigin);
  if (key) headers.set('Idempotency-Key', key);
  if (body instanceof Uint8Array) headers.set('Content-Type', 'image/webp');
  else if (body !== undefined) { headers.set('Content-Type', 'application/json'); body = JSON.stringify(body); }
  const request = new Request(new URL(path, origin), { method, headers, body });
  const trainingCatalog = { drills: catalog.challenges, retiredDrills: retiredShootingDrills, tiers, demoPlayers: demoProfiles };
  if (path.startsWith('/api/family/')) return handleFamilyApi(request, env, trainingCatalog);
  return handleTrainerApi(request, env, trainingCatalog);
}

const create = (env, actor = owner, body = { displayName: 'Jordan Reed', age: 12 }, key = 'create-player-1') =>
  call(env, roster, { method: 'POST', actor, body, key });

test('derives each saved roster goal from current milestones and category approvals', async () => {
  const env = makeEnv();
  const { player } = await (await create(env)).json();
  const { player: other } = await (await create(env, owner, { displayName: 'Riley', age: 9 }, 'create-roster-other')).json();
  const training = `${roster}/${player.id}/training`;
  const entries = async () => (await (await call(env)).json()).players;
  const goal = async () => (await entries()).find(({ id }) => id === player.id).nextGoal;
  const write = async (revision, change) => {
    const response = await call(env, training, { method: 'POST', key: `roster-goal-${revision}`, body: { revision, ...change } });
    assert.equal(response.status, change.action === 'session' ? 201 : 200);
  };
  const session = (steps) => ({ action: 'session', date: '2026-11-09', note: '', steps });
  const approve = (category, tier) => ({ action: 'approval', category, tier });

  assert.deepEqual(await goal(), { kind: 'drill', drillId: 'bh-control-between' });
  await write(0, session({ 'bh-control-behind': 4, 'bh-shift-crossover-right': 4 }));
  assert.deepEqual(await goal(), { kind: 'drill', drillId: 'bh-control-behind' });
  await write(1, session({ 'bh-control-between': 5, 'bh-control-behind': 5, 'bh-control-combo': 5 }));
  assert.deepEqual(await goal(), { kind: 'approval', category: 'ball-handling', tier: 'control' });
  await write(2, approve('ball-handling', 'control'));
  assert.deepEqual(await goal(), { kind: 'drill', drillId: 'bh-shift-crossover-right' });

  const allGoals = Object.fromEntries(developmentCatalog.challenges.map(({ id }) => [id, 5]));
  await write(3, session(allGoals));
  let revision = 4;
  for (const category of new Set(developmentCatalog.challenges.map((drill) => drill.category))) {
    for (const tier of tiers) {
      if (category !== 'ball-handling' || tier !== 'control') await write(revision++, approve(category, tier));
    }
  }
  assert.deepEqual(await goal(), { kind: 'complete' });
  await write(revision, session({ 'bh-control-behind': 3 }));
  assert.deepEqual(await goal(), { kind: 'drill', drillId: 'bh-control-behind' });
  const unaffected = (await entries()).find(({ id }) => id === other.id);
  assert.equal(unaffected.age, 9);
  assert.deepEqual(unaffected.nextGoal, { kind: 'drill', drillId: 'bh-control-between' });
  assert.deepEqual(await (await call(env, roster, { actor: trainer })).json(), { players: [], canRecordConsent: false });
});

test('only the linked signed-in parent can read a saved player and training, and the parent cannot write', async () => {
  const env = makeEnv();
  const { player } = await (await create(env)).json();
  const parent = { id: 'parent-1', email: 'parent@ttg.test' };
  const outsider = { id: 'parent-2', email: 'other@ttg.test' };
  const family = '/api/family/players';
  const training = `${family}/${player.id}/training`;
  const trainerPlayer = `${roster}/${player.id}`;
  const link = (parentEmail, actor = owner) => call(env, trainerPlayer, { method: 'PATCH', actor, body: { parentEmail } });
  assert.equal((await call(env, family, { actor: null })).status, 401);
  assert.deepEqual(await (await call(env, family, { actor: parent })).json(), { players: [] });
  assert.equal((await call(env, training, { actor: parent })).status, 404);
  assert.equal((await link('invalid-email')).status, 400);
  assert.equal((await link('parent@ttg.test,other@ttg.test')).status, 400);
  assert.equal((await link(parent.email, trainer)).status, 404);
  const linked = await link(' Parent@ttg.test ');
  assert.equal(linked.status, 200);
  assert.equal((await linked.json()).player.parentEmail, parent.email);
  assert.deepEqual(await (await call(env, family, { actor: parent })).json(), { players: [player].map(({ id, displayName, age }) => ({ id, displayName, age })) });
  assert.deepEqual(await (await call(env, family, { actor: outsider })).json(), { players: [] });
  assert.equal((await call(env, training, { actor: outsider })).status, 404);
  assert.equal((await call(env, training, { actor: parent, method: 'POST', body: { action: 'approval' } })).status, 405);
  assert.equal((await call(env, trainerPlayer, { actor: parent, method: 'PATCH', body: { age: 14 } })).status, 403);
  assert.equal((await call(env, `${trainerPlayer}/training`, { actor: parent, method: 'POST', body: { action: 'session' } })).status, 403);
  const steps = { 'bh-control-between': 5, 'bh-control-behind': 5, 'bh-control-combo': 5 };
  const trained = await call(env, `${trainerPlayer}/training`, { method: 'POST', key: 'parent-session', body: {
    action: 'session', revision: 0, date: '2026-11-09', note: 'Private trainer note', steps,
  } });
  assert.equal(trained.status, 201);
  const approved = await call(env, `${trainerPlayer}/training`, { method: 'POST', key: 'parent-approval', body: {
    action: 'approval', revision: 1, category: 'ball-handling', tier: 'control',
  } });
  assert.equal(approved.status, 200);
  const response = await call(env, training, { actor: parent });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const record = await response.json();
  assert.deepEqual(record.player, { id: player.id, displayName: player.displayName, age: 12 });
  assert.equal(record.ageBand, '11-13');
  assert.deepEqual(record.steps, steps);
  assert.equal(typeof record.approvals['ball-handling:control'], 'string');
  assert.deepEqual(record.sessions, [{ revision: 1, date: '2026-11-09', steps }]);
  assert.equal((await link(null)).status, 200);
  assert.equal((await call(env, training, { actor: parent })).status, 404);
});

test('records private sessions, drill corrections and sequential category approvals', async () => {
  const env = makeEnv();
  const { player } = await (await create(env)).json();
  const url = `${roster}/${player.id}/training`;
  const load = async () => (await call(env, url)).json();
  const write = (key, body, options) => call(env, url, { method: 'POST', key, body, ...options });
  const session = (revision, steps, note = '') => ({ action: 'session', revision, date: '2026-11-09', note, steps });
  const approval = (revision, tier) => ({ action: 'approval', revision, category: 'ball-handling', tier });
  const control = Object.fromEntries(developmentCatalog.challenges.filter(({ category, tier }) =>
    category === 'ball-handling' && tier === 'control').map(({ id }) => [id, 5]));
  const shift = Object.fromEntries(developmentCatalog.challenges.filter(({ category, tier }) =>
    category === 'ball-handling' && tier === 'shift').map(({ id }) => [id, 5]));

  assert.deepEqual(await load(), { revision: 0, steps: {}, approvals: {}, sessions: [], nextBefore: null, ageBand: '11-13' });
  assert.equal((await call(env, url, { actor: null })).status, 401);
  assert.equal((await call(env, url, { actor: trainer })).status, 404);
  assert.equal((await write('other-actor', session(0, control), { actor: trainer })).status, 404);
  assert.equal((await write('wrong-origin', session(0, control), { writeOrigin: 'https://external.test' })).status, 403);
  assert.equal((await write('bad-drill-id', session(0, { 'not-a-drill': 5 }))).status, 400);
  assert.equal((await write('bad-drill-step', session(0, { 'bh-control-between': 6 }))).status, 400);
  assert.equal((await write('bad-session-date', { ...session(0, {}), date: '2025-02-29' })).status, 400);
  assert.equal((await write('not-at-goal', approval(0, 'control'))).status, 409);
  const drills = { ...control, ...shift };
  const first = session(0, drills, 'Checked the Goal benchmarks.');
  const recorded = await write('session-first', first);
  assert.equal(recorded.status, 201);
  assert.equal((await recorded.json()).ageBand, '11-13');
  assert.equal((await write('session-first', first)).status, 201);
  assert.equal((await write('session-first', { ...first, note: 'Different note' })).status, 409);
  assert.equal((await write('stale-session', session(0, {}))).status, 409);
  assert.equal((await write('shift-too-early', approval(1, 'shift'))).status, 409);
  assert.equal((await write('approve-control', approval(1, 'control'))).status, 200);
  assert.equal((await write('approve-shift', approval(2, 'shift'))).status, 200);
  const approved = await load();
  assert.equal(approved.revision, 3);
  assert.deepEqual(Object.keys(approved.approvals), ['ball-handling:control', 'ball-handling:shift']);
  assert.deepEqual(approved.sessions, [{ revision: 1, date: first.date, note: first.note, steps: drills }]);

  assert.equal((await write('session-correction', session(3, { 'bh-control-between': 0 }))).status, 201);
  const corrected = await load();
  assert.equal(corrected.revision, 4);
  assert.equal(corrected.steps['bh-control-between'], undefined);
  assert.equal(corrected.steps['bh-shift-combo'], 5);
  assert.deepEqual(corrected.approvals, {});
  assert.equal(corrected.sessions[0].steps['bh-control-between'], 0);
  assert.equal(corrected.sessions[1].steps['bh-control-between'], 5);
});

test('competing sessions save once and older sessions remain accessible', async () => {
  const env = makeEnv();
  const { player } = await (await create(env)).json();
  const url = `${roster}/${player.id}/training`;
  const save = (revision, key) => call(env, url, { method: 'POST', key, body: {
    action: 'session', revision, date: '2026-11-09', note: '', steps: {},
  } });
  const competing = await Promise.all([save(0, 'practice-first'), save(0, 'practice-race')]);
  assert.deepEqual(competing.map(({ status }) => status).sort(), [201, 409]);
  for (let revision = 1; revision <= 20; revision++) {
    assert.equal((await save(revision, `practice-${revision}`)).status, 201);
  }
  const recent = await (await call(env, url)).json();
  assert.equal(recent.sessions.length, 20);
  assert.equal(recent.nextBefore, 2);
  const earlier = await (await call(env, `${url}?before=${recent.nextBefore}`)).json();
  assert.deepEqual(earlier.sessions.map(({ revision }) => revision), [1]);
  assert.equal(earlier.nextBefore, null);
  assert.equal(earlier.revision, 21);
});

test('requires authenticated allowlisted identity and the exact origin for writes', async () => {
  const env = makeEnv();
  const anonymous = await call(env, roster, { actor: null });
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.headers.get('cache-control'), 'private, no-store');
  assert.equal((await call(env, roster, { actor: { id: owner.id, email: 'outsider@ttg.test' } })).status, 403);
  assert.equal((await call(makeEnv({ TTG_OWNER_EMAIL: undefined }), roster)).status, 403);
  const input = { method: 'POST', body: { displayName: 'Jordan', age: 12 }, key: 'create-player-1' };
  for (const writeOrigin of ['', 'null', 'http://ttg.test', 'https://ttg.test.evil.test']) {
    assert.equal((await call(env, roster, { ...input, writeOrigin })).status, 403);
  }
  assert.deepEqual(await (await call(env)).json(), { players: [], canRecordConsent: true });
});

test('checks trainer access without returning roster data or requiring a write origin', async () => {
  const env = makeEnv();
  const check = (actor) => call(env, roster, { method: 'HEAD', actor, writeOrigin: '' });
  assert.equal((await check(null)).status, 401);
  assert.equal((await check({ id: 'parent', email: 'parent@ttg.test' })).status, 403);
  const response = await check(owner);
  assert.equal(response.status, 204);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.equal(await response.text(), '');
});

test('creates a private roster entry and reuses the request key for retries', async () => {
  const env = makeEnv();
  const initial = await create(env);
  assert.equal(initial.status, 201);
  const { player } = await initial.json();
  assert.deepEqual(player, { id: player.id, displayName: 'Jordan Reed', age: 12, mediaConsent: false, photoUrl: null });
  const same = await create(env, owner, { displayName: ' Jordan Reed ', age: 12 });
  assert.equal(same.status, 201);
  assert.deepEqual(await same.json(), { player });
  assert.equal((await create(env, owner, { displayName: 'Different player', age: 10 })).status, 409);
  assert.equal((await call(env, `${roster}/${player.id}`, { method: 'PATCH', actor: trainer, body: { age: 14 } })).status, 404);
  assert.deepEqual(await (await call(env, roster, { actor: trainer })).json(), { players: [], canRecordConsent: false });
  const { player: second } = await (await create(env, trainer)).json();
  assert.notEqual(second.id, player.id);
  assert.equal((await call(env, `${roster}/${second.id}`, { method: 'PATCH', actor: trainer, body: { mediaConsent: true } })).status, 403);
  assert.deepEqual((await (await call(env)).json()).players, [{ ...player, nextGoal: { kind: 'drill', drillId: 'bh-control-between' } }]);
});

test('rejects invalid or administrative fields and supports editing the name and clearing the age', async () => {
  const env = makeEnv();
  for (const body of [
    { displayName: '   ', age: 12 }, { displayName: 'Jordan' }, { displayName: 'Jordan', age: null },
    { displayName: 'Jordan', age: 12.5 }, { displayName: 'Jordan', age: 12, ageBand: '8-10' },
    { displayName: 'Jordan', age: 12, mediaConsent: true }, { displayName: 'x'.repeat(9000), age: 12 },
  ]) assert.ok([400, 413].includes((await create(env, owner, body)).status));
  assert.equal((await call(env, roster, { method: 'POST', body: { displayName: 'Jordan', age: 12 } })).status, 400);
  const { player } = await (await create(env)).json();
  const url = `${roster}/${player.id}`;
  const edit = await call(env, url, { method: 'PATCH', body: { displayName: ' New name ', age: null } });
  assert.deepEqual(await edit.json(), { player: { ...player, displayName: 'New name', age: null } });
  assert.equal((await call(env, url, { method: 'PATCH', body: { ageBand: '8-10' } })).status, 400);
  assert.equal((await call(env, url, { method: 'PATCH', body: { mediaConsent: 'true' } })).status, 400);
  assert.equal((await call(env, url, { method: 'PATCH', body: {} })).status, 400);
});

test('derives the scoring band from age on create and edit', async () => {
  const env = makeEnv();
  const bandFor = (id) => env.DB.prepare('SELECT age_band FROM trainer_players WHERE id = ?').bind(id).first();
  for (const [age, band] of [[7, '8-10'], [10, '8-10'], [11, '11-13'], [13, '11-13'], [14, '14+'], [120, '14+']]) {
    const response = await create(env, owner, { displayName: `Player ${age}`, age }, `create-age-${age}`);
    assert.equal(response.status, 201);
    const { player } = await response.json();
    assert.equal((await bandFor(player.id)).age_band, band);
  }
  const { player } = await (await create(env)).json();
  const url = `${roster}/${player.id}`;
  const edit = await call(env, url, { method: 'PATCH', body: { age: 14 } });
  assert.deepEqual(await edit.json(), { player: { ...player, age: 14 } });
  assert.equal((await bandFor(player.id)).age_band, '14+');
  await env.DB.prepare('UPDATE trainer_players SET age = NULL WHERE id = ?').bind(player.id).run();
  const legacy = await call(env, url, { method: 'PATCH', body: { displayName: 'Legacy player' } });
  assert.deepEqual(await legacy.json(), { player: { ...player, displayName: 'Legacy player', age: null } });
  assert.equal((await bandFor(player.id)).age_band, '14+');
  const parent = { id: 'legacy-parent', email: 'legacy-parent@ttg.test' };
  assert.equal((await call(env, url, { method: 'PATCH', body: { parentEmail: parent.email } })).status, 200);
  assert.equal((await (await call(env, `${url}/training`)).json()).ageBand, '14+');
  const family = await (await call(env, `/api/family/players/${player.id}/training`, { actor: parent })).json();
  assert.equal(family.ageBand, '14+');
  assert.deepEqual(family.player, { id: player.id, displayName: 'Legacy player', age: null });
});

test('requires consent for private portraits and deletes superseded or withdrawn images', async () => {
  const env = makeEnv();
  const { player } = await (await create(env)).json();
  const url = `${roster}/${player.id}`;
  const upload = (body) => call(env, `${url}/photo`, { method: 'PUT', body });
  const consent = (mediaConsent) => call(env, url, { method: 'PATCH', body: { mediaConsent } });
  assert.equal((await upload(portrait)).status, 403);
  assert.equal((await consent(true)).status, 200);
  assert.equal((await upload(Buffer.from('not a WebP'))).status, 400);
  const firstUpload = await upload(portrait);
  assert.equal(firstUpload.status, 200);
  const { player: first } = await firstUpload.json();
  assert.ok(first.photoUrl.startsWith(`${url}/photo?`));
  assert.equal((await call(env, first.photoUrl, { actor: trainer })).status, 404);
  const fetched = await call(env, first.photoUrl);
  assert.equal(fetched.headers.get('cache-control'), 'private, no-store');
  assert.equal(fetched.headers.get('content-type'), 'image/webp');
  assert.equal(Buffer.from(await fetched.arrayBuffer()).subarray(8, 12).toString(), 'WEBP');
  const secondUpload = await upload(replacement);
  assert.equal(secondUpload.status, 200);
  const { player: second } = await secondUpload.json();
  assert.notEqual(second.photoUrl, first.photoUrl);
  assert.equal(env.BUCKET.objects.size, 1);
  assert.equal((await consent(false)).status, 200);
  assert.equal((await call(env, second.photoUrl)).status, 404);
  assert.equal(env.BUCKET.objects.size, 0);
  assert.equal((await consent(true)).status, 200);
  assert.equal((await call(env, second.photoUrl)).status, 404);
});

test('does not publish an uploaded photo after consent is withdrawn', async () => {
  const env = makeEnv();
  const { player } = await (await create(env)).json();
  const url = `${roster}/${player.id}`;
  assert.equal((await call(env, url, { method: 'PATCH', body: { mediaConsent: true } })).status, 200);
  env.BUCKET.afterPut = async () => {
    assert.equal((await call(env, url, { method: 'PATCH', body: { mediaConsent: false } })).status, 200);
  };
  assert.equal((await call(env, `${url}/photo`, { method: 'PUT', body: portrait })).status, 409);
  assert.equal(env.BUCKET.objects.size, 0);
});

const sessionsPath = '/api/trainer/sessions';
const firstDrill = 'bh-control-between';
const secondDrill = 'bh-control-behind';
const sessionDate = '2026-11-09';
const participant = (id, steps = {}, note = '') => ({ id, steps, note });
const sessionDraft = (type, players) => ({ type, date: sessionDate, drillIds: [firstDrill, secondDrill], players });
const sendSession = (env, key, body, options = {}) => call(env, sessionsPath, { method: 'POST', key, body, ...options });
const getTraining = async (env, id) => (await call(env, `${roster}/${id}/training`)).json();

test('saves individual and group sessions with independent results and trainer-only notes', async () => {
  const env = makeEnv();
  const parent = { id: 'session-parent', email: 'session-parent@ttg.test' };
  const { player: jordan } = await (await create(env)).json();
  const { player: riley } = await (await create(env, owner, { displayName: 'Riley', age: 11 }, 'create-session-riley')).json();
  assert.equal((await call(env, `${roster}/${jordan.id}`, { method: 'PATCH', body: { parentEmail: parent.email } })).status, 200);

  const individual = sessionDraft('individual', [participant(jordan.id, { [firstDrill]: 4 })]);
  assert.equal((await sendSession(env, 'individual-session', individual)).status, 201);
  const group = sessionDraft('group', [
    participant(jordan.id, { [firstDrill]: 2 }, 'Keep the dribble low'),
    participant(riley.id, { [secondDrill]: 5 }, 'Try the other hand'),
  ]);
  const responses = await Promise.all([
    sendSession(env, 'group-session', group),
    sendSession(env, 'group-session', group),
  ]);
  assert.deepEqual(responses.map(({ status }) => status), [201, 201]);
  const otherGroup = sessionDraft('individual', [participant(riley.id)]);
  assert.equal((await sendSession(env, 'individual-session', otherGroup)).status, 409);

  const first = await getTraining(env, jordan.id);
  assert.deepEqual(first.steps, { [firstDrill]: 4 });
  assert.deepEqual(first.sessions, [
    { revision: 2, date: sessionDate, note: 'Keep the dribble low', type: 'group', practiced: [secondDrill], steps: { [firstDrill]: 2 } },
    { revision: 1, date: sessionDate, note: '', type: 'individual', practiced: [secondDrill], steps: { [firstDrill]: 4 } },
  ]);
  const second = await getTraining(env, riley.id);
  assert.deepEqual(second.steps, { [secondDrill]: 5 });
  assert.deepEqual(second.sessions, [
    { revision: 1, date: sessionDate, note: 'Try the other hand', type: 'group', practiced: [firstDrill], steps: { [secondDrill]: 5 } },
  ]);
  const family = await (await call(env, `/api/family/players/${jordan.id}/training`, { actor: parent })).json();
  assert.deepEqual(family.sessions[0], {
    revision: 2, date: sessionDate, type: 'group', practiced: [secondDrill], steps: { [firstDrill]: 2 },
  });
});

test('rejects invalid and foreign participants before writing any part of a session', async () => {
  const env = makeEnv();
  const { player: own } = await (await create(env)).json();
  const { player: other } = await (await create(env, trainer)).json();
  const group = sessionDraft('group', [participant(own.id), participant(other.id)]);
  assert.equal((await sendSession(env, 'foreign-session', group)).status, 404);
  assert.equal((await sendSession(env, 'unsigned-session', group, { actor: null })).status, 401);
  assert.equal((await sendSession(env, 'wrong-origin-session', group, { writeOrigin: 'https://external.test' })).status, 403);
  for (const draft of [
    sessionDraft('group', [participant(own.id)]),
    sessionDraft('group', [participant(own.id), participant(own.id)]),
    sessionDraft('individual', [participant(own.id), participant(other.id)]),
    sessionDraft('individual', [participant(own.id, { [firstDrill]: 6 })]),
    sessionDraft('individual', [participant(own.id, { 'bh-control-combo': 3 })]),
    { ...group, drillIds: [] },
  ]) {
    assert.equal((await sendSession(env, 'invalid-session', draft)).status, 400);
  }
  assert.equal((await getTraining(env, own.id)).sessions.length, 0);
});

test('a competing progress write cannot partially save a group session', async () => {
  const env = makeEnv();
  const { player: first } = await (await create(env)).json();
  const { player: second } = await (await create(env, owner, { displayName: 'Riley', age: 11 }, 'create-race-riley')).json();
  const prepare = env.DB.prepare;
  let competingStatus;
  env.DB.prepare = (sql) => {
    const statement = prepare(sql);
    if (!sql.includes('INSERT INTO trainer_training') || competingStatus !== undefined) return statement;
    return { bind(...values) {
      const bound = statement.bind(...values);
      return { ...bound, async run() {
        competingStatus = (await call(env, `${roster}/${second.id}/training`, {
          method: 'POST', key: 'concurrent-player-session',
          body: { action: 'session', revision: 0, date: sessionDate, note: '', steps: { [firstDrill]: 5 } },
        })).status;
        return bound.run();
      } };
    } };
  };
  const group = sessionDraft('group', [participant(first.id, { [firstDrill]: 3 }), participant(second.id, { [firstDrill]: 2 })]);
  assert.equal((await sendSession(env, 'competing-session', group)).status, 409);
  assert.equal(competingStatus, 201);
  assert.equal((await getTraining(env, first.id)).sessions.length, 0);
  assert.equal((await sendSession(env, 'competing-session', group)).status, 201);
  assert.deepEqual((await getTraining(env, second.id)).steps, { [firstDrill]: 5 });
});

const listSessions = async (env, options, before) => (await call(env, sessionsPath + (before ? `?before=${before}` : ''), options)).json();
const readSession = async (env, id) => (await call(env, `${sessionsPath}/${id}`)).json();
const editSession = (env, id, key, body, options = {}) =>
  call(env, `${sessionsPath}/${id}`, { method: 'PATCH', key, body, ...options });
const editDraft = ({ date, version, drillIds, players }) => ({ date, version, drillIds, players });

test('lists group sessions once and updates their original entries and current profile progress together', async () => {
  const env = makeEnv();
  const { player: jordan } = await (await create(env)).json();
  const { player: riley } = await (await create(env, owner, { displayName: 'Riley', age: 11 }, 'create-history-riley')).json();
  const group = sessionDraft('group', [
    participant(jordan.id, { [firstDrill]: 5 }, 'First note'),
    participant(riley.id, { [secondDrill]: 3 }),
  ]);
  assert.equal((await sendSession(env, 'history-group', group)).status, 201);
  assert.equal((await sendSession(env, 'history-later', sessionDraft('individual', [participant(jordan.id, { [firstDrill]: 4 })]))).status, 201);

  const history = await listSessions(env);
  assert.deepEqual(history.sessions.map(({ type }) => type), ['individual', 'group']);
  const session = history.sessions[1];
  assert.deepEqual(new Set(session.players), new Set([jordan.id, riley.id]));
  const original = await readSession(env, session.id);
  const draft = editDraft(original);
  assert.equal(draft.version, 0);
  draft.date = '2026-11-08';
  draft.drillIds = [firstDrill];
  draft.players = [
    participant(jordan.id, { [firstDrill]: 2 }, 'Revised note'),
    participant(riley.id, { [firstDrill]: 5 }),
  ];

  assert.equal((await editSession(env, session.id, 'history-edit', draft, { actor: trainer })).status, 404);
  assert.equal((await call(env, `${sessionsPath}/${session.id}`, { actor: trainer })).status, 404);
  assert.deepEqual((await listSessions(env, { actor: trainer })).sessions, []);
  const writes = await Promise.all([
    editSession(env, session.id, 'history-edit', draft),
    editSession(env, session.id, 'history-edit', draft),
  ]);
  assert.deepEqual(writes.map(({ status }) => status), [200, 200]);
  assert.equal((await editSession(env, session.id, 'history-stale', draft)).status, 409);
  assert.equal((await editSession(env, session.id, 'history-edit', { ...draft, date: sessionDate })).status, 409);

  const updated = await readSession(env, session.id);
  assert.equal(updated.version, 1);
  assert.equal(updated.date, draft.date);
  assert.deepEqual(updated.players, draft.players);
  assert.equal((await listSessions(env)).sessions.length, 2);
  const first = await getTraining(env, jordan.id);
  assert.equal(first.revision, 3);
  assert.deepEqual(first.steps, { [firstDrill]: 4 });
  assert.deepEqual(first.sessions.map(({ steps, note }) => ({ steps, note })), [
    { steps: { [firstDrill]: 4 }, note: '' },
    { steps: { [firstDrill]: 2 }, note: 'Revised note' },
  ]);
  const second = await getTraining(env, riley.id);
  assert.deepEqual(second.steps, { [firstDrill]: 5 });
  assert.equal(second.sessions.length, 1);
  assert.equal(second.sessions[0].date, draft.date);
  const parent = { id: 'history-parent', email: 'history-parent@ttg.test' };
  assert.equal((await call(env, `${roster}/${jordan.id}`, { method: 'PATCH', body: { parentEmail: parent.email } })).status, 200);
  const family = await (await call(env, `/api/family/players/${jordan.id}/training`, { actor: parent })).json();
  assert.deepEqual(family.sessions[1], {
    revision: 1, date: draft.date, type: 'group', practiced: [], steps: { [firstDrill]: 2 },
  });
});

test('edits older profile sessions and replays subsequent corrections and tier approvals', async () => {
  const env = makeEnv();
  const { player } = await (await create(env)).json();
  const path = `${roster}/${player.id}/training`;
  const write = (key, body) => call(env, path, { method: 'POST', key, body });
  const thirdDrill = 'bh-control-combo';
  const allGoals = { [firstDrill]: 5, [secondDrill]: 5, [thirdDrill]: 5 };
  assert.equal((await write('legacy-goals', { action: 'session', revision: 0, date: sessionDate, note: '', steps: allGoals })).status, 201);
  assert.equal((await write('legacy-approval', { action: 'approval', revision: 1, category: 'ball-handling', tier: 'control' })).status, 200);
  assert.equal((await write('legacy-note', { action: 'session', revision: 2, date: sessionDate, note: 'Worked hard', steps: {} })).status, 201);
  assert.equal((await sendSession(env, 'later-practice', sessionDraft('individual', [participant(player.id, { [firstDrill]: 5 })]))).status, 201);

  const { sessions } = await listSessions(env);
  assert.equal(sessions.length, 3);
  const original = await readSession(env, sessions[2].id);
  assert.equal(original.legacy, true);
  const corrected = editDraft(original);
  corrected.players[0].steps[firstDrill] = 0;
  assert.equal((await editSession(env, original.id, 'edit-legacy-goals', corrected)).status, 200);
  const noteOnly = await readSession(env, sessions[1].id);
  assert.deepEqual(noteOnly.drillIds, []);
  const notes = editDraft(noteOnly);
  notes.players[0].note = 'Updated note';
  assert.equal((await editSession(env, noteOnly.id, 'edit-legacy-note', notes)).status, 200);
  const result = await getTraining(env, player.id);
  assert.deepEqual(result.steps, allGoals);
  assert.deepEqual(result.approvals, {});
  assert.equal(result.sessions[1].note, 'Updated note');
  assert.equal(result.sessions[2].steps[firstDrill], 0);
  assert.deepEqual((await listSessions(env, {}, sessions[1].id)).sessions.map(({ id }) => id), [original.id]);
});

test('a competing player write rolls back a group session edit and leaves its original history intact', async () => {
  const env = makeEnv();
  const { player: first } = await (await create(env)).json();
  const { player: second } = await (await create(env, owner, { displayName: 'Riley', age: 11 }, 'create-edit-race-riley')).json();
  assert.equal((await sendSession(env, 'edit-race-group', sessionDraft('group', [participant(first.id), participant(second.id)]))).status, 201);
  const { sessions: [session] } = await listSessions(env);
  const draft = editDraft(await readSession(env, session.id));
  draft.players[0].note = 'Edited first player';
  const batch = env.DB.batch;
  env.DB.batch = async (statements) => {
    env.DB.batch = batch;
    const competing = await sendSession(env, 'edit-race-other', sessionDraft('individual', [participant(second.id, { [firstDrill]: 4 })]));
    assert.equal(competing.status, 201);
    return batch(statements);
  };
  assert.equal((await editSession(env, session.id, 'edit-race-write', draft)).status, 409);
  const unchanged = await readSession(env, session.id);
  assert.equal(unchanged.version, 0);
  assert.equal(unchanged.players[0].note, '');
  assert.equal((await getTraining(env, first.id)).revision, 1);
  assert.equal((await editSession(env, session.id, 'edit-race-write', draft)).status, 200);
  assert.deepEqual((await getTraining(env, second.id)).steps, { [firstDrill]: 4 });
});

test('starts an empty roster with the displayed demo players and keeps their milestones when sessions change', async () => {
  const env = makeEnv();
  const path = `${roster}/demo-roster`;
  const start = (options = {}) => call(env, path, { method: 'POST', ...options });
  assert.equal((await start({ actor: null })).status, 401);
  assert.equal((await start({ writeOrigin: 'https://external.test' })).status, 403);
  const responses = await Promise.all([start(), start()]);
  assert.deepEqual(responses.map(({ status }) => status), [200, 200]);
  const [first, retry] = await Promise.all(responses.map((response) => response.json()));
  assert.deepEqual(retry, first);
  assert.deepEqual(first.players.map(({ displayName }) => displayName), ['Alex Carter', 'Jordan Reed', 'Maya Torres', 'Riley Brooks']);
  assert.deepEqual((await (await call(env, roster, { actor: trainer })).json()).players, []);

  const jordan = first.players.find(({ displayName }) => displayName === 'Jordan Reed');
  const riley = first.players.find(({ displayName }) => displayName === 'Riley Brooks');
  const mikan = 'fi-control-mikan';
  const initial = await getTraining(env, jordan.id);
  assert.equal(initial.steps[mikan], 4);
  assert.deepEqual(initial.sessions, []);

  const body = {
    type: 'group',
    date: sessionDate,
    drillIds: [mikan],
    players: [participant(jordan.id, { [mikan]: 5 }), participant(riley.id, { [mikan]: 3 })],
  };
  assert.equal((await sendSession(env, 'first-demo-session', body)).status, 201);
  const { sessions: [session] } = await listSessions(env);
  const edited = editDraft(await readSession(env, session.id));
  edited.players.find(({ id }) => id === jordan.id).steps[mikan] = 2;
  assert.equal((await editSession(env, session.id, 'edit-demo-session', edited)).status, 200);
  assert.equal((await getTraining(env, jordan.id)).steps[mikan], 4);
  assert.equal((await getTraining(env, riley.id)).steps[mikan], 3);

  const { player: saved } = await (await create(env, trainer, { displayName: 'Already saved', age: 13 })).json();
  const existing = await (await start({ actor: trainer })).json();
  assert.deepEqual(existing.players.map(({ id }) => id), [saved.id]);
});

test('includes demo profile IDs only for demo copies in trainer responses and linked family training', async () => {
  const env = makeEnv();
  const initialized = await call(env, `${roster}/demo-roster`, { method: 'POST' });
  assert.equal(initialized.status, 200);
  const { players } = await initialized.json();
  assert.deepEqual(players.map(({ demoProfileId }) => demoProfileId), ['demo-alex', 'demo-jordan', 'demo-maya', 'demo-riley']);

  const jordan = players.find(({ demoProfileId }) => demoProfileId === 'demo-jordan');
  const parent = { id: 'demo-parent', email: 'demo-parent@ttg.test' };
  const patch = await call(env, `${roster}/${jordan.id}`, {
    method: 'PATCH', body: { displayName: 'Renamed demo copy', parentEmail: parent.email },
  });
  assert.equal(patch.status, 200);
  assert.equal((await patch.json()).player.demoProfileId, 'demo-jordan');

  const { player: saved } = await (await create(env)).json();
  const listed = (await (await call(env)).json()).players;
  assert.equal(listed.find(({ id }) => id === jordan.id).demoProfileId, 'demo-jordan');
  assert.equal(Object.hasOwn(listed.find(({ id }) => id === saved.id), 'demoProfileId'), false);
  const family = await (await call(env, '/api/family/players', { actor: parent })).json();
  const shared = { id: jordan.id, displayName: 'Renamed demo copy', age: jordan.age };
  assert.deepEqual(family.players, [shared]);
  const trainingPath = `/api/family/players/${jordan.id}/training`;
  assert.equal((await call(env, trainingPath, { actor: trainer })).status, 404);
  const training = await call(env, trainingPath, { actor: parent });
  assert.equal(training.status, 200);
  assert.deepEqual((await training.json()).player, { ...shared, demoProfileId: 'demo-jordan' });
});

test('saves per-player drill counts and calculates milestones from the measured sections', async () => {
  const env = makeEnv();
  const { player: jordan } = await (await create(env)).json();
  const { player: riley } = await (await create(env, owner, { displayName: 'Riley', age: 11 }, 'create-counts-riley')).json();
  const shooting = 'sh-control-form';
  const parent = { id: 'counts-parent', email: 'counts-parent@ttg.test' };
  assert.equal((await call(env, `${roster}/${jordan.id}`, { method: 'PATCH', body: { parentEmail: parent.email } })).status, 200);
  const counts = { [firstDrill]: [50], [shooting]: [4, 4, 4] };
  const rileyCounts = { [firstDrill]: [0], [shooting]: [4, null, 4] };
  const body = {
    type: 'group', date: sessionDate, drillIds: [firstDrill, shooting, secondDrill],
    players: [
      { id: jordan.id, note: 'Trainer only', counts, steps: { [firstDrill]: 1 } },
      { id: riley.id, note: '', counts: rileyCounts, steps: { [shooting]: 5 } },
    ],
  };
  assert.equal((await sendSession(env, 'measured-counts', body)).status, 201);
  assert.equal((await sendSession(env, 'measured-counts', body)).status, 201);
  const first = await getTraining(env, jordan.id);
  assert.deepEqual(first.steps, { [firstDrill]: 5, [shooting]: 5 });
  assert.deepEqual(first.sessions[0].counts, counts);
  assert.deepEqual(first.sessions[0].practiced, [secondDrill]);
  const second = await getTraining(env, riley.id);
  assert.deepEqual(second.steps, {});
  assert.deepEqual(second.sessions[0].steps, { [firstDrill]: 0 });
  assert.deepEqual(second.sessions[0].counts, rileyCounts);
  assert.deepEqual(second.sessions[0].practiced, [secondDrill]);

  const { sessions: [session] } = await listSessions(env);
  const draft = editDraft(await readSession(env, session.id));
  const edited = draft.players.find(({ id }) => id === jordan.id);
  assert.deepEqual(edited.counts, counts);
  edited.counts[firstDrill] = [48];
  edited.counts[shooting] = [4, 2, 4];
  assert.equal((await editSession(env, session.id, 'edit-measured-counts', draft)).status, 200);
  const updated = await getTraining(env, jordan.id);
  assert.equal(updated.sessions.length, 1);
  assert.deepEqual(updated.sessions[0].counts, edited.counts);
  assert.deepEqual(updated.steps, { [firstDrill]: 4, [shooting]: 2 });
  const family = await (await call(env, `/api/family/players/${jordan.id}/training`, { actor: parent })).json();
  assert.deepEqual(family.sessions[0].counts, edited.counts);
  assert.equal(Object.hasOwn(family.sessions[0], 'note'), false);
});

test('rejects invalid drill counts and allows unmeasured drills', async () => {
  const env = makeEnv();
  const { player } = await (await create(env)).json();
  const shooting = 'sh-control-form';
  const measured = { type: 'individual', date: sessionDate, drillIds: [firstDrill, shooting] };
  for (const counts of [
    { [firstDrill]: [-1] },
    { [firstDrill]: [1.5] },
    { [firstDrill]: ['42'] },
    { [firstDrill]: [9007199254740992] },
    { [secondDrill]: [20] },
    { [shooting]: [4, 4] },
    { [shooting]: [4, 6, 4] },
  ]) {
    const invalid = { ...measured, players: [{ id: player.id, note: '', steps: {}, counts }] };
    assert.equal((await sendSession(env, 'invalid-counts', invalid)).status, 400);
  }
  const practice = { ...measured, players: [{ id: player.id, note: '', counts: { [shooting]: [null, null, null] } }] };
  assert.equal((await sendSession(env, 'unmeasured-counts', practice)).status, 201);
  const result = await getTraining(env, player.id);
  assert.deepEqual(result.sessions.map(({ practiced }) => practiced), [[firstDrill, shooting]]);
  const noteOnly = { ...measured, drillIds: [], players: [{ id: player.id, note: 'Attendance recorded' }] };
  assert.equal((await sendSession(env, 'note-only-session', noteOnly)).status, 201);
  assert.equal((await getTraining(env, player.id)).sessions[0].note, 'Attendance recorded');
});

test('reads older Shooting results under the distinct milestones and replays edits with the new targets', async () => {
  const env = makeEnv();
  const { player } = await (await create(env)).json();
  const parent = { id: 'shooting-parent', email: 'shooting-parent@ttg.test' };
  const path = `${roster}/${player.id}`;
  const form = 'sh-control-form';
  const midrange = 'sh-control-midrange';
  assert.equal((await call(env, path, { method: 'PATCH', body: { parentEmail: parent.email } })).status, 200);
  const body = {
    type: 'individual', date: sessionDate, drillIds: [form, midrange],
    players: [{ id: player.id, note: '', counts: { [form]: [3, 3, 3], [midrange]: [2, 2, 2, 2, 2] } }],
  };
  assert.equal((await sendSession(env, 'shooting-before-release', body)).status, 201);
  // Reproduce the snapshots written before each count had its own milestone.
  await env.DB.prepare(`UPDATE trainer_training SET
    state_json = json_set(state_json, '$.steps.sh-control-form', 4, '$.steps.sh-control-midrange', 4),
    session_steps_json = json_set(session_steps_json, '$.steps.sh-control-form', 4, '$.steps.sh-control-midrange', 4)
    WHERE player_id = ?`).bind(player.id).run();
  const expected = { [form]: 3, [midrange]: 2 };
  const trainer = await getTraining(env, player.id);
  assert.deepEqual(trainer.steps, expected);
  assert.deepEqual(trainer.sessions[0].steps, expected);
  assert.deepEqual(trainer.sessions[0].counts, body.players[0].counts);
  const family = await (await call(env, `/api/family/players/${player.id}/training`, { actor: parent })).json();
  assert.deepEqual(family.steps, expected);
  assert.deepEqual(family.sessions[0].steps, expected);

  const { sessions: [summary] } = await listSessions(env);
  const detail = await readSession(env, summary.id);
  assert.deepEqual(detail.players[0].steps, expected);
  const updated = editDraft(detail);
  updated.players[0].counts[form] = [1, 2, 3];
  updated.players[0].counts[midrange] = [3, 3, 3, 3, 3];
  assert.equal((await editSession(env, summary.id, 'shooting-after-release', updated)).status, 200);
  const latest = await getTraining(env, player.id);
  assert.deepEqual(latest.steps, { [form]: 1, [midrange]: 5 });
  assert.deepEqual(latest.sessions[0].counts, updated.players[0].counts);
});

test('Elite shooting requires the target at every spot or location', async () => {
  const env = makeEnv();
  const { player } = await (await create(env)).json();
  const pairs = 'sh-elite-two-in-a-row';
  const streak = 'sh-elite-three-in-a-row';
  const body = {
    type: 'individual', date: sessionDate, drillIds: [pairs, streak],
    players: [{ id: player.id, note: '', counts: { [pairs]: [2, 2, 1, 2, 2], [streak]: [3, 3, 2, 3] } }],
  };
  assert.equal((await sendSession(env, 'elite-shooting-partial', body)).status, 201);
  assert.deepEqual((await getTraining(env, player.id)).steps, { [pairs]: 1, [streak]: 2 });
  body.players[0].counts = { [pairs]: [2, 2, 2, 2, 2], [streak]: [3, 3, 3] };
  assert.equal((await sendSession(env, 'elite-shooting-invalid', body)).status, 400);
  body.players[0].counts[streak].push(3);
  assert.equal((await sendSession(env, 'elite-shooting-goal', body)).status, 201);
  assert.deepEqual((await getTraining(env, player.id)).steps, { [pairs]: 5, [streak]: 5 });
});

test('a replaced shooting drill stays editable in its original session', async () => {
  const env = makeEnv();
  const { player } = await (await create(env)).json();
  const replaced = 'sh-shift-crossover-pullup';
  const body = { type: 'individual', date: sessionDate, drillIds: [replaced],
    players: [{ id: player.id, note: '', counts: { [replaced]: [4, 4] } }],
  };
  const oldCatalog = getCatalog('ttg-development-2026-11-10-v3');
  assert.equal((await sendSession(env, 'original-drill-session', body, { catalog: oldCatalog })).status, 201);
  assert.equal((await sendSession(env, 'new-retired-drill-session', body)).status, 400);
  const { sessions: [summary] } = await listSessions(env);
  const detail = await readSession(env, summary.id);
  assert.deepEqual(detail.drillIds, [replaced]);
  const updated = editDraft(detail);
  updated.players[0].counts[replaced] = [4, 2];
  assert.equal((await editSession(env, summary.id, 'correct-original-drill', updated)).status, 200);
  assert.deepEqual((await getTraining(env, player.id)).steps, { [replaced]: 2 });
});
