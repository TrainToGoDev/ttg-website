import { IdentityPoolClient, type IdentityPoolClientOptions } from 'google-auth-library';
import { getVercelOidcToken } from '@vercel/oidc';
import type { Credential } from 'firebase-admin/app';
import { AuthError } from './firebase-auth-core';

export function keylessCredential(
  env: Record<string, string | undefined> = process.env,
  dependencies: {
    createClient: (options: IdentityPoolClientOptions) => {
      credentials: IdentityPoolClient['credentials'];
      getAccessToken: () => Promise<{ token?: string | null }>;
    };
    getSubjectToken: typeof getVercelOidcToken;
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
  const client = dependencies.createClient({
    type: 'external_account',
    audience,
    subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
    token_url: 'https://sts.googleapis.com/v1/token',
    service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${email}:generateAccessToken`,
    scopes: ['https://www.googleapis.com/auth/cloud-platform'],
    subject_token_supplier: {
      getSubjectToken: () => dependencies.getSubjectToken({ audience }),
    },
  });
  return {
    async getAccessToken() {
      const { token } = await client.getAccessToken();
      const expires = Math.floor(((client.credentials.expiry_date ?? 0) - Date.now()) / 1000);
      if (!token || !Number.isFinite(expires) || expires <= 0) throw new AuthError(503, 'The account service could not obtain credentials.');
      return { access_token: token, expires_in: expires };
    },
  };
}
