import assert from 'node:assert/strict';
import { mkdtemp, readFile, mkdir, lstat, copyFile, symlink, readlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// Reproduce Vercel's minimal server + route packaging outside the checkout,
// where Node cannot silently find omitted dependencies in the full install.
const root = process.cwd();
const route = '.next/server/app/api/auth/session/route.js';
const destination = await mkdtemp(path.join(tmpdir(), 'ttg-runtime-'));
try {
  const files = new Set([route, '.next/package.json']);
  for (const trace of ['.next/next-minimal-server.js.nft.json', `${route}.nft.json`]) {
    const { files: traced } = JSON.parse(await readFile(trace, 'utf8'));
    for (const file of traced) files.add(path.normalize(path.join(path.dirname(trace), file)));
  }
  for (const file of files) {
    assert.ok(!file.startsWith('..') && !path.isAbsolute(file), 'Trace must stay in the project');
    assert.ok(!file.split(path.sep).some((part) => part.startsWith('.env')), 'No environment files in server package');
    const source = path.join(root, file);
    const target = path.join(destination, file);
    await mkdir(path.dirname(target), { recursive: true });
    if ((await lstat(source)).isSymbolicLink()) {
      const link = await readlink(source);
      assert.ok(!path.isAbsolute(link), 'No absolute links back to the full install');
      await symlink(link, target);
    } else await copyFile(source, target);
  }
  const test = `
    require('next/dist/server/node-environment');
    require('next/dist/server/require-hook');
    require('next/dist/server/node-polyfill-crypto');
    const assert = require('node:assert/strict');
    const routeModule = require('./${route}').routeModule;
    const origin = 'https://ttg-runtime.test';
    (async () => {
      await routeModule.ensureUserland();
      const handlers = routeModule.userland;
      const signedOut = await handlers.DELETE(new Request(origin + '/api/auth/session/', { method: 'DELETE', headers: { origin } }));
      assert.equal(signedOut.status, 200);
      assert.deepEqual(await signedOut.json(), { signedOut: true });
      const privateSession = await handlers.GET(new Request(origin + '/api/auth/session/'));
      assert.equal(privateSession.status, 401);
      console.log('Isolated server bootstrap and account session routes passed.');
    })().catch((error) => { console.error(error); process.exitCode = 1; });
  `;
  const result = spawnSync(process.execPath, ['-e', test], {
    cwd: destination, encoding: 'utf8',
    env: { ...process.env, NODE_PATH: '', NODE_ENV: 'production', APP_ORIGIN: 'https://ttg-runtime.test' },
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  assert.equal(result.status, 0, 'The packaged server must boot without the full node_modules installation');
} finally {
  await rm(destination, { recursive: true, force: true });
}
