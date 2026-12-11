import { IdentityPoolClient, type IdentityPoolClientOptions } from 'google-auth-library';
import { getVercelOidcToken } from '@vercel/oidc';
import type { Credential } from 'firebase-admin/app';
import { AuthError } from './firebase-auth-core';

type CredentialDiagnostic = {
  stage: 'token-exchange' | 'service-account-impersonation' | 'unknown';
  status?: number;
  code: string;
  reason: 'attribute-condition-rejected' | 'provider-target-invalid' | 'issuer-mismatch' | 'unclassified';
  workload?: { subject: string; subjectMatchesExpected: boolean; providerMatchesExpected: boolean };
};

const expectedSubject = 'owner:we-train-2-go:project:project-gx62t:environment:production';
const expectedProvider = 'https://iam.googleapis.com/projects/1077518566095/locations/global/workloadIdentityPools/vercel/providers/vercel';

// Decode only a bounded public workload label for diagnostics. This is not
// token verification and must never be used to make an access decision.
function diagnosticSubject(token: string): string {
  try {
    if (token.length > 16384) return 'unrecognized-subject';
    const parts = token.split('.');
    if (parts.length !== 3 || !/^[A-Za-z0-9_-]{1,8192}$/.test(parts[1])) return 'unrecognized-subject';
    const subject: unknown = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))?.sub;
    return typeof subject === 'string' && /^owner:[A-Za-z0-9_-]{1,100}:project:[A-Za-z0-9_-]{1,100}:environment:[A-Za-z0-9_-]{1,100}$/.test(subject)
      ? subject : 'unrecognized-subject';
  } catch { return 'unrecognized-subject'; }
}

// Google errors can contain request headers and JWTs. Only report fixed categories.
function credentialDiagnostic(error: unknown): CredentialDiagnostic {
  const failure = error as { config?: { url?: unknown }; response?: { status?: unknown; config?: { url?: unknown }; data?: { error?: unknown; error_description?: unknown } } } | null;
  const response = failure?.response;
  const url = response?.config?.url ?? failure?.config?.url;
  let stage: CredentialDiagnostic['stage'] = 'unknown';
  try {
    const host = new URL(typeof url === 'string' ? url : '').hostname;
    if (host === 'sts.googleapis.com') stage = 'token-exchange';
    if (host === 'iamcredentials.googleapis.com') stage = 'service-account-impersonation';
  } catch { /* A non-HTTP failure has no endpoint. */ }
  const providerError = response?.data?.error;
  const code = typeof providerError === 'string' ? providerError
    : (providerError as { status?: unknown } | null)?.status;
  const allowedCodes = ['invalid_target', 'invalid_grant', 'invalid_request', 'unauthorized_client', 'invalid_scope', 'PERMISSION_DENIED', 'NOT_FOUND', 'UNAUTHENTICATED', 'INVALID_ARGUMENT'];
  const description = typeof response?.data?.error_description === 'string' ? response.data.error_description : '';
  let reason: CredentialDiagnostic['reason'] = 'unclassified';
  if (/rejected by the attribute condition/i.test(description)) reason = 'attribute-condition-rejected';
  else if (code === 'invalid_target') reason = 'provider-target-invalid';
  else if (/issuer.*(?:does not match|mismatch)|(?:does not match|mismatch).*issuer/i.test(description)) reason = 'issuer-mismatch';
  return {
    stage,
    ...(typeof response?.status === 'number' && Number.isInteger(response.status) && response.status >= 100 && response.status <= 599 ? { status: response.status } : {}),
    code: typeof code === 'string' && allowedCodes.includes(code) ? code : 'unknown',
    reason,
  };
}

export function keylessCredential(
  env: Record<string, string | undefined> = process.env,
  dependencies: {
    createClient: (options: IdentityPoolClientOptions) => {
      credentials: IdentityPoolClient['credentials'];
      getAccessToken: () => Promise<{ token?: string | null }>;
    };
    getSubjectToken: typeof getVercelOidcToken;
    reportFailure?: (diagnostic: CredentialDiagnostic) => void;
  } = {
    createClient: (options) => new IdentityPoolClient(options),
    getSubjectToken: getVercelOidcToken,
  },
): Credential {
  const audience = env.GCP_AUDIENCE;
  const email = env.FIREBASE_CLIENT_EMAIL;
  if (!audience || !/^https:\/\/iam\.googleapis\.com\/projects\/\d+\/locations\/global\/workloadIdentityPools\/[a-z0-9-]+\/providers\/[a-z0-9-]+$/.test(audience)
    || !email || !/^[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(email)) {
    throw new AuthError(503, 'Keyless account credentials are not configured.');
  }
  let workload: CredentialDiagnostic['workload'];
  const client = dependencies.createClient({
    type: 'external_account',
    // Google's STS audience is a resource name, while the Vercel JWT's aud
    // remains the HTTPS provider URL. STS rejects the HTTPS form with 400.
    audience: audience.slice('https:'.length),
    subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
    token_url: 'https://sts.googleapis.com/v1/token',
    service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${email}:generateAccessToken`,
    // Firebase Authentication also needs the service account's email scope.
    // cloud-platform alone can yield INSUFFICIENT_PERMISSION despite IAM grants.
    scopes: ['https://www.googleapis.com/auth/cloud-platform', 'https://www.googleapis.com/auth/userinfo.email'],
    subject_token_supplier: {
      async getSubjectToken() {
        workload = undefined;
        const token = await dependencies.getSubjectToken({ audience });
        const subject = diagnosticSubject(token);
        workload = { subject, subjectMatchesExpected: subject === expectedSubject, providerMatchesExpected: audience === expectedProvider };
        return token;
      },
    },
  });
  return {
    async getAccessToken() {
      let token: string | null | undefined;
      try {
        ({ token } = await client.getAccessToken());
      } catch (error) {
        const diagnostic = { ...credentialDiagnostic(error), ...(workload ? { workload } : {}) };
        if (dependencies.reportFailure) dependencies.reportFailure(diagnostic);
        else console.error('TTG Google credential exchange failed', diagnostic);
        throw new AuthError(503, 'The account service could not connect to Google. Please try again later.', 'account-service-credentials');
      }
      const expires = Math.floor(((client.credentials.expiry_date ?? 0) - Date.now()) / 1000);
      if (!token || !Number.isFinite(expires) || expires <= 0) throw new AuthError(503, 'The account service could not obtain credentials.');
      return { access_token: token, expires_in: expires };
    },
  };
}
