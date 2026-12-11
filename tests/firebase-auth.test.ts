import assert from 'node:assert/strict';
import test from 'node:test';
import type { Auth, DecodedIdToken } from 'firebase-admin/auth';
import { AuthError, authErrorResponse, endSession, enrollParent, enrollTrainer, establishSession, requireOrigin, requireSessionIdentity, sessionDuration } from '../src/server/firebase-auth-core.ts';
import { accountAccess } from '../src/server/account-access.ts';
import { selectedPortalPath, safeReturnPath } from '../src/client/auth-path.ts';
import { clearServerSession, exchangeServerSession } from '../src/client/account-session.ts';

const env = { APP_ORIGIN: 'https://ttg.example', NODE_ENV: 'production' };
const now = 1800000000000;
function request(method = 'POST', body: unknown = { idToken: 'signed-token' }, origin = env.APP_ORIGIN) {
  return new Request(`${env.APP_ORIGIN}/api/auth/session`, {
    method, headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: 'ttg_session=signed-cookie' },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  });
}
function fakeAuth(changes: Partial<Auth> = {}) {
  const calls: string[] = [];
  const token = { uid: 'firebase-user', email: ' Parent@Example.com ', email_verified: true, auth_time: now / 1000 - 10 } as DecodedIdToken;
  const auth = {
    verifyIdToken: async (value: string, revoked: boolean) => { assert.equal(value, 'signed-token'); assert.equal(revoked, true); calls.push('verify-id'); return token; },
    createSessionCookie: async (_value: string, options: { expiresIn: number }) => { assert.equal(options.expiresIn, sessionDuration); calls.push('create'); return 'signed-cookie'; },
    verifySessionCookie: async (value: string, revoked: boolean) => { assert.equal(value, 'signed-cookie'); assert.equal(revoked, true); calls.push('verify-cookie'); return token; },
    revokeRefreshTokens: async (uid: string) => { assert.equal(uid, 'firebase-user'); calls.push('revoke'); },
    ...changes,
  } as unknown as Auth;
  return { provider: () => auth, calls, token };
}

test('creates a verified recent Firebase session with protected five-day cookie', async () => {
  const { provider, calls } = fakeAuth();
  const response = await establishSession(request(), provider, env, now);
  assert.deepEqual(await response.json(), { identity: { id: 'firebase-user', email: 'parent@example.com' } });
  assert.deepEqual(calls, ['verify-id', 'create']);
  const cookie = response.headers.get('set-cookie')!;
  for (const expected of ['HttpOnly', 'SameSite=Lax', 'Path=/', 'Max-Age=432000', 'Secure']) assert.ok(cookie.includes(expected));
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
});

test('rejects forged identity headers without a verified cookie', async () => {
  const { provider, calls } = fakeAuth();
  const forged = new Request('https://ttg.example/api/auth/session', { headers: { 'oai-authenticated-user-id': 'owner', 'oai-authenticated-user-email': 'owner@example.com', Authorization: 'Bearer forged' } });
  await assert.rejects(requireSessionIdentity(forged, provider), (error: unknown) => error instanceof AuthError && error.status === 401);
  assert.deepEqual(calls, []);
});

test('requires valid non-revoked cookie and verified email', async () => {
  const { provider, calls } = fakeAuth();
  assert.deepEqual(await requireSessionIdentity(request('GET'), provider), { id: 'firebase-user', email: 'parent@example.com' });
  assert.deepEqual(calls, ['verify-cookie']);
  const invalid = fakeAuth({ verifySessionCookie: async () => { throw Object.assign(new Error('revoked'), { code: 'auth/session-cookie-revoked' }); } });
  await assert.rejects(requireSessionIdentity(request('GET'), invalid.provider), { status: 401 });
  const unverified = fakeAuth(); unverified.token.email_verified = false;
  await assert.rejects(requireSessionIdentity(request('GET'), unverified.provider), { status: 403 });
});

test('rejects cross-origin, missing origin, mismatched host and missing production origin before authentication', async () => {
  const { provider, calls } = fakeAuth();
  for (const origin of ['https://attacker.example', 'null', '']) {
    await assert.rejects(establishSession(request('POST', { idToken: 'signed-token' }, origin), provider, env, now), { status: 403 });
  }
  assert.throws(() => requireOrigin(new Request('https://other.example/api/auth/session', { headers: { origin: env.APP_ORIGIN } }), env), { status: 403 });
  assert.throws(() => requireOrigin(request(), { NODE_ENV: 'production' }), { status: 503 });
  assert.throws(() => requireOrigin(request(), { APP_ORIGIN: 'http://public.example', NODE_ENV: 'production' }), { status: 503 });
  assert.deepEqual(calls, []);
});

test('refuses expired, unverified, stale and future ID tokens without creating a session', async () => {
  const invalid = fakeAuth({ verifyIdToken: async () => { throw Object.assign(new Error('expired'), { code: 'auth/id-token-expired' }); } });
  await assert.rejects(establishSession(request(), invalid.provider, env, now), { status: 401 });
  for (const age of [301, -61]) {
    const candidate = fakeAuth(); candidate.token.auth_time = now / 1000 - age;
    await assert.rejects(establishSession(request(), candidate.provider, env, now), { status: 401 });
    assert.deepEqual(candidate.calls, ['verify-id']);
  }
  const unverified = fakeAuth(); unverified.token.email_verified = false;
  await assert.rejects(establishSession(request(), unverified.provider, env, now), { status: 403 });
});

test('rejects malformed, oversized and role-bearing session exchange input', async () => {
  const { provider, calls } = fakeAuth();
  for (const body of [{ idToken: 'signed-token', role: 'trainer' }, { idToken: '' }, [], null]) {
    await assert.rejects(establishSession(request('POST', body), provider, env, now), { status: 400 });
  }
  await assert.rejects(establishSession(request('POST', { idToken: 'x'.repeat(21000) }), provider, env, now), { status: 413 });
  const malformed = new Request(`${env.APP_ORIGIN}/api/auth/session`, { method: 'POST', headers: { Origin: env.APP_ORIGIN, 'Content-Type': 'application/json' }, body: '{' });
  await assert.rejects(establishSession(malformed, provider, env, now), { status: 400 });
  assert.deepEqual(calls, []);
});

test('sign-out verifies cookie before revocation and clears the protected cookie', async () => {
  const { provider, calls } = fakeAuth();
  const response = await endSession(request('DELETE'), provider, env);
  assert.equal(response.status, 200);
  assert.deepEqual(calls, ['verify-cookie', 'revoke']);
  assert.match(response.headers.get('set-cookie')!, /ttg_session=;.*Max-Age=0.*Secure/);
  const noCookie = new Request(`${env.APP_ORIGIN}/api/auth/session`, { method: 'DELETE', headers: { Origin: env.APP_ORIGIN } });
  assert.equal((await endSession(noCookie, () => { throw new Error('must not initialize auth'); }, env)).status, 200);
  await assert.rejects(endSession(request('DELETE', undefined, 'https://attacker.example'), provider, env), { status: 403 });
});

test('clears the cookie and reports a failed server revocation without claiming complete sign-out', async () => {
  const failedRevoke = fakeAuth({ revokeRefreshTokens: async () => { throw new Error('unavailable'); } });
  for (const provider of [failedRevoke.provider, () => { throw new AuthError(503, 'not configured'); }]) {
    const response = await endSession(request('DELETE'), provider, env);
    assert.equal(response.status, 503);
    assert.match(response.headers.get('set-cookie')!, /Max-Age=0/);
    assert.equal((await response.json()).signedOut, undefined);
  }
});

test('never exposes provider errors or accepts external return destinations', () => {
  assert.equal(authErrorResponse(new Error('private credentials')).status, 503);
  for (const path of ['https://attacker.example', '//attacker.example', '/\\attacker.example', '/admin', '/family/%0d%0aLocation:https://attacker.example']) assert.equal(safeReturnPath(path), '/family/');
  assert.equal(safeReturnPath('/trainer/?add-player=1#add-player'), '/trainer/?add-player=1#add-player');
  assert.equal(safeReturnPath('/family/players/12345678-1234-1234-1234-123456789abc/'), '/family/players/12345678-1234-1234-1234-123456789abc/');
});


test('account switching clears the existing server session and refuses to continue after failed sign-out', async () => {
  let calls = 0;
  await clearServerSession(async (path, options) => {
    assert.equal(path, '/api/auth/session');
    assert.deepEqual(options, { method: 'DELETE', cache: 'no-store' });
    calls++;
    return Response.json({ signedOut: true });
  });
  assert.equal(calls, 1);
  await assert.rejects(clearServerSession(async () => Response.json({ error: { message: 'Sign-out failed.' } }, { status: 503 })), /Sign-out failed/);
});

test('verified adults may enroll only their own account as trainer without receiving owner powers', async () => {
  const assigned: unknown[] = [];
  const existingClaims = { subscription: 'existing', ttgTrainer: false };
  const candidate = fakeAuth({
    getUser: async (id) => { assert.equal(id, 'firebase-user'); return { customClaims: existingClaims } as never; },
    setCustomUserClaims: async (id, claims) => { assigned.push({ id, claims }); },
  });
  const enrollment = new Request(`${env.APP_ORIGIN}/api/auth/trainer`, {
    method: 'POST', headers: { origin: env.APP_ORIGIN, Cookie: 'ttg_session=signed-cookie', 'oai-authenticated-user-id': 'other-user' },
  });
  const response = await enrollTrainer(enrollment, candidate.provider, env);
  assert.deepEqual(await response.json(), { trainer: true });
  assert.deepEqual(assigned, [{ id: 'firebase-user', claims: { subscription: 'existing', ttgTrainer: true, ttgAccountType: 'trainer' } }]);
  const accessEnv = { TTG_OWNER_EMAIL: 'owner@example.com' };
  assert.deepEqual(accountAccess('parent@example.com', { ttgTrainer: true }, accessEnv), { trainer: true, canRecordConsent: false });
  assert.deepEqual(accountAccess('owner@example.com', {}, accessEnv), { trainer: true, canRecordConsent: true });
  assert.deepEqual(accountAccess('parent@example.com', { ttgTrainer: 'true', owner: true }, accessEnv), { trainer: false, canRecordConsent: false });
  assert.deepEqual(accountAccess('', {}, { TTG_OWNER_EMAIL: '' }), { trainer: false, canRecordConsent: false });
});

test('trainer registration rejects unverified, unsigned, cross-origin and role-bearing requests', async () => {
  const candidate = fakeAuth({ getUser: async () => assert.fail('No account changes should be attempted.') });
  for (const options of [
    { origin: 'https://foreign.example', cookie: 'ttg_session=signed-cookie' },
    { origin: env.APP_ORIGIN, cookie: '' },
  ]) {
    const enrollment = new Request(`${env.APP_ORIGIN}/api/auth/trainer`, { method: 'POST', headers: { origin: options.origin, cookie: options.cookie } });
    await assert.rejects(enrollTrainer(enrollment, candidate.provider, env));
  }
  const withFields = request('POST', { uid: 'other-user', owner: true });
  await assert.rejects(enrollTrainer(withFields, candidate.provider, env), { status: 400 });
  candidate.token.email_verified = false;
  await assert.rejects(enrollTrainer(request('DELETE'), candidate.provider, env), { status: 403 });
});


test('trainer enrollment accepts an empty HTTP request stream without accepting account fields', async () => {
  const candidate = fakeAuth({
    getUser: async () => ({ customClaims: { ttgTrainer: true, ttgAccountType: 'trainer' } }) as never,
  });
  const empty = new Request(`${env.APP_ORIGIN}/api/auth/trainer/`, {
    method: 'POST', body: '', headers: { origin: env.APP_ORIGIN, cookie: 'ttg_session=signed-cookie' },
  });
  assert.ok(empty.body, 'HTTP adapters can supply a stream even for an empty request');
  const response = await enrollTrainer(empty, candidate.provider, env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { trainer: true });
});


test('account provider failures are service errors rather than expired sign-ins', async () => {
  for (const code of ['auth/invalid-credential', 'app/invalid-credential', 'auth/insufficient-permission', 'auth/internal-error', 'ETIMEDOUT']) {
    const failure = Object.assign(new Error('private-provider-detail'), { code });
    const candidate = fakeAuth({
      verifyIdToken: async () => { throw failure; },
      verifySessionCookie: async () => { throw failure; },
    });
    for (const action of [
      () => establishSession(request(), candidate.provider, env, now),
      () => requireSessionIdentity(request('GET'), candidate.provider),
    ]) {
      try { await action(); assert.fail('Provider failure must reject the request'); }
      catch (error) {
        const response = authErrorResponse(error);
        assert.equal(response.status, 503);
        assert.doesNotMatch(await response.text(), /expired|private-provider-detail/);
      }
    }
  }
});

test('invalid tokens require a new sign-in while disabled accounts remain denied', async () => {
  for (const [code, status] of [['auth/id-token-expired', 401], ['auth/id-token-revoked', 401], ['auth/argument-error', 401], ['auth/user-disabled', 403]]) {
    const candidate = fakeAuth({ verifyIdToken: async () => { throw Object.assign(new Error('private-detail'), { code }); } });
    await assert.rejects(establishSession(request(), candidate.provider, env, now), { status });
  }
});


test('expired session exchange restores sign-in while service failures preserve the Firebase account', async () => {
  let resets = 0;
  const recover = async () => { resets++; };
  await exchangeServerSession('signed-token', recover, async () => Response.json({ identity: { id: 'user' } }));
  assert.equal(resets, 0);
  await assert.rejects(exchangeServerSession('signed-token', recover, async () =>
    Response.json({ error: { message: 'Server unavailable.' } }, { status: 503 })), /Server unavailable/);
  assert.equal(resets, 0);
  await assert.rejects(exchangeServerSession('signed-token', recover, async (url, options) => {
    assert.equal(url, '/api/auth/session/');
    assert.equal(JSON.parse(String(options?.body)).idToken, 'signed-token');
    return Response.json({ error: { message: 'Sign in again.' } }, { status: 401 });
  }), /Sign in again/);
  assert.equal(resets, 1);
});

test('selected parent portal overrides trainer return links and existing trainer routing', () => {
  assert.equal(selectedPortalPath('/trainer/?add-player=1', 'parent'), '/family/');
  assert.equal(selectedPortalPath('/trainer/', 'parent'), '/family/');
  assert.equal(selectedPortalPath('/family/players/12345678-1234-1234-1234-123456789abc/', 'parent'), '/family/players/12345678-1234-1234-1234-123456789abc/');
  assert.equal(selectedPortalPath('/family/', 'trainer'), '/trainer/');
  assert.equal(selectedPortalPath('/trainer/?add-player=1#add-player', 'trainer'), '/trainer/?add-player=1#add-player');
  assert.equal(selectedPortalPath('https://attacker.example', 'parent'), '/family/');
});

test('parent enrollment persists parent role and cannot be upgraded by trainer sign-in', async () => {
  let claims: Record<string, unknown> = { subscription: 'existing' };
  const candidate = fakeAuth({ getUser: async () => ({ customClaims: claims }) as never,
    setCustomUserClaims: async (_id, value) => { claims = { ...value }; } });
  assert.equal((await enrollParent(request('DELETE'), candidate.provider, env)).status, 200);
  assert.deepEqual(claims, { subscription: 'existing', ttgAccountType: 'parent', ttgTrainer: false });
  await assert.rejects(enrollTrainer(request('DELETE'), candidate.provider, env), { status: 403 });
  assert.deepEqual(accountAccess('parent@example.com', { ...claims, ttgTrainer: true }, { TTG_TRAINER_EMAILS: 'parent@example.com' }), { trainer: false, canRecordConsent: false });
});

test('parent enrollment requires verified own session, same origin, and empty input', async () => {
  const candidate = fakeAuth({ getUser: async () => assert.fail('Invalid parent enrollment must not reach account writes.') });
  await assert.rejects(enrollParent(request('POST', { trainer: true }), candidate.provider, env), { status: 400 });
  await assert.rejects(enrollParent(request('DELETE', undefined, 'https://foreign.test'), candidate.provider, env), { status: 403 });
  candidate.token.email_verified = false;
  await assert.rejects(enrollParent(request('DELETE'), candidate.provider, env), { status: 403 });
});

test('sign-in cannot silently change an existing trainer account into a parent account', async () => {
  const candidate = fakeAuth({ getUser: async () => ({ customClaims: { ttgTrainer: true } }) as never,
    setCustomUserClaims: async () => assert.fail('Existing account roles must not be changed by sign-in selection.') });
  await assert.rejects(enrollParent(request('DELETE'), candidate.provider, env), { status: 403 });
});
