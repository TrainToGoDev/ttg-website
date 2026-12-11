import type { Auth, DecodedIdToken } from 'firebase-admin/auth';
import { accountAccess } from './account-access';
import { firebaseHttpDiagnostic } from './firebase-http-diagnostic';

export const sessionCookieName = 'ttg_session';
export const sessionDuration = 5 * 24 * 60 * 60 * 1000;
type AuthProvider = () => Pick<Auth, 'verifyIdToken' | 'createSessionCookie' | 'verifySessionCookie' | 'revokeRefreshTokens' | 'getUser' | 'setCustomUserClaims'>;
type Environment = Record<string, string | undefined>;

export class AuthError extends Error {
  constructor(public status: number, message: string, public reason?: 'account-service-permission' | 'account-service-credentials' | 'account-service-unavailable') { super(message); }
}

export function sessionCookie(request: Request): string {
  const cookies = (request.headers.get('cookie') ?? '').split(';').map((part) => part.trim());
  const value = cookies.find((part) => part.startsWith(`${sessionCookieName}=`))?.slice(sessionCookieName.length + 1);
  if (!value || value.length > 16384) throw new AuthError(401, 'Sign in to continue.');
  return value;
}

export function requireOrigin(request: Request, env: Environment = process.env): void {
  const configured = env.APP_ORIGIN || (env.NODE_ENV !== 'production' ? 'http://127.0.0.1:3000' : '');
  let origin;
  try {
    const url = new URL(configured);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error();
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !loopback) throw new Error();
    origin = url.origin;
  } catch { throw new AuthError(503, 'Account service origin is not configured.'); }
  if (request.headers.get('origin') !== origin || new URL(request.url).origin !== origin) {
    throw new AuthError(403, 'Use the TTG website to change your account session.');
  }
}

function verifiedIdentity(token: DecodedIdToken) {
  const email = token.email?.trim().toLowerCase();
  if (!token.email_verified || !email) throw new AuthError(403, 'Verify your email before continuing.');
  return { id: token.uid, email };
}

function verificationFailure(error: unknown, operation: 'verify-id-token' | 'verify-session-cookie'): AuthError {
  const supplied = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  const code = typeof supplied === 'string' && /^(auth|app)\/[a-z0-9-]{1,80}$/.test(supplied) ? supplied : 'unknown';
  if (['auth/id-token-expired', 'auth/id-token-revoked', 'auth/session-cookie-expired', 'auth/session-cookie-revoked'].includes(code)) {
    return new AuthError(401, 'Your sign-in is no longer valid. Sign in again.');
  }
  if (['auth/argument-error', 'auth/invalid-argument', 'auth/invalid-id-token', 'auth/invalid-session-cookie'].includes(code)) {
    return new AuthError(401, 'Your sign-in could not be verified. Sign in again.');
  }
  if (code === 'auth/user-disabled' || code === 'auth/user-not-found') {
    return new AuthError(403, 'This TTG account is unavailable. Contact TTG for help.');
  }
  // Log only a fixed operation and a validated SDK code: never the token,
  // email, raw provider message, request headers or credential response.
  console.error('TTG account verification failed', { operation, code, ...firebaseHttpDiagnostic(error) });
  if (code === 'auth/insufficient-permission') {
    return new AuthError(503, 'TTG’s account service does not have access to complete sign-in. Contact TTG for help.', 'account-service-permission');
  }
  if (code === 'auth/invalid-credential' || code === 'app/invalid-credential') {
    return new AuthError(503, 'TTG’s account service cannot connect. Contact TTG for help.', 'account-service-credentials');
  }
  return new AuthError(503, 'TTG’s account service is unavailable. Please try again later.', 'account-service-unavailable');
}

export async function requireSessionIdentity(request: Request, authProvider: AuthProvider) {
  const cookie = sessionCookie(request);
  const auth = authProvider();
  let decoded;
  try { decoded = await auth.verifySessionCookie(cookie, true); }
  catch (error) { throw verificationFailure(error, 'verify-session-cookie'); }
  return verifiedIdentity(decoded);
}

async function readIdToken(request: Request): Promise<string> {
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') throw new AuthError(415, 'Send an application/json request.');
  const reader = request.body?.getReader();
  if (!reader) throw new AuthError(400, 'A sign-in token is required.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 20000) { void reader.cancel().catch(() => {}); throw new AuthError(413, 'The sign-in request is too large.'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new AuthError(400, 'Send a valid sign-in request.'); }
  if (!body || Array.isArray(body) || Object.keys(body).length !== 1 || typeof body.idToken !== 'string' || !body.idToken.length || body.idToken.length > 16384) {
    throw new AuthError(400, 'A sign-in token is required.');
  }
  return body.idToken;
}

function cookieHeader(value: string, env: Environment, expires = sessionDuration / 1000) {
  return `${sessionCookieName}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${expires}${env.NODE_ENV === 'production' ? '; Secure' : ''}`;
}

export async function establishSession(request: Request, authProvider: AuthProvider, env: Environment = process.env, now = Date.now()) {
  requireOrigin(request, env);
  const idToken = await readIdToken(request);
  const auth = authProvider();
  let token;
  try { token = await auth.verifyIdToken(idToken, true); }
  catch (error) { throw verificationFailure(error, 'verify-id-token'); }
  const identity = verifiedIdentity(token);
  const age = Math.floor(now / 1000) - token.auth_time;
  if (!Number.isSafeInteger(token.auth_time) || age > 300 || age < -60) throw new AuthError(401, 'Sign in again before opening the portal.');
  let cookie;
  try { cookie = await auth.createSessionCookie(idToken, { expiresIn: sessionDuration }); }
  catch { throw new AuthError(503, 'Your account session could not be saved. Try again.'); }
  return Response.json({ identity }, { headers: { 'Set-Cookie': cookieHeader(cookie, env), 'Cache-Control': 'private, no-store' } });
}

export async function endSession(request: Request, authProvider: AuthProvider, env: Environment = process.env) {
  requireOrigin(request, env);
  let cookie;
  try { cookie = sessionCookie(request); } catch { /* An already signed-out browser still clears its cookie. */ }
  if (cookie) {
    let auth;
    try { auth = authProvider(); }
    catch { return Response.json({ error: { message: 'Your browser is signed out, but other sessions could not be revoked. Try again.' } }, { status: 503, headers: { 'Set-Cookie': cookieHeader('', env, 0), 'Cache-Control': 'private, no-store' } }); }
    let token;
    try { token = await auth.verifySessionCookie(cookie, true); } catch { /* Expired sessions need only local removal. */ }
    if (token) {
      try { await auth.revokeRefreshTokens(token.uid); }
      catch { return Response.json({ error: { message: 'Your browser is signed out, but other sessions could not be revoked. Try again.' } }, { status: 503, headers: { 'Set-Cookie': cookieHeader('', env, 0), 'Cache-Control': 'private, no-store' } }); }
    }
  }
  return Response.json({ signedOut: true }, { headers: { 'Set-Cookie': cookieHeader('', env, 0), 'Cache-Control': 'private, no-store' } });
}

export function authErrorResponse(error: unknown): Response {
  return Response.json({ error: { message: error instanceof AuthError ? error.message : 'The account service could not be reached. Try again.', ...(error instanceof AuthError && error.reason ? { code: error.reason } : {}) } }, {
    status: error instanceof AuthError ? error.status : 503,
    headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

async function enrollAccount(request: Request, authProvider: AuthProvider, accountType: 'parent' | 'trainer', env: Environment) {
  requireOrigin(request, env);
  // HTTP adapters can provide a stream for a POST with zero bytes.
  // Permit the empty request while rejecting any caller-supplied fields.
  const reader = request.body?.getReader();
  if (reader) {
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value.byteLength) {
          void reader.cancel().catch(() => {});
          throw new AuthError(400, 'No account fields are accepted.');
        }
      }
    } finally { reader.releaseLock(); }
  }
  const identity = await requireSessionIdentity(request, authProvider);
  const auth = authProvider();
  const user = await auth.getUser(identity.id);
  const claims = user.customClaims ?? {};
  const currentType = claims.ttgAccountType === 'parent' ? 'parent'
    : claims.ttgAccountType === 'trainer' || accountAccess(identity.email, claims, env).trainer ? 'trainer' : undefined;
  if (currentType && currentType !== accountType) {
    throw new AuthError(403, `This is a ${currentType} account. Sign in as ${currentType === 'parent' ? 'Parent' : 'Trainer'}.`);
  }
  if (claims.ttgAccountType !== accountType || claims.ttgTrainer !== (accountType === 'trainer')) {
    await auth.setCustomUserClaims(identity.id, { ...claims, ttgAccountType: accountType, ttgTrainer: accountType === 'trainer' });
  }
  return Response.json({ trainer: accountType === 'trainer' }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export function enrollTrainer(request: Request, authProvider: AuthProvider, env: Environment = process.env) {
  return enrollAccount(request, authProvider, 'trainer', env);
}

export function enrollParent(request: Request, authProvider: AuthProvider, env: Environment = process.env) {
  return enrollAccount(request, authProvider, 'parent', env);
}
