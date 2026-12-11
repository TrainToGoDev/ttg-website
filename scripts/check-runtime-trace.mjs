import assert from 'node:assert/strict';
import { mkdtemp, readFile, mkdir, lstat, copyFile, symlink, readlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// Vercel must be able to deploy each route independently. Do not merge in the
// shared minimal-server trace: it can hide omissions in the actual function.
const root = process.cwd();
const origin = 'https://ttg-runtime.test';
const routes = [
  { entry: 'auth/session', url: '/api/auth/session/', method: 'GET' },
  { entry: 'auth/parent', url: '/api/auth/parent/', method: 'POST' },
  { entry: 'auth/trainer', url: '/api/auth/trainer/', method: 'POST' },
  { entry: 'trainer/[...path]', url: '/api/trainer/players/', method: 'GET' },
  { entry: 'family/[...path]', url: '/api/family/players/', method: 'GET' },
];

for (const { entry, url, method } of routes) {
  const route = `.next/server/app/api/${entry}/route.js`;
  const destination = await mkdtemp(path.join(tmpdir(), 'ttg-runtime-'));
  try {
    const files = new Set([route, '.next/package.json']);
    const { files: traced } = JSON.parse(await readFile(`${route}.nft.json`, 'utf8'));
    for (const file of traced) files.add(path.normalize(path.join(path.dirname(route), file)));
    for (const file of files) {
      assert.ok(!file.startsWith('..') && !path.isAbsolute(file), 'Trace must stay in the project');
      assert.ok(!file.split(path.sep).some((part) => part.startsWith('.env')), 'No environment files in server package');
      const source = path.join(root, file);
      const target = path.join(destination, file);
      await mkdir(path.dirname(target), { recursive: true });
      if ((await lstat(source)).isSymbolicLink()) {
        const link = await readlink(source);
        const resolved = path.resolve(path.dirname(target), link);
        assert.ok(!path.isAbsolute(link) && resolved.startsWith(destination + path.sep), 'Links must stay inside the isolated package');
        await symlink(link, target);
      } else await copyFile(source, target);
    }
    const test = `
      require('next/dist/server/node-environment');
      require('next/dist/server/require-hook');
      require('next/dist/server/node-polyfill-crypto');
      const assert = require('node:assert/strict');
      const routeModule = require(${JSON.stringify('./' + route)}).routeModule;
      const origin = ${JSON.stringify(origin)};
      (async () => {
        await routeModule.ensureUserland();
        const handlers = routeModule.userland;
        const response = await handlers[${JSON.stringify(method)}](new Request(origin + ${JSON.stringify(url)}, {
          method: ${JSON.stringify(method)}, headers: { origin },
          ...(${JSON.stringify(method)} === 'POST' ? { body: '' } : {}),
        }));
        assert.equal(response.status, 401);
        assert.match(response.headers.get('content-type'), /application\\/json/);
        assert.ok((await response.json()).error.message);
        if (${JSON.stringify(entry)} === 'auth/session') {
          const signedOut = await handlers.DELETE(new Request(origin + '/api/auth/session/', { method: 'DELETE', headers: { origin } }));
          assert.equal(signedOut.status, 200);
          assert.deepEqual(await signedOut.json(), { signedOut: true });
          const foreign = await handlers.DELETE(new Request(origin + '/api/auth/session/', { method: 'DELETE', headers: { origin: 'https://foreign.test' } }));
          assert.equal(foreign.status, 403);
        }
        console.log(${JSON.stringify(entry + ': isolated bootstrap and account access checks passed.')});
      })().catch((error) => { console.error(error); process.exitCode = 1; });
    `;
    // Vercel can disable require(ESM), even on Node.js 24.
    const result = spawnSync(process.execPath, ['--no-experimental-require-module', '-e', test], {
      cwd: destination, encoding: 'utf8',
      // These checks use no real Firebase, database or cloud credentials.
      env: { NODE_PATH: '', NODE_ENV: 'production', APP_ORIGIN: origin },
    });
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    assert.equal(result.status, 0, `${entry}: packaged route must boot without the full installation`);
  } finally {
    await rm(destination, { recursive: true, force: true });
  }
}
