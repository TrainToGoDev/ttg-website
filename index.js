import publicAssets from './public-assets.js';
import { handleTrainerApi } from './trainer-api.js';
import { handleFamilyApi } from './family-api.js';
import trainingCatalog from './training-catalog.js';

const savedPlayerId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const familyPlayersPath = '/family/players/';
const linkedPlayerShell = '/family/players/linked';

function servePublicAsset(request, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  if (/^\/trainer\/(?:portal|demo)\/?$/.test(url.pathname)) {
    url.pathname = '/trainer/';
    return Response.redirect(url.toString(), 308);
  }
  if (url.pathname === '/family/demo' || url.pathname === '/family/demo/') {
    url.pathname = '/family/';
    return Response.redirect(url.toString(), 308);
  }
  if (url.pathname === '/family/portal' || url.pathname === '/family/portal/') {
    const id = url.searchParams.get('player');
    url.pathname = id && savedPlayerId.test(id) ? `${familyPlayersPath}${id}/` : '/family/';
    url.searchParams.delete('player');
    return Response.redirect(url.toString(), 308);
  }

  let path;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    return new Response('Invalid path', { status: 400 });
  }
  if (path.startsWith('/assets/_next/static/')) path = path.slice('/assets'.length);
  const linkedPlayer = path.startsWith(familyPlayersPath) && savedPlayerId.test(path.slice(familyPlayersPath.length).replace(/\/$/, ''));
  const internalShell = path === linkedPlayerShell || path.startsWith(`${linkedPlayerShell}/`);
  const assetPath = linkedPlayer ? `${linkedPlayerShell}/index.html` : path.endsWith('/') ? `${path}index.html` : path;
  const asset = internalShell ? undefined : publicAssets[assetPath];
  if (!path.endsWith('/') && (linkedPlayer || (!internalShell && !asset && publicAssets[`${path}/index.html`]))) {
    url.pathname += '/';
    return Response.redirect(url.toString(), 308);
  }

  const selected = asset ?? publicAssets['/404.html'];
  if (!selected) return new Response('Page not found', { status: 404 });
  const body = request.method === 'HEAD' ? null : Uint8Array.from(atob(selected.body), (byte) => byte.charCodeAt(0));
  const cacheControl = assetPath.startsWith('/_next/static/') ? 'public, max-age=31536000, immutable' : 'no-cache';
  return new Response(body, {
    status: asset ? 200 : 404,
    headers: {
      'Content-Type': selected.type,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': asset && !linkedPlayer ? cacheControl : 'no-store',
    },
  });
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/trainer/')) return handleTrainerApi(request, env, trainingCatalog);
    if (url.pathname.startsWith('/api/family/')) return handleFamilyApi(request, env, trainingCatalog);
    return servePublicAsset(request, url);
  },
};
