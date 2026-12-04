import type { NextConfig } from 'next';
import { createRequire } from 'node:module';
import path from 'node:path';

const config: NextConfig = {
  trailingSlash: true,
  poweredByHeader: false,
  devIndicators: false,
  turbopack: { root: process.cwd() },
  outputFileTracingExcludes: { '/*': ['./.env*', './verification/**/*', './.local/**/*', './out/**/*', './dist/**/*'] },
  async redirects() {
    return [
      { source: '/signin-with-chatgpt', destination: '/login/', permanent: true },
      { source: '/signout-with-chatgpt', destination: '/logout/', permanent: true },
      { source: '/trainer/portal', destination: '/trainer/', permanent: true },
      { source: '/trainer/demo', destination: '/trainer/', permanent: true },
      { source: '/family/demo', destination: '/family/', permanent: true },
      { source: '/family/portal', has: [{ type: 'query', key: 'player', value: '(?<player>[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})' }], destination: '/family/players/:player/', permanent: true },
      { source: '/family/portal', destination: '/family/', permanent: true },
    ];
  },
};
export default async function configureNext(): Promise<NextConfig> {
  // Vercel's launcher initializes Next before loading a route. The minimal
  // server trace omits that bootstrap in this Next release, so include its
  // complete dependency graph rather than only the first missing file.
  // Explicit SDK roots also preserve ESM dependencies loaded by the Admin SDK.
  const require = createRequire(path.join(process.cwd(), 'package.json'));
  const { nodeFileTrace } = require('next/dist/compiled/@vercel/nft') as {
    nodeFileTrace(files: string[], options: Record<string, unknown>): Promise<{ fileList: Set<string> }>;
  };
  const { fileList } = await nodeFileTrace([
    'node_modules/next/dist/build/adapter/setup-node-env.external.js',
    'node_modules/next/dist/compiled/next-server/app-route-turbo.runtime.prod.js',
    'node_modules/next/dist/compiled/next-server/app-page-turbo.runtime.prod.js',
    require.resolve('firebase-admin/app'),
    require.resolve('firebase-admin/auth'),
    require.resolve('google-auth-library'),
    require.resolve('@aws-sdk/client-s3'),
  ], { base: process.cwd(), processCwd: process.cwd(), conditions: ['node', 'production'], mixedModules: true });
  return { ...config, outputFileTracingIncludes: { '/**': [...fileList].map((file) => `./${file}`) } };
}
