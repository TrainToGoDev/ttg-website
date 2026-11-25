# Login and storage migration

This source export preserves the version 81 interface and public/demo behavior. It does not transfer the live Site's private database, uploaded portraits, runtime credentials, or user sessions.

## Feature status

| Feature | Status in this Vercel export | Migration work |
| --- | --- | --- |
| Homepage, practice categories, badge content, contact section | Included | Verify Vercel preview and domain |
| Public trainer/family demo profiles and progression displays | Included | Verify browser interactions on Vercel |
| ChatGPT sign-in, account switching, sign-out | Pending | Implement a Vercel-compatible identity provider and verified server sessions |
| Saved trainer roster, parent links, saved player profiles | Pending | Connect private database access and map identities |
| Session results, group sessions, corrections, history and approvals | Pending | Migrate records and preserve transactional/idempotent behavior |
| Player photo upload, consent and private portrait access | Pending | Connect private object storage and migrate referenced objects |

## Authentication

Version 81 relies on identity verified by ChatGPT Sites and injected through `oai-authenticated-user-id` and `oai-authenticated-user-email`. Its interface links to `/signin-with-chatgpt` and `/signout-with-chatgpt`. Those routes and verified headers belong to the original hosting platform.

The Vercel adapter intentionally forwards no incoming identity headers. The original trainer and family APIs therefore return 401. The two sign-in/sign-out routes return 503 with an explicit migration message. These responses prevent client-supplied headers from granting access to private player records. The frontend can continue displaying its original signed-out demo state.

A replacement must verify sessions on the server and supply the authenticated identity only after validation. Configure trainer/owner role allowlists. Map original trainer ownership IDs to the replacement provider's user IDs. Parent access must continue to require the verified email matching `parent_email`. Preserve origin checks for writes, read-only parent access, trainer isolation, session expiry, account switching and logout.

The later local Firebase migration is outside this exact version 81 export. No Firebase configuration or credentials are included, and no external login provider was configured by this task.

## Database records

The original Cloudflare D1 binding is `DB`. The schema migrations are included in `drizzle/`.

- `trainer_players` holds trainer ownership, player details, age band, linked parent email, consent and revision state, private photo key, and idempotency information.
- `trainer_training` holds training state, revisions, sessions, counts, milestone history, notes, corrections, approvals and idempotency information.
- The schema also defines the `trainer_training_sessions` and `trainer_players_parent` indexes.

Provision a database and server-side adapter compatible with the included services, or migrate the services to another database. Export the current D1 records separately with authorized database tools. Preserve IDs and history, map ownership explicitly, and verify linked-parent permissions before exposing migrated records. Preserve atomic group-session updates, correction replay, revision checks and idempotent writes.

Source fixtures contain fictional demo players. They do not represent a backup of the saved production roster. This package includes no live database dump.

## Private photos

The original Cloudflare R2 binding is `BUCKET`. Portraits use private object keys under `trainer-portraits/<player UUID>/<object UUID>.webp`.

Create private object storage or an authenticated R2 adapter, transfer existing referenced objects, and retain authorized API access. Preserve media-consent checks, size/type validation, metadata stripping, and deletion of superseded or withdrawn portraits. Never publish the photo bucket as public static assets.

This package includes public brand artwork and the demo silhouette. It includes no private uploaded portraits, storage credentials or runtime secrets.

## Before real-player production use

1. Configure and test the replacement identity provider, verified server sessions and role mappings.
2. Connect and migrate private database records and any referenced portraits with explicit ownership mapping.
3. Replace the adapter's unavailable login behavior and connect the authenticated services. Retain rejection of forged client headers.
4. Check Node.js 24 and a Vercel preview for trainer/parent isolation, login/logout, linked parents, edits, approvals, group sessions, correction history, concurrent writes and photo consent.
5. Confirm backups and recovery before switching the domain to Vercel.
