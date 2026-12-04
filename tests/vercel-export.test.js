import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../.vercel/output/functions/ttg-site.func/index.mjs';
import originalSite from '../.vercel/output/functions/ttg-site.func/worker/index.js';

async function invoke(path, { method = 'GET', headers = {} } = {}) {
  const original = new URL(path, 'https://ttg.test');
  const request = {
    url: `${original.pathname}${original.search}`,
    method,
    headers: { host: original.host, ...headers },
    query: { ...Object.fromEntries(original.searchParams), __ttg_route: original.pathname.slice(1) },
  };
  const response = {
    headers: {},
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(body) { this.body = body === undefined ? Buffer.alloc(0) : Buffer.from(body); },
  };
  await handler(request, response);
  return response;
}

test('Vercel adapter preserves published pages, redirects, private shells and not-found responses', async () => {
  const paths = ['/', '/family/', '/trainer/', '/preview/', '/family/players/demo-jordan/',
    '/trainer/players/demo-maya/', '/player/demo-riley/', '/family/demo/', '/trainer/demo/',
    '/trainer/portal?player=example', '/family/portal?player=f090a4d6-b3a9-4d77-976b-a1ced7367935',
    '/family/portal?player=invalid', '/family/players/f090a4d6-b3a9-4d77-976b-a1ced7367935/',
    '/family/players/linked/', '/missing/'];
  for (const path of paths) {
    const actual = await invoke(path);
    const expected = await originalSite.fetch(new Request(new URL(path, 'https://ttg.test')), {});
    assert.equal(actual.statusCode, expected.status, path);
    assert.deepEqual(actual.body, Buffer.from(await expected.arrayBuffer()), path);
    for (const [name, value] of expected.headers) assert.equal(actual.headers[name], value, `${path} ${name}`);
  }
});

test('public assets retain their bytes and HEAD returns an empty body', async () => {
  const path = '/brand/ttg-icon-logo.png';
  const expected = await originalSite.fetch(new Request(new URL(path, 'https://ttg.test')), {});
  assert.deepEqual((await invoke(path)).body, Buffer.from(await expected.arrayBuffer()));
  const head = await invoke(path, { method: 'HEAD' });
  assert.equal(head.statusCode, 200);
  assert.equal(head.body.length, 0);
});

test('private APIs reject forged identity and all writes remain unauthenticated', async () => {
  const headers = { 'oai-authenticated-user-id': 'forged-owner', 'oai-authenticated-user-email': 'owner@ttg.test' };
  for (const path of ['/api/trainer/access', '/api/trainer/players', '/api/family/players']) {
    for (const method of ['GET', 'POST']) {
      const result = await invoke(path, { method, headers });
      assert.equal(result.statusCode, 401);
      assert.match(result.headers['cache-control'], /no-store/);
      assert.match(JSON.parse(result.body).error.message, /Sign in/);
    }
  }
});

test('Sites login links explicitly report the migration requirement', async () => {
  for (const path of ['/signin-with-chatgpt?return_to=%2Ffamily%2F', '/signout-with-chatgpt']) {
    const result = await invoke(path);
    assert.equal(result.statusCode, 503);
    assert.match(result.body.toString(), /requires migration/);
  }
});
