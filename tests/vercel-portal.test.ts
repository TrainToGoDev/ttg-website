import assert from 'node:assert/strict';
import test from 'node:test';
import { handlePortalRequest } from '../src/server/portal-handler.ts';
import { makeEnv, ownerEmail } from './helper.js';

const origin = 'https://ttg.example';
const owner = { id: 'firebase-owner', email: ownerEmail, trainer: true };
const url = `${origin}/api/trainer/players/`;
const dependencies = (env = makeEnv(), identity = owner) => ({ origin, environment: () => env, identify: async () => identity });

test('Vercel rejects forged ChatGPT identity without a verified Firebase session before accessing storage', async () => {
  const response = await handlePortalRequest(new Request(url, { headers: {
    'oai-authenticated-user-id': owner.id, 'oai-authenticated-user-email': owner.email,
  } }), {
    origin,
    identify: async () => { throw Object.assign(new Error('Sign in to TTG.'), { status: 401 }); },
    environment: () => { assert.fail('Unauthenticated requests must not access storage.'); },
  });
  assert.equal(response.status, 401);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
});

test('Vercel uses verified identity, normalizes API slashes, and isolates trainer and parent records', async () => {
  const env = makeEnv();
  const created = await handlePortalRequest(new Request(url, {
    method: 'POST', headers: { origin, 'Content-Type': 'application/json', 'Idempotency-Key': 'create-player-01',
      'oai-authenticated-user-id': 'forged-owner', 'oai-authenticated-user-email': 'forged@example.test' },
    body: JSON.stringify({ displayName: 'Local Test Player', age: 12 }),
  }), dependencies(env));
  assert.equal(created.status, 201);
  const { player } = await created.json();
  const own = await handlePortalRequest(new Request(url), dependencies(env));
  assert.equal((await own.json()).players[0].id, player.id);
  const foreignTrainer = await handlePortalRequest(new Request(url, { headers: {
    'oai-authenticated-user-id': owner.id, 'oai-authenticated-user-email': owner.email,
  } }), dependencies(env, { id: 'different-trainer', email: owner.email, trainer: true }));
  assert.deepEqual((await foreignTrainer.json()).players, []);
  const parent = await handlePortalRequest(new Request(`${origin}/api/family/players/`), dependencies(env, { id: 'parent', email: 'parent@ttg.test', trainer: false }));
  assert.deepEqual((await parent.json()).players, []);
  const trainerDenied = await handlePortalRequest(new Request(url), dependencies(env, { id: 'parent', email: 'parent@ttg.test', trainer: false }));
  assert.equal(trainerDenied.status, 403);
});

test('Vercel blocks cross-origin writes and missing origin configuration before authentication', async () => {
  let calls = 0;
  const deps = { ...dependencies(), identify: async () => { calls++; return owner; } };
  for (const headers of [new Headers(), new Headers({ origin: 'https://foreign.example' })]) {
    const response = await handlePortalRequest(new Request(url, { method: 'POST', headers }), deps);
    assert.equal(response.status, 403);
  }
  const unconfigured = await handlePortalRequest(new Request(url, { method: 'POST', headers: { origin } }), { ...deps, origin: undefined });
  assert.equal(unconfigured.status, 503);
  assert.equal(calls, 0);
});

test('Vercel uses the same normalized origin as account session exchange', async () => {
  const response = await handlePortalRequest(new Request(url, {
    method: 'POST', headers: { origin, 'Content-Type': 'application/json', 'Idempotency-Key': 'create-player-02' },
    body: JSON.stringify({ displayName: 'Local Origin Test', age: 10 }),
  }), { ...dependencies(), origin: `${origin}/` });
  assert.equal(response.status, 201);
});

test('Vercel fails closed without storage and does not expose unexpected errors', async () => {
  const response = await handlePortalRequest(new Request(url), { ...dependencies(), environment: () => ({ TTG_OWNER_EMAIL: owner.email }) });
  assert.equal(response.status, 503);
  const broken = await handlePortalRequest(new Request(url), { ...dependencies(), identify: async () => { throw new Error('secret-provider-detail'); } });
  assert.equal(broken.status, 500);
  assert.doesNotMatch(await broken.text(), /secret-provider-detail/);
});

test('self-registered trainers can create only their own roster and cannot grant media consent or read another trainer', async () => {
  const env = makeEnv();
  const registered = { id: 'new-trainer', email: 'new-trainer@example.com', trainer: true };
  const create = await handlePortalRequest(new Request(url, {
    method: 'POST', headers: { origin, 'Content-Type': 'application/json', 'Idempotency-Key': 'self-signup-player' },
    body: JSON.stringify({ displayName: 'Own roster player', age: 11 }),
  }), dependencies(env, registered));
  assert.equal(create.status, 201);
  const { player } = await create.json();
  assert.deepEqual((await (await handlePortalRequest(new Request(url), dependencies(env, registered))).json()).players.map((p: { id: string }) => p.id), [player.id]);
  const stranger = { id: 'other-trainer', email: 'other-trainer@example.com', trainer: true };
  const foreign = await handlePortalRequest(new Request(`${url}${player.id}/training`), dependencies(env, stranger));
  assert.equal(foreign.status, 404);
  const updateConsent = await handlePortalRequest(new Request(`${url}${player.id}`, {
    method: 'PATCH', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ mediaConsent: true }),
  }), dependencies(env, registered));
  assert.equal(updateConsent.status, 403);
});


test('production portal never seeds demo players into an empty trainer roster', async () => {
  const env = makeEnv();
  const deps = dependencies(env);
  const seed = await handlePortalRequest(new Request(`${url}demo-roster/`, {
    method: 'POST', headers: { origin },
  }), deps);
  assert.equal(seed.status, 404);
  const roster = await handlePortalRequest(new Request(url), deps);
  assert.deepEqual((await roster.json()).players, []);
});

test('parent requests never reach trainer storage even with an old configured trainer email', async () => {
  for (const method of ['GET', 'POST', 'PATCH', 'DELETE']) {
    const response = await handlePortalRequest(new Request(url, { method, headers: { origin } }), {
      origin, identify: async () => ({ id: 'parent', email: owner.email, trainer: false }),
      environment: () => assert.fail('Parent requests must stop before trainer storage or allowlists.'),
    });
    assert.equal(response.status, 403);
  }
});
