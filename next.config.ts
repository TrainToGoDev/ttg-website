import type { NextConfig } from 'next';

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
export default config;
