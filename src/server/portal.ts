import 'server-only';
import { requireIdentity } from './firebase-auth';
import { createD1Database, createR2Bucket } from './cloudflare-storage';
import { handlePortalRequest } from './portal-handler';

function environment() {
  const { CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_DATABASE_ID, CLOUDFLARE_D1_API_TOKEN,
    R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
  return {
    TTG_OWNER_EMAIL: process.env.TTG_OWNER_EMAIL,
    TTG_TRAINER_EMAILS: process.env.TTG_TRAINER_EMAILS,
    DB: CLOUDFLARE_ACCOUNT_ID && CLOUDFLARE_D1_DATABASE_ID && CLOUDFLARE_D1_API_TOKEN
      ? createD1Database({ accountId: CLOUDFLARE_ACCOUNT_ID, databaseId: CLOUDFLARE_D1_DATABASE_ID, apiToken: CLOUDFLARE_D1_API_TOKEN }) : undefined,
    BUCKET: R2_ACCOUNT_ID && R2_BUCKET && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY
      ? createR2Bucket({ accountId: R2_ACCOUNT_ID, bucket: R2_BUCKET, accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY }) : undefined,
  };
}

export function portalRequest(request: Request) {
  return handlePortalRequest(request, { identify: requireIdentity, environment, origin: process.env.APP_ORIGIN });
}
