import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { firebaseHttpDiagnostic } from '../src/server/firebase-http-diagnostic.ts';

const require = createRequire(import.meta.url);
const { FirebaseAuthError } = require(join(dirname(require.resolve('firebase-admin/auth')), 'error.js'));

test('Firebase SDK internal errors preserve useful upstream categories without disclosing raw server details', () => {
  const secret = 'PRIVATE_ACCOUNT_TOKEN_AND_PROVIDER_MESSAGE';
  const data = { error: { code: 403, status: 'PERMISSION_DENIED', message: secret,
    details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'SERVICE_DISABLED',
      metadata: { service: 'identitytoolkit.googleapis.com', consumer: 'projects/1077518566095', private: secret } }],
  } };
  // The request handler reads error.message as the backend code. Google's
  // descriptive messages are not Firebase codes and become internal-error.
  const failure = FirebaseAuthError.fromServerError(data.error.message, undefined, { response: {
    status: 403, data, headers: { authorization: secret }, text: JSON.stringify(data), isJson: () => true,
  } });
  assert.equal(failure.code, 'auth/internal-error');
  const diagnostic = firebaseHttpDiagnostic(failure);
  assert.deepEqual(diagnostic, { backend: { httpStatus: 403, status: 'PERMISSION_DENIED', reasons: ['SERVICE_DISABLED'], service: 'identitytoolkit.googleapis.com', consumerProject: 'identity-service-project' } });
  assert.ok(!JSON.stringify(diagnostic).includes(secret));
});

test('Firebase diagnostics reject unexpected fields, malformed responses and unrecognized provider messages', () => {
  const secret = 'PRIVATE_UNRECOGNIZED_VALUE';
  assert.deepEqual(firebaseHttpDiagnostic(new Error(secret)), {});
  assert.deepEqual(firebaseHttpDiagnostic({ httpResponse: { status: 9999, data: secret } }), {});
  assert.deepEqual(firebaseHttpDiagnostic({ httpResponse: { status: 502, data: secret } }), { backend: { httpStatus: 502, status: 'unknown', reasons: [] } });
  const result = firebaseHttpDiagnostic({ httpResponse: { status: 403, data: { error: {
    status: secret, message: secret, errors: [{ reason: 'insufficientPermissions' }, { reason: secret }],
    details: [{ reason: 'IAM_PERMISSION_DENIED', metadata: { service: secret, consumer: secret } }],
  } } } });
  assert.deepEqual(result, { backend: { httpStatus: 403, status: 'unknown', reasons: ['IAM_PERMISSION_DENIED', 'insufficientPermissions'], consumerProject: 'other' } });
  assert.ok(!JSON.stringify(result).includes(secret));
});
