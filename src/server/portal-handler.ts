import { handleTrainerApi } from '../../worker/trainer-api.js';
import { handleFamilyApi } from '../../worker/family-api.js';
import { json } from '../../worker/private-request.js';
import { developmentCatalog, retiredShootingDrills, tiers } from '../domain/catalog';
import { AuthError, requireOrigin } from './firebase-auth-core';

type Identity = { id: string; email: string; trainer?: boolean };
type PortalDependencies = {
  identify: (request: Request) => Promise<Identity>;
  environment: () => Record<string, unknown>;
  origin: string | undefined;
};

const catalog = {
  drills: developmentCatalog.challenges,
  retiredDrills: retiredShootingDrills,
  tiers,
};

export async function handlePortalRequest(request: Request, dependencies: PortalDependencies): Promise<Response> {
  try {
    const url = new URL(request.url);
    url.pathname = url.pathname.replace(/\/+$/, '');
    const trainer = url.pathname.startsWith('/api/trainer/');
    if (!trainer && !url.pathname.startsWith('/api/family/')) return json({ error: { message: 'Page unavailable.' } }, 404);

    if (!['GET', 'HEAD'].includes(request.method)) {
      requireOrigin(request, { APP_ORIGIN: dependencies.origin, NODE_ENV: 'production' });
    }

    const identity = await dependencies.identify(request);
    if (trainer && identity.trainer !== true) throw new AuthError(403, 'Trainer access is required.');
    // Production rosters contain only players added by their trainer.
    if (url.pathname === '/api/trainer/players/demo-roster') return json({ error: { message: 'Page unavailable.' } }, 404);
    const headers = new Headers(request.headers);
    // Only a verified Firebase session can supply the legacy service's internal identity.
    for (const name of [...headers.keys()]) if (name.startsWith('oai-')) headers.delete(name);
    headers.set('oai-authenticated-user-id', identity.id);
    headers.set('oai-authenticated-user-email', identity.email);
    const authenticated = new Request(url, {
      method: request.method, headers, body: request.body,
      ...(request.body ? { duplex: 'half' } : {}),
    });
    const configured = dependencies.environment();
    const environment = identity.trainer
      ? { ...configured, TTG_TRAINER_EMAILS: `${configured.TTG_TRAINER_EMAILS ?? ''},${identity.email}` }
      : configured;
    return await (trainer ? handleTrainerApi : handleFamilyApi)(authenticated, environment, catalog);
  } catch (error) {
    const status = error && typeof error === 'object' && 'status' in error ? Number(error.status) : 500;
    const known = [400, 401, 403, 404, 405, 413, 415, 503].includes(status);
    const message = known && error instanceof Error ? error.message : 'The portal request could not be completed. Try again.';
    return json({ error: { message } }, known ? status : 500);
  }
}
