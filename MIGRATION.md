# TTG account migration status

Prepared December 4, 2026, from GitHub main commit `ec0fcd6bd42235a26c185bac30e8b2ba8bc5de65`. Production was observed at `https://www.wetraintogo.com/` with the version 81 homepage and old ChatGPT sign-in links. These account changes are separate from that already-published export.

## Prepared in this branch

- Native Next.js Node routes replace the static Worker adapter. The homepage source, existing CSS, drill catalog and demo data remain unchanged. A sign-in link is added to the existing header.
- Email/password registration, sign-in, verification, reset and logout use Firebase. Verified, recent sign-ins exchange their ID token for a five-day HttpOnly, SameSite=Lax cookie, Secure in production.
- Server checks reject revoked/unverified identities and discard caller-supplied ChatGPT identity headers. Session and portal writes require the configured origin. Logout revokes the account's other Firebase sessions too. Restored private browser-history views reload before showing saved data.
- As requested, any verified adult can register as a trainer and immediately manage their own roster. The server assigns only the requesting account's `ttgTrainer` claim. Registration cannot assign another user's ID, owner access or media-consent authority. The owner email remains a server setting.
- Keyless credentials use the official Vercel OIDC and Google auth libraries. Google destinations and service-account identifiers are validated. The Vercel token is read when Google credentials refresh, rather than captured from the first request.
- Server-only D1 REST and optional private R2 adapters preserve existing roster, session, correction and linked-parent services. No records are copied or reassigned by these changes.

## Configuration and live checks still required

The existing Firebase web app is `train-to-go`. The provided service account and identity pool are in `apt-impact-515818-d3`, pool-host project number `1077518566095`. The Firebase app settings must continue to match `train-to-go`.

Confirm Email/Password is enabled, add the receiving domains, verify Google trust and IAM grants, and set Vercel production variables in [Firebase setup](FIREBASE_SETUP.md). Never commit actual environment files or a private database token. This branch contains no private environment file or credentials.

The client-owned D1 connection and schema were verified read-only during preparation: zero player profiles and zero training records. Existing ChatGPT Site records remain separate. Moving them requires explicit selection and mapping old trainer IDs to receiving Firebase user IDs. Parent access continues to use linked verified email. Photo storage is not configured.

On Node.js 24.23.0, a clean dependency install, all 71 tests, TypeScript and the production build passed. The production dependency audit reported zero vulnerabilities. The account form and trainer selection were also checked in a browser without creating a real account.

Automated tests cover sessions, signup role restrictions, trainer/parent isolation, origins, malformed inputs, keyless refresh behavior and existing database/training services. Local checks do not establish that production federation, real email delivery or live browser account flows work. No real account was created and no verification/reset email was sent during these checks.

Before handoff, register the owner, verify the email, test a separate trainer and linked parent, save/reload a player and session, verify unrelated trainers cannot read them, and test recovery. Keep the original Site and its data until acceptance is complete.

## Publication status

The local branch is `codex/firebase-email-password`. GitHub rejected a dry-run push with HTTP 403: the authenticated account `exstacyagency` has no write access to `traintogodev/ttg-website`. The update is prepared for publication through the `exstacyagency/ttg-website` fork and a pull request to the original repository. An owner must merge that pull request because this account cannot update the original main branch. Production deployment is not verified by this preparation.

## Signup startup and empty-roster correction

The deployed account API failed before running its handler: Vercel's launcher could not find `next/dist/server/node-environment`. The minimal Next server and API traces omitted its bootstrap dependency graph. The build configuration now explicitly traces the Next bootstrap, production route/page runtimes and server SDK roots, including the Firebase Admin SDK's ESM dependencies. `npm run test:deployment` runs the packaged auth handlers in a temporary directory with only traced files; it reproduces the missing-module failure before the correction and verifies an empty-browser sign-out and signed-out session lookup after it.

Live trainer and parent rosters no longer fall back to fictional players. The session action cannot seed demo profiles, the production demo-roster endpoint returns 404, and old demo profile pages return 404. New trainer rosters remain empty until the trainer adds a player. Existing saved records are not deleted.

Validation: 72 tests, TypeScript, the optimized production build, isolated runtime bootstrap and account-handler checks passed on Node.js 24. Local browser checks confirmed signed-out trainer and parent portals show no demo players. Production must receive this correction before retesting account creation; real Firebase sign-in and email delivery remain acceptance checks.

## Independent API packaging correction

A later production request exposed another omitted framework file, `next/dist/shared/lib/no-fallback-error.external.js`. The earlier packaging check merged the global minimal-server trace into the route, masking an omission in the independently deployed API function. Removing that extra trace reproduces the exact production failure.

Production now builds with Next.js's supported `--webpack` option. The isolated check uses only each route's own trace and covers the session, trainer enrollment, trainer roster and family roster APIs. It checks JSON 401 responses, empty-browser sign-out and cross-origin rejection without cloud credentials. The check runs as part of `npm run build`, so a missing dependency fails deployment before a broken API is published. GitHub Actions runs the same test/build commands on Linux with Node.js 24.

HTTP smoke tests also exposed that Next's request adapter supplies an empty stream for a bodyless POST. Trainer enrollment now accepts a zero-byte stream while rejecting any nonempty body. A regression test covers the empty stream, and the package check uses the same request form.

## Firebase CommonJS dependency compatibility

The Vercel loader rejected `jwks-rsa@4.1.0` loading ESM-only `jose@6` through `require()`. Default Node.js 24 supports that interop, so the earlier checks did not reproduce the deployed restriction. Running the same package checks with `--no-experimental-require-module` reproduces the exact `ERR_REQUIRE_ESM` failure.

An npm override scoped to `jwks-rsa` now pins `jose` to dual CommonJS/ESM version `5.10.0`; Firebase Admin remains at `14.5.0`. This follows the compatibility workaround discussed in the [Firebase issue](https://github.com/firebase/firebase-admin-node/issues/3181) and [JWKS issue](https://github.com/auth0/node-jwks-rsa/issues/507). Do not remove the pin until a replacement passes the restricted-loader checks.

The deployment checks now run all four isolated API packages with require(ESM) disabled. A regression test also loads Firebase Admin in that mode and exercises RSA and EC JWK conversion, valid signatures, invalid signatures, expiration and unknown key rejection using locally generated keys without network or cloud credentials. No real account or email is created by these tests.
