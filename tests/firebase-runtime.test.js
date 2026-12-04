import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

test('Firebase Admin and JWKS verify keys without require(ESM) support', () => {
  const script = `
    const assert = require('node:assert/strict');
    const { generateKeyPairSync } = require('node:crypto');
    const { getAuth } = require('firebase-admin/auth');
    const jwks = require('jwks-rsa');
    const jwt = require('jsonwebtoken');
    assert.equal(typeof getAuth, 'function');
    (async () => {
      for (const [algorithm, type, options] of [
        ['RS256', 'rsa', { modulusLength: 2048 }],
        ['ES256', 'ec', { namedCurve: 'P-256' }],
      ]) {
        const { publicKey, privateKey } = generateKeyPairSync(type, options);
        const kid = 'local-runtime-test-' + algorithm;
        const key = { ...publicKey.export({ format: 'jwk' }), kid, alg: algorithm, use: 'sig' };
        const client = jwks({
          jwksUri: 'https://keys.example.test/jwks',
          fetcher: async () => ({ keys: [key] }),
          cache: false,
        });
        const signingKey = await client.getSigningKey(kid);
        const pem = signingKey.getPublicKey();
        const payload = { sub: 'fictional-user', aud: 'local-runtime-test', iss: 'local-runtime-test' };
        const token = jwt.sign(payload, privateKey, { algorithm, keyid: kid, expiresIn: 60 });
        const verified = jwt.verify(token, pem, { algorithms: [algorithm], audience: payload.aud, issuer: payload.iss });
        assert.equal(verified.sub, payload.sub);
        const foreign = generateKeyPairSync(type, options);
        const forged = jwt.sign(payload, foreign.privateKey, { algorithm, keyid: kid, expiresIn: 60 });
        assert.throws(() => jwt.verify(forged, pem, { algorithms: [algorithm] }), /invalid signature/);
        const expired = jwt.sign(payload, privateKey, { algorithm, keyid: kid, expiresIn: -60 });
        assert.throws(() => jwt.verify(expired, pem, { algorithms: [algorithm] }), /jwt expired/);
        await assert.rejects(client.getSigningKey('unknown-key'));
      }
    })().catch((error) => { console.error(error); process.exitCode = 1; });
  `;
  const result = spawnSync(process.execPath, ['--no-experimental-require-module', '-e', script], {
    cwd: process.cwd(), encoding: 'utf8', env: { NODE_ENV: 'production' }, timeout: 15000,
  });
  assert.equal(result.status, 0, result.stderr || result.error?.message || 'Firebase runtime failed');
});
