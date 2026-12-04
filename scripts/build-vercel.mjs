import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';

// Keep the published Worker and its routing intact inside a Vercel Node function.
// build-hosted.mjs embeds only the public Next.js export, never private records.
const output = '.vercel/output';
const functionPath = `${output}/functions/ttg-site.func`;
rmSync(output, { recursive: true, force: true });
mkdirSync(functionPath, { recursive: true });
mkdirSync(`${output}/static`, { recursive: true });
cpSync('dist/server', `${functionPath}/worker`, { recursive: true });
cpSync('scripts/vercel-handler.mjs', `${functionPath}/index.mjs`);
writeFileSync(`${functionPath}/package.json`, JSON.stringify({ type: 'module' }));
writeFileSync(`${functionPath}/.vc-config.json`, JSON.stringify({
  runtime: 'nodejs24.x',
  handler: 'index.mjs',
  launcherType: 'Nodejs',
  shouldAddHelpers: true,
}));
writeFileSync(`${output}/config.json`, JSON.stringify({
  version: 3,
  routes: [{ src: '/(.*)', dest: '/ttg-site?__ttg_route=$1' }],
}, null, 2) + '\n');
console.log('Vercel output ready. Public pages enabled. Login and private storage require migration.');
