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

The owner selected `apt-impact-515818-d3` for Firebase because the previous `train-to-go` project was inaccessible. The Firebase web app, service account and identity pool now share project `apt-impact-515818-d3`, project number `1077518566095`. Use the new web app values in `FIREBASE_SETUP.md`; old Firebase accounts must be recreated. The historical diagnosis below describes the previous project.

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

## Login error diagnosis and recovery

The latest deployed main includes the receiving owner's dedicated `IdentityPoolClient` change. It is preserved here. A fresh sign-in still failed for the owner, while the public session API correctly returned a JSON 401 for an anonymous request. The previous verification catch converted every SDK failure into “Your sign-in has expired,” including server credentials, permission and network failures. This message alone cannot establish the live cause.

Verification now distinguishes invalid/expired tokens (401), unavailable/disabled accounts (403), and backend failures (503). Only a fixed operation and validated SDK error code are logged. Google credential failures additionally report a fixed endpoint category, HTTP status, allowlisted provider error code and fixed reason category. Provider messages, tokens, emails and credentials are not logged or returned. Service failures have safe support codes. Token failures restore the browser sign-in form with the email preserved; service failures keep the Firebase account available for retry. Signature, revocation, verified-email, fresh-sign-in and roster isolation checks remain required.

Read-only inspection of the owner's Vercel Request Logs showed the failed session request calling `sts.googleapis.com/v1/token`, with no subsequent service-account impersonation call shown. No underlying provider error was logged by the deployed code. `GCP_AUDIENCE` is a write-only Secret and cannot be revealed. No production settings were changed. These observations point to the Google token exchange but do not establish which provider setting failed. Deploy these diagnostics, retry sign-in, and inspect the `TTG Google credential exchange failed` entry before changing the provider configuration. Production login has not yet been verified.

## Google STS audience correction

Production diagnostics reported Google's HTTP 400 `invalid_request`. A request-format check against Google's STS endpoint, using only a deliberately invalid placeholder token, reproduced `Invalid value for "audience"` when the STS audience began with `https:`. Using the documented `//iam.googleapis.com/...` resource name passed that validation and reached the expected invalid-token rejection instead. No real user, Vercel or Google token was used in this check.

The server now sends the provider resource name to Google's `IdentityPoolClient`, while continuing to request the Vercel JWT with the HTTPS audience URL. Keep `GCP_AUDIENCE` in Vercel unchanged as an HTTPS URL. This corrects the demonstrated request-format bug without changing the provider, trust condition or service-account permissions. The provider issuer must separately be `https://oidc.vercel.com/we-train-2-go` (a slash before the team name, not a dot). Live sign-in must still be retested after deployment.

Reference: [Google STS token request fields](https://docs.cloud.google.com/iam/docs/reference/sts/rest/v1/TopLevel/token).

## Runtime workload identity diagnosis

After the STS audience correction, production reached Google's provider condition and returned `unauthorized_client` / `attribute-condition-rejected`. The Vercel dashboard shows the expected production subject; that displayed example does not establish the subject in the runtime token sent to Google. The provider ID has now been confirmed as `vercel` by the owner.

On a credential failure, diagnostics now include only the runtime's bounded public workload subject and booleans comparing that subject and provider target with TTG's expected configuration. Malformed or unexpected subject formats are replaced with a fixed marker. The token, signature, other claims, raw provider error and write-only environment value are never logged. Decoding is for diagnostics only and changes no authentication or authorization decision. Inspect these fields after deployment and a fresh sign-in before changing Google's access condition.

## Firebase upstream response diagnosis

The saved Google condition contained `enviornment`; correcting it allowed STS exchange. Granting the production workload access to the service account then allowed impersonation. Requests now reach Firebase's `train-to-go/accounts:lookup` endpoint but report `auth/internal-error`. The owner confirmed the Firebase Admin grant initially existed in `apt-impact-515818-d3`, then reported adding Firebase Authentication Admin in `train-to-go`. A subsequent attempt still failed; the exact Firebase response was not in the deployed log.

Firebase Admin 14.5 exposes the underlying response as `httpResponse`. Verification logs now include only its HTTP status, allowlisted Google status/reason codes, the known Identity Toolkit service label, and a fixed label for either known project when Google supplies consumer metadata. Headers, raw messages, response bodies, account data and credentials remain excluded. Use this evidence to distinguish an API/consumer configuration failure from access denial or an upstream outage before making further permission changes. This diagnostic does not establish that login works.

## Firebase service-account email scope

The detailed response identified Identity Toolkit as disabled in the service-account project `apt-impact-515818-d3`. After the owner enabled it, Firebase returned HTTP 400 with `auth/insufficient-permission`. The custom keyless credential requested only `cloud-platform`, omitting `userinfo.email`, which is included in Firebase Admin's standard scopes and required for Firebase Authentication.

The final impersonated service-account token now requests both `cloud-platform` and `userinfo.email`. The intermediate STS token retains only the cloud-platform scope needed for impersonation. The real Google SDK transport test checks both request bodies; it rejected the prior configuration before the correction. The service account, IAM roles, provider condition and all user/session verification checks remain unchanged. Retest live sign-in after deployment before declaring authentication fixed.

Reference: [Firebase Admin setup — Set scopes for Realtime Database and Authentication](https://firebase.google.com/docs/admin/setup).

## Move Firebase into the owner-accessible Google project

On December 11, 2026, the owner supplied the Firebase web app configuration for `apt-impact-515818-d3`. All five Firebase client/server project settings were saved and their values verified in Vercel for Production and Preview. A production rebuild from main commit `ce020520d2c72e8ebe384b119667760f4a18353f`, deployment `C5gFvsarRJw3ps9BiEAcbnh7QKeA`, completed without build cache. Vercel reported Ready and assigned `www.wetraintogo.com`. The existing keyless provider and service account were preserved.

Account recreation, email verification, production session creation, and saved roster acceptance checks remain required. A successful build alone does not establish that sign-in works.
