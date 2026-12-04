import test from 'node:test';
import assert from 'node:assert/strict';
import { IdentityPoolClient, type IdentityPoolClientOptions } from 'google-auth-library';
import { keylessCredential } from '../src/server/firebase-credential.ts';

const env = {
  GCP_AUDIENCE: 'https://iam.googleapis.com/projects/1077518566095/locations/global/workloadIdentityPools/vercel/providers/vercel',
  FIREBASE_CLIENT_EMAIL: 'ttg-vercel@apt-impact-515818-d3.iam.gserviceaccount.com',
};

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
  assert.equal(config!.audience, env.GCP_AUDIENCE);
  assert.equal(config!.token_url, 'https://sts.googleapis.com/v1/token');
  assert.equal(config!.service_account_impersonation_url, `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${env.FIREBASE_CLIENT_EMAIL}:generateAccessToken`);
  assert.deepEqual(config!.scopes, ['https://www.googleapis.com/auth/cloud-platform']);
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
