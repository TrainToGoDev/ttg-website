import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { developmentCatalog, retiredShootingDrills, tiers } from '../src/domain/catalog.ts';
import { demoProfiles } from '../src/domain/demo.ts';

const publicTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const publicAssets = {};
for (const entry of readdirSync('out', { recursive: true, withFileTypes: true })) {
  if (entry.isDirectory()) continue;
  const file = join(entry.parentPath, entry.name);
  const path = '/' + relative('out', file).split('\\').join('/');
  const type = publicTypes[extname(file)];
  if (!entry.isFile() || !type || path.startsWith('/api/') || path.split('/').some((part) => part.startsWith('.'))) {
    throw new Error(`Unexpected file in the public TTG export: ${path}`);
  }
  publicAssets[path] = { type, body: readFileSync(file).toString('base64') };
}
if (!publicAssets['/index.html'] || !publicAssets['/trainer/index.html'] ||
  !publicAssets['/family/index.html'] || !publicAssets['/family/players/linked/index.html']) {
  throw new Error('The homepage, trainer view, and parent player pages must be present in the export.');
}

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/.openai', { recursive: true });
cpSync('worker', 'dist/server', { recursive: true });
cpSync('.openai/hosting.json', 'dist/.openai/hosting.json');
// Sites accepts a standalone Worker. Embed only the sanitized Next.js public export.
writeFileSync('dist/server/public-assets.js', `export default ${JSON.stringify(publicAssets)};\n`);
const trainingDrill = ({ id, category, tier, benchmark, targets }) => ({ id, category, tier, benchmark, targets });
const drills = developmentCatalog.challenges.map(trainingDrill);
const retiredDrills = retiredShootingDrills.map(trainingDrill);
const demoPlayers = demoProfiles.map(({ id, displayName, age, highestSteps }) => ({ id, displayName, age, highestSteps }));
writeFileSync('dist/server/training-catalog.js', `export default ${JSON.stringify({ drills, retiredDrills, tiers, demoPlayers })};\n`);
