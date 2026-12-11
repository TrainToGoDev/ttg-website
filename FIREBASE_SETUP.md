# Enable TTG email/password accounts

The website needs these dashboard settings and the account code in this branch. Enabling Firebase alone does not change the current public export.

1. Open [Firebase Authentication](https://console.firebase.google.com/project/apt-impact-515818-d3/authentication/providers). Under Sign-in method, enable Email/Password and save. Leave email-link sign-in off unless you plan a separate passwordless flow.
2. In Authentication, open Settings, then Authorized domains. Add `wetraintogo.com` and `www.wetraintogo.com`. Keep existing Firebase domains. Production redirects to `www.wetraintogo.com`.
3. Confirm the existing keyless Google setup described below. No private key is required.
4. In the existing Vercel project, open Settings, then Environment Variables. Add the production values below. Select Next.js, Node.js 24, repository root, and the default output directory under Build and Deployment.
5. Publish the account code, deploy the production branch and open `/login/`. Create the owner account using `TTG_OWNER_EMAIL`, verify the email and sign in. A new trainer chooses Trainer, registers, verifies their email and immediately opens their own roster. A parent chooses Parent and sees only players linked by verified email.

## Vercel production variables

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Copy `apiKey` from the existing `apt-impact-515818-d3` Firebase web app |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | `apt-impact-515818-d3.firebaseapp.com` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | `apt-impact-515818-d3` |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | `1:1077518566095:web:c6196108d28b2d5c5e2dba` |
| `FIREBASE_PROJECT_ID` | `apt-impact-515818-d3` |
| `FIREBASE_CLIENT_EMAIL` | `ttg-vercel@apt-impact-515818-d3.iam.gserviceaccount.com` |
| `GCP_AUDIENCE` | `https://iam.googleapis.com/projects/1077518566095/locations/global/workloadIdentityPools/vercel/providers/vercel` |
| `APP_ORIGIN` | `https://www.wetraintogo.com` |
| `TTG_OWNER_EMAIL` | The owner's chosen sign-in email, never the owner's password |

Accounts from the previous `train-to-go` project do not transfer automatically. Recreate the owner account using the same owner email in the new project and verify it before opening the portal.

The public Firebase values are build-time settings. Rebuild after changing them. `FIREBASE_PROJECT_ID` must equal the public Firebase project ID. `TTG_TRAINER_EMAILS` is optional for preapproved addresses; open trainer registration does not need a manual list.

Saved rosters also need the client's `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_D1_DATABASE_ID` and `CLOUDFLARE_D1_API_TOKEN` in Vercel's server-only environment. These credentials are not included in this public repository. Creating an account does not configure player storage by itself.

## Existing Google identity connection

Use the existing `vercel` pool and provider in `apt-impact-515818-d3`. Confirm the provider ID is actually `vercel` before using the audience above.

- Issuer: `https://oidc.vercel.com/we-train-2-go`.
- Audience: Google's default audience, matching `GCP_AUDIENCE` above.
- The Vercel JWT uses that HTTPS audience URL. The server converts it to the `//iam.googleapis.com/...` resource name for Google's STS request; these are separate audience fields. Keep `GCP_AUDIENCE` as the HTTPS URL.
- Mapping: `google.subject = assertion.sub`.
- Attribute condition: `assertion.sub == 'owner:we-train-2-go:project:project-gx62t:environment:production'`.
- On `ttg-vercel@apt-impact-515818-d3.iam.gserviceaccount.com`, grant Workload Identity User to exactly this principal:

```text
principal://iam.googleapis.com/projects/1077518566095/locations/global/workloadIdentityPools/vercel/subject/owner:we-train-2-go:project:project-gx62t:environment:production
```

The Firebase app, service account and identity pool now use the same project, `apt-impact-515818-d3`. That service account needs Firebase Authentication Admin there. Enable Identity Toolkit, IAM, Security Token Service and Service Account Credentials APIs in this project if needed. Owner or Editor is not required.

This trust allows only production for the named team and project. A renamed project or a preview has a different subject and needs a deliberate trust change. Do not widen it to the entire pool.

References: [Firebase password accounts](https://firebase.google.com/docs/auth/web/password-auth), [Firebase server sessions](https://firebase.google.com/docs/auth/admin/manage-cookies), [Vercel to Google Cloud](https://vercel.com/docs/oidc/gcp).

## Parent portal and child linking

Selecting Parent at sign-in opens the family portal even when the sign-in URL returns from a trainer page or the account also has trainer access. The server records parent accounts separately and rejects attempts to enroll them as trainers. Existing trainer accounts must sign in as Trainer; changing the selector does not silently change an existing account role. Parent accounts are redirected to the family portal before trainer pages render, and trainer APIs return 403 before accessing storage.

A child appears only after the trainer opens the child’s Edit profile, enters the parent’s verified sign-in email in Parent sign-in email, and saves the profile. The parent then opens `/family/`. Creating a parent account does not create or automatically claim a child record.
