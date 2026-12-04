# TTG website

This repository contains the version 81 TTG design with independent Firebase email/password accounts and Vercel server APIs. The homepage, existing CSS, drill catalog and fictional preview data are preserved.

Use Node.js 24. Install with `npm ci`, check with `npm test` and `npm run typecheck`, build with `npm run build`, and start a local preview with `npm run dev`.

Vercel must use Next.js, the repository root, Node.js 24, `npm ci`, `npm run build`, and the framework's default output directory. This branch replaces static `.vercel/output` packaging with native Next.js routes. The old export scripts and `verification/` files are historical references; do not run them over this branch.

Follow [Firebase setup](FIREBASE_SETUP.md) before publishing login changes. Actual environment files and credentials are excluded from Git.

Parents and trainers register on `/login/`. Email verification is required before a server session is issued. Trainer registration is open: a verified adult may choose Trainer and immediately receive access to their own roster. This is the owner's requested policy. Selecting Trainer never grants owner powers or access to another trainer's records. Parent access is restricted to a verified email linked on a player record.

The owner is configured through `TTG_OWNER_EMAIL`; it is not chosen during registration. Keyless Firebase Admin authentication exchanges Vercel's runtime OIDC token for the configured Google service account. The Firebase project can differ from the identity-pool/service-account project. No private key or token-file path is required.

Private roster APIs reuse the existing D1 schema and training behavior. Configure server-only Cloudflare values to enable saved rosters and sessions. Missing configuration fails closed. `npm run storage:check` verifies schema and reports only counts. Real player records have not been migrated by this change. R2 photos remain optional and unconfigured.

This implementation is prepared in source. A passing local build does not confirm Google IAM grants, verification/reset email delivery, or a production deployment. See [migration status](MIGRATION.md).

`npm run build` uses Webpack and then verifies each API package independently, without the full local dependency installation. Run `npm run test:deployment` to repeat those packaging checks after a build. GitHub Actions also runs tests and the production build on Linux with Node.js 24.

The `jwks-rsa`-scoped `jose@5.10.0` override preserves CommonJS compatibility in the deployed Firebase Admin dependency chain. The runtime tests deliberately disable require(ESM) support; retain that coverage when updating dependencies.
