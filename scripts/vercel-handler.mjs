import site from './worker/index.js';

export default async function handler(request, response) {
  const url = new URL(request.url, `https://${request.headers.host || 'ttg.invalid'}`);
  const routedPath = request.query?.__ttg_route ?? url.searchParams.get('__ttg_route');
  if (typeof routedPath === 'string') url.pathname = `/${routedPath}`;
  url.searchParams.delete('__ttg_route');

  if (/^\/(?:signin|signout)-with-chatgpt\/?$/.test(url.pathname)) {
    response.statusCode = 503;
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('Content-Type', 'text/plain; charset=utf-8');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.end(request.method === 'HEAD' ? undefined
      : 'TTG sign-in requires migration from ChatGPT Sites to a Vercel-compatible identity provider. See MIGRATION.md in the source export.');
    return;
  }

  // No incoming identity headers are forwarded. Sites verifies them only on its
  // own hosting. Vercel private API requests therefore remain unauthenticated.
  const result = await site.fetch(new Request(url, { method: request.method }), {});
  response.statusCode = result.status;
  for (const [name, value] of result.headers) response.setHeader(name, value);
  response.end(request.method === 'HEAD' ? undefined : Buffer.from(await result.arrayBuffer()));
}
