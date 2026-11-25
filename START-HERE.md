# TTG version 81 source export

This package contains the source of the currently published TTG website, version 81, with a Vercel deployment adapter. The homepage, pages, components, CSS, drill catalog, demo profiles, images, fonts configuration, and original Worker services come from the published source commit.

Public pages and demo player profiles are ready to build for Vercel. ChatGPT sign-in and private player storage require migration. Read MIGRATION.md before using this package with real players.

## Deploy the source

1. Extract this ZIP. Use the `ttg-v81-vercel` folder containing `package.json` as the project root.
2. Import that folder through a Git repository in Vercel, or run `npx vercel` from that folder on a computer with Node.js installed.
3. Keep the settings supplied in `vercel.json`. The framework setting is Other, the Node.js version is 24.x, installation is `npm ci`, and the build command is `npm run build`. The build creates `.vercel/output` using Vercel's Build Output API. Leave Output Directory unset.
4. Check the resulting Vercel preview before attaching a production domain. Login buttons report the pending migration. Private APIs return 401 until verified authentication and storage are implemented.

The ZIP itself is a source handoff. Extract it before importing the project. No Vercel account, project, or production deployment was created by this export.

## Local verification

```sh
npm ci
npm run build
npm test
```

Run these commands using Node.js 24. The completed export was checked on the available Node.js 26.8.1 runtime, with an offline clean install, an optimized build, and all 44 tests passing. A Node.js 24 build and a hosted Vercel preview still need verification in the receiving environment.

`npm run dev` starts Next.js for frontend development. Production route aliases and the Vercel adapter are exercised after `npm run build` by `npm test`. `npm run build:sites` retains the original Sites build command.

## Match to the live Site

Published website https://ttg-training-demo.amw0.chatgpt.site

Version 81 source commit `cb55fb733e632c191b6834b83d985effb339830e`.

The native deployment record confirms this version succeeded. HTTP comparisons checked all 16 public page routes, all 61 generated assets, and all three public files. All comparisons passed. Generated JavaScript, CSS, fonts, and public files matched byte for byte. HTML matched after normalizing the generated Next.js build ID and removing Cloudflare's injected browser challenge script. All 156 files in the adapted Next.js export matched the baseline build after normalizing that build ID.

The live check used anonymous responses. It did not compare private player records or inspect browser-rendered screenshots. A Vercel-hosted deployment was not tested. The report with individual paths and hashes is `verification/live-site-check.json`.

## Files added or adapted for Vercel

- `package.json` adds Vercel build, development, and test commands and declares Node.js 24.
- `package-lock.json` adds the matching root Node.js engine declaration. Dependency versions are preserved.
- `.gitignore` excludes `.vercel/` output.
- `vercel.json`, `scripts/build-vercel.mjs`, and `scripts/vercel-handler.mjs` wrap the original public Worker in a Vercel Node function. Routing, assets, redirects, and the UUID player shell continue through the original implementation. Public assets are served by this function.
- `tests/vercel-export.test.js` checks routing parity, asset bytes, HEAD requests, rejected forged identities, and the explicit login migration response.
- Handoff documents, source provenance, original configuration copies, and verification evidence describe the export.

All existing files in `src/`, `public/`, `worker/`, `drizzle/`, the original tests, `next.config.ts`, and `scripts/build-hosted.mjs` are preserved byte for byte. `verification/published-source-manifest.json` records their original hashes and identifies the three adapted configuration files. `verification/original-config/` preserves those three original configurations. The `.openai/hosting.json` file records the source Site identity and is retained as provenance.

Vercel documentation used for the adapter

- https://vercel.com/docs/build-output-api/configuration
- https://vercel.com/docs/build-output-api/primitives
