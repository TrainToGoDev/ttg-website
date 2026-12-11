import test from 'node:test';
import assert from 'node:assert/strict';
import { gaxios, IdentityPoolClient, type IdentityPoolClientOptions } from 'google-auth-library';
import { keylessCredential } from '../src/server/firebase-credential.ts';

const env = {
  GCP_AUDIENCE: 'https://iam.googleapis.com/projects/1077518566095/locations/global/workloadIdentityPools/vercel/providers/vercel',
  FIREBASE_CLIENT_EMAIL: 'ttg-vercel@apt-impact-515818-d3.iam.gserviceaccount.com',
};

test('the Google SDK exchanges the resource audience before impersonating the service account', async (context) => {
  const requests: string[] = [];
  context.mock.method(gaxios.Gaxios.prototype, 'request', async (options: gaxios.GaxiosOptions) => {
    const url = String(options.url);
    requests.push(url);
    let data;
    if (url === 'https://sts.googleapis.com/v1/token') {
      assert.ok(options.data instanceof URLSearchParams);
      assert.equal(options.data.get('audience'), '//iam.googleapis.com/projects/1077518566095/locations/global/workloadIdentityPools/vercel/providers/vercel');
      assert.equal(options.data.get('subject_token'), 'fictional-vercel-jwt');
      assert.equal(options.data.get('subject_token_type'), 'urn:ietf:params:oauth:token-type:jwt');
      assert.equal(options.data.get('scope'), 'https://www.googleapis.com/auth/cloud-platform');
      assert.equal(new Headers(options.headers).get('authorization'), null);
      data = { access_token: 'fictional-federated-token', expires_in: 3600, token_type: 'Bearer' };
    } else {
      assert.equal(url, `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${env.FIREBASE_CLIENT_EMAIL}:generateAccessToken`);
      assert.equal(new Headers(options.headers).get('authorization'), 'Bearer fictional-federated-token');
      assert.ok(options.data && typeof options.data === 'object' && 'scope' in options.data);
      assert.deepEqual(options.data.scope, ['https://www.googleapis.com/auth/cloud-platform', 'https://www.googleapis.com/auth/userinfo.email']);
      data = { accessToken: 'fictional-service-token', expireTime: new Date(Date.now() + 3600000).toISOString() };
    }
    return { data, status: 200, statusText: 'OK', headers: new Headers(), config: options };
  });
  const credential = keylessCredential(env, {
    createClient: (options) => new IdentityPoolClient(options),
    getSubjectToken: async (options) => {
      assert.equal(options?.audience, env.GCP_AUDIENCE);
      return 'fictional-vercel-jwt';
    },
  });
  const result = await credential.getAccessToken();
  assert.equal(result.access_token, 'fictional-service-token');
  assert.ok(result.expires_in > 3500);
  assert.equal(requests.length, 2);
});

test('keyless Firebase uses fixed Google endpoints and retrieves a fresh Vercel subject token when Google refreshes', async () => {
  let calls = 0;
  let config: IdentityPoolClientOptions;
  const subjects: string[] = [];
  const credential = keylessCredential(env, {
    createClient: (options) => {
      config = options;
      const supplier = options.subject_token_supplier;
      assert.ok(supplier);
      const { transporter } = new IdentityPoolClient(options);
      const context = { audience: options.audience, subjectTokenType: options.subject_token_type, transporter };
      return {
        credentials: { expiry_date: Date.now() + 3600000 },
        getAccessToken: async () => {
          subjects.push(await supplier.getSubjectToken(context));
          return { token: 'google-access-token' };
        },
      };
    },
    getSubjectToken: async (options) => { assert.equal(options?.audience, env.GCP_AUDIENCE); return `subject-${++calls}`; },
  });
  const first = await credential.getAccessToken();
  assert.equal(first.access_token, 'google-access-token');
  assert.ok(first.expires_in > 3500 && first.expires_in <= 3600);
  await credential.getAccessToken();
  assert.deepEqual(subjects, ['subject-1', 'subject-2']);
  assert.equal(config!.audience, '//iam.googleapis.com/projects/1077518566095/locations/global/workloadIdentityPools/vercel/providers/vercel');
  assert.equal(config!.token_url, 'https://sts.googleapis.com/v1/token');
  assert.equal(config!.service_account_impersonation_url, `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${env.FIREBASE_CLIENT_EMAIL}:generateAccessToken`);
  assert.deepEqual(config!.scopes, ['https://www.googleapis.com/auth/cloud-platform', 'https://www.googleapis.com/auth/userinfo.email']);
});

test('keyless configuration rejects non-Google destinations and malformed identities before creating a client', () => {
  for (const changes of [
    { GCP_AUDIENCE: undefined },
    { GCP_AUDIENCE: env.GCP_AUDIENCE + '?redirect=attacker' },
    { GCP_AUDIENCE: env.GCP_AUDIENCE.replace('iam.googleapis.com', 'attacker.example') },
    { FIREBASE_CLIENT_EMAIL: 'user@example.com' },
    { FIREBASE_CLIENT_EMAIL: env.FIREBASE_CLIENT_EMAIL + '/evil' },
  ]) {
    assert.throws(() => keylessCredential({ ...env, ...changes }, {
      createClient: () => assert.fail('Invalid configuration must not reach Google.'),
      getSubjectToken: async () => assert.fail('Invalid configuration must not read a token.'),
    }), { status: 503 });
  }
});

test('keyless credentials reject absent and expired Google tokens', async () => {
  for (const expires of [undefined, Date.now() - 10000, NaN, Infinity]) {
    const credential = keylessCredential(env, {
      createClient: () => ({ credentials: { expiry_date: expires }, getAccessToken: async () => ({ token: 'token' }) }),
      getSubjectToken: async () => 'subject',
    });
    await assert.rejects(credential.getAccessToken(), { status: 503 });
  }
});

test('Google credential failures report safe categories without leaking request or response secrets', async () => {
  const secret = 'PRIVATE_TOKEN_OR_PROVIDER_DETAILS';
  const cases = [
    { url: 'https://sts.googleapis.com/v1/token', status: 400, error: 'invalid_target', description: secret,
      expected: { stage: 'token-exchange', status: 400, code: 'invalid_target', reason: 'provider-target-invalid' } },
    { url: 'https://sts.googleapis.com/v1/token', status: 400, error: 'invalid_grant', description: `The given credential is rejected by the attribute condition. ${secret}`,
      expected: { stage: 'token-exchange', status: 400, code: 'invalid_grant', reason: 'attribute-condition-rejected' } },
    { url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${secret}:generateAccessToken`, status: 403, error: { status: 'PERMISSION_DENIED', message: secret }, description: secret,
      expected: { stage: 'service-account-impersonation', status: 403, code: 'PERMISSION_DENIED', reason: 'unclassified' } },
    { url: `https://${secret}.example/`, status: 9999, error: secret, description: secret,
      expected: { stage: 'unknown', code: 'unknown', reason: 'unclassified' } },
  ];
  for (const scenario of cases) {
    const reports: unknown[] = [];
    const credential = keylessCredential(env, {
      createClient: () => ({
        credentials: {},
        getAccessToken: async () => { throw {
          message: secret,
          config: { url: scenario.url, headers: { Authorization: secret }, data: secret },
          response: { status: scenario.status, data: { error: scenario.error, error_description: scenario.description, access_token: secret } },
        }; },
      }),
      getSubjectToken: async () => secret,
      reportFailure: (diagnostic) => reports.push(diagnostic),
    });
    await assert.rejects(credential.getAccessToken(), (error: unknown) => {
      assert.equal((error as { status: number }).status, 503);
      assert.ok(!String(error).includes(secret));
      return true;
    });
    assert.deepEqual(reports, [scenario.expected]);
    assert.ok(!JSON.stringify(reports).includes(secret));
  }
});

test('failed token exchange identifies the runtime workload without logging the JWT or other claims', async () => {
  const expected = 'owner:we-train-2-go:project:project-gx62t:environment:production';
  const privateValue = 'PRIVATE_SIGNED_TOKEN_AND_EMAIL';
  for (const scenario of [
    { subject: expected, provider: env.GCP_AUDIENCE, reported: expected, subjectMatches: true, providerMatches: true },
    { subject: expected.replace(':production', ':preview'), provider: env.GCP_AUDIENCE, reported: expected.replace(':production', ':preview'), subjectMatches: false, providerMatches: true },
    { subject: expected, provider: env.GCP_AUDIENCE.replace('/providers/vercel', '/providers/another-provider'), reported: expected, subjectMatches: true, providerMatches: false },
    { subject: privateValue, provider: env.GCP_AUDIENCE, reported: 'unrecognized-subject', subjectMatches: false, providerMatches: true },
  ]) {
    const jwt = `header.${Buffer.from(JSON.stringify({ sub: scenario.subject, email: privateValue, private: privateValue })).toString('base64url')}.signature`;
    const reports: unknown[] = [];
    const credential = keylessCredential({ ...env, GCP_AUDIENCE: scenario.provider }, {
      createClient: (options) => ({
        credentials: {},
        async getAccessToken() {
          const supplier = options.subject_token_supplier!;
          const { transporter } = new IdentityPoolClient(options);
          assert.equal(await supplier.getSubjectToken({ audience: options.audience, subjectTokenType: options.subject_token_type, transporter }), jwt);
          throw { response: { status: 400, data: { error: 'unauthorized_client', error_description: 'The given credential is rejected by the attribute condition.' } } };
        },
      }),
      getSubjectToken: async () => jwt,
      reportFailure: (diagnostic) => reports.push(diagnostic),
    });
    await assert.rejects(credential.getAccessToken(), { status: 503 });
    assert.deepEqual(reports, [{ stage: 'unknown', status: 400, code: 'unauthorized_client', reason: 'attribute-condition-rejected',
      workload: { subject: scenario.reported, subjectMatchesExpected: scenario.subjectMatches, providerMatchesExpected: scenario.providerMatches } }]);
    assert.ok(!JSON.stringify(reports).includes(privateValue));
    assert.ok(!JSON.stringify(reports).includes(jwt));
  }
});
