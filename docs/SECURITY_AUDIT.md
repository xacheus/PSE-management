# Credential and exposure review

Scope: PSE Businesses plus the four connected business platforms. Reviewed while
implementing the monitoring integration (December 2026).

## 1. What was checked

| Check | Method | Result |
| --- | --- | --- |
| Private keys in the PSE repository | `grep` for `BEGIN PRIVATE KEY`, service-account JSON, tracked `.env*` files | **None committed.** `functions/.env*` is git-ignored; `.env.example` files contain names and empty values only. |
| Private keys in the public business repositories (`xacheus/CMT`, `xacheus/seedwelhub`, `xacheus/Xacheus-ai`) | Tracked-file listing + `BEGIN PRIVATE KEY` scan | **No live key material.** Matches found were test fixtures and documentation placeholders, not real credentials. |
| Service-account keys in browser bundles | Source and build scan for `private_key`, `client_email`, `VITE_*SERVICE_ACCOUNT*` | **None.** Monitoring keys have no `VITE_` prefix and are read only by Cloud Functions. |
| Technical identifiers in the management interface | UI audit | **Removed.** No Firebase config, project IDs, service-account names, environment variables, console links or setup instructions remain in the interface. |
| Public Firebase web API keys (`AIza…`) in `.env.example` files of CMT / SeedwelHub / Xacheus-ai | Source review | Present, and by design: the Firebase web `apiKey` is a public project identifier, not a secret. It must still be restricted (see §3). |

## 2. Rotation guidance

No credential in this repository needs emergency rotation: no private key was
found in it, and nothing was moved into a client bundle. Recommended routine
hygiene:

1. **Rotate the four monitoring keys** once, after first deployment, so the keys
   in use were created specifically for PSE monitoring (and are not reused from
   any other integration). Create a new key → update the secret → redeploy
   functions → run `scripts/verify-monitoring.mjs` → delete the old key.
2. **Rotate immediately** if a key was ever pasted into a chat, ticket, document
   or commit — including any key shared while preparing this integration. A
   service-account key cannot be "un-shared".
3. Keep every monitoring service account at `roles/datastore.viewer` (plus
   `roles/monitoring.viewer` if metrics are added). Review IAM quarterly; PSE
   never needs a write role.
4. Delete unused keys: Google Cloud → IAM & Admin → Service Accounts → Keys.

## 3. Recommendations for the connected platforms

These belong to the source platforms, not this repository, but they affect the
data PSE reports on.

1. **Restrict the public web API keys** (Google Cloud → APIs & Services →
   Credentials) with HTTP-referrer restrictions for the production domains and
   Firebase App Check where available. Public web keys cannot be hidden, so
   restriction is the real control.
2. **SeedwelHub payout/commission fields.** Platform commission and seller
   payouts are not currently recorded in Firestore. Until they are, PSE reports
   processed value and states that commission is not recorded rather than
   estimating it. Recording a commission field per payment would make SeedwelHub
   revenue reportable.
3. **Xacheus and AI Secretary schemas.** Both are discovered at sync time. If
   they settle on permanent collection names, add them to
   `functions/src/monitoring/registry.js` so the mapping is explicit rather than
   convention-based.
4. **Keep admin-only collections admin-only in the source rules.** PSE's
   service account reads through the Admin SDK (security rules do not apply),
   so a source rule mistake cannot leak data to PSE — but it can leak it to that
   platform's own users.

## 4. Controls added by this integration

- Source handles are read-only proxies: `set`, `add`, `update`, `delete`,
  `batch`, `bulkWriter` and `runTransaction` throw before any request is made.
- One dedicated service account per business, per-project named Admin app, with
  a project-id check so a wrong key is rejected instead of reading the wrong
  database.
- Monitoring collections in `firestore.rules`: administrator read only,
  `allow write: if false` — the reporting copy cannot be edited from a browser
  or a direct client call.
- Every monitoring endpoint verifies the caller's administrator role from
  Firestore and writes an `auditLogs` entry (who, what business, which section,
  whether personal details were revealed).
- Personal details (email, phone) are masked by default; revealing them is an
  explicit, audited action.
- Manual refresh is rate limited per business; scheduled synchronization is
  incremental so source quotas are not exhausted.
