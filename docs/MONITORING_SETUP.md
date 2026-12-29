# Business monitoring — technical setup

> **Development documentation.** None of the setup steps or identifiers on this
> page appear in the management interface. Administrators see business
> information only: connection status, data freshness, records and reports.

PSE Businesses monitors four connected companies through **read-only** service
accounts and keeps a structured reporting copy in PSE's own Firestore. The
original business databases are never written to.

| Business | Source project | Website |
| --- | --- | --- |
| CMT Chama Mobility Transport | `cmt-97eeb` | https://cmt-psi-nine.vercel.app/ |
| Xacheus Social Platform | `xacheus-7c98b` | https://xacheus.com/ |
| SeedwelHub Marketplace | `phiko-trading` | https://seedwelhub.vercel.app/ |
| AI Secretary | `pilot-sales-distribution` | https://ai-assistant-platform-eta.vercel.app/ |

---

## 1. Architecture

```
        ┌───────────────────────── PSE project (own Firebase project) ─────────────────────────┐
        │  Cloud Functions (Node 20)                                                          │
        │    monitoringScheduledSync  every 15 minutes                                        │
        │    monitoringOverview / monitoringBusiness / monitoringDatabase / monitoringFinance  │
        │    monitoringSyncNow / monitoringConnections / monitoringSaveExchangeRates           │
        │            │  firebase-admin (separate NAMED app per business, read-only guard)      │
        │            ▼                                                                        │
        │  Central reporting copy: businessConnections, businessMetrics, monitoredUsers,       │
        │  paymentRecords, financialTransactions, revenueRecords, expenseRecords,              │
        │  monitoredSubscriptions, activityRecords, monitoredCatalogue, integrationHealth,     │
        │  syncJobs, syncState, auditLogs                                                      │
        └────────────────────────────────────────────────────────────────────────────────────┘
                    │ (read only, incremental)                 ▲ (never written)
                    ▼                                          │
   cmt-97eeb · xacheus-7c98b · phiko-trading · pilot-sales-distribution
```

PSE's own project is completely separate: the default Admin app only reaches
PSE data, and each source project is initialised as its own named app
(`pse-monitor-<slug>`). A source handle can never read PSE collections, and a
PSE handle can never write a source collection.

## 2. Read-only controls (defence in depth)

1. **Code level — `functions/src/monitoring/readOnly.js`.** Every source handle
   is wrapped in a proxy that removes `set`, `add`, `create`, `update`, `delete`,
   `batch`, `bulkWriter`, `runTransaction`, `recursiveDelete` and transaction
   commits. A write attempt throws `pse/read-only-violation` before any network
   call. Reads (`get`, `where`, `orderBy`, `limit`, `startAfter`, `count`,
   `listCollections`) are the only reachable operations.
2. **Identity level — IAM.** Each business gets a dedicated service account with
   read-only roles only (`roles/datastore.viewer`, optionally
   `roles/monitoring.viewer`). Never Owner, Editor or the default App Engine /
   Firebase service accounts.
3. **Interface level.** Monitoring pages have no edit controls; every endpoint
   is administrator-only and audits each access in `auditLogs`. If the callable
   is unreachable, read-only views may use the same admin-only central snapshot
   directly and record that fallback in `auditLogs`; they never contact a source.
4. **Database level.** `firestore.rules` makes every monitoring collection
   `allow read: if isAdmin(); allow write: if false;` — a client cannot create,
   edit or delete a reporting record, so totals cannot be tampered with.

Tests in `functions/test/monitoring.test.js` assert the guard blocks all write
paths, including writes reached through query results.

## 3. Credentials

One secret per business, in the **functions** environment (or Secret Manager):

| Variable | Project |
| --- | --- |
| `PSE_CMT_SERVICE_ACCOUNT_KEY` | `cmt-97eeb` |
| `PSE_XACHEUS_SERVICE_ACCOUNT_KEY` | `xacheus-7c98b` |
| `PSE_SEEDWELHUB_SERVICE_ACCOUNT_KEY` | `phiko-trading` |
| `PSE_AI_SECRETARY_SERVICE_ACCOUNT_KEY` | `pilot-sales-distribution` |

Values are the key JSON, either raw single-line JSON or base64 of the file:

```bash
# 1. In the SOURCE project's Google Cloud console (not PSE's):
#    IAM & Admin → Service Accounts → Create service account  e.g. "pse-readonly-monitor"
#    Grant ONLY:  Cloud Datastore Viewer  (roles/datastore.viewer)
#    Keys → Add key → JSON → download once.

# 2. Store it server-side (Secret Manager recommended):
base64 -w0 pse-readonly-monitor.json        # for .env files
firebase functions:secrets:set PSE_CMT_SERVICE_ACCOUNT_KEY

# 3. Deploy:
firebase deploy --only functions,firestore:rules,firestore:indexes
```

Rules:
- Never put these in `.env.local`, `.env.example`, Vercel client variables or
  anything prefixed `VITE_`.
- Never commit `functions/.env*` (already git-ignored).
- The credential's `project_id` must match the business's project; the server
  rejects a mismatched key instead of reading the wrong database.

## 4. What is mapped, per business

Mappings come from each platform's own source code and security rules — not
from guesses. Collections that PSE has no reporting category for are still
discovered, counted and listed under **Database** as “counted only”; they are
never reinterpreted.

### CMT (`xacheus/CMT`)

| Source collection | Reporting category |
| --- | --- |
| `users`, `drivers` | People (passengers, drivers) |
| `bookings` | Rides + activity |
| `deliveries` | Deliveries + activity |
| `payments` | Payment records (money source) |
| `withdrawals` | Custody — driver withdrawals |
| `wallets`, `wallet_transactions` | Custody — balances and movements |
| `driver_locations` | Presence (`isOnline` count only) |
| `audit_logs`, `notifications`, `support_tickets`, `complaints`, `ratings`, `vehicles` | Activity |
| everything else (`pricing_rules`, `places`, `routes`, …) | Counted only |

CMT revenue policy: **commission only**. A driver's fare belongs to the driver;
the recorded `commission` on a completed booking is CMT revenue. Driver earnings
and withdrawals stay custody.

### SeedwelHub (`xacheus/seedwelhub`)

| Source collection | Reporting category |
| --- | --- |
| `users`, `businesses`, `customers` | People (seller/buyer roles) |
| `products`, `services`, `categories` | Catalogue |
| `orders` | Orders + activity |
| `payments` | Payment records (money source) |
| `paymentProofs`, `receipts` | Evidence linked to a payment (never double counted) |
| `paymentDisputes` | Refunds/disputes |
| `invoices`, `subscriptions`, `promotions` | Billing, subscriptions, promotions |
| `reviews`, `supportTickets`, `auditLogs`, `adminActions`, `orderItems` | Activity |

SeedwelHub revenue policy: **commission only**. Seller sales are seller income;
SeedwelHub records no commission field in its current schema, so the group report
shows processed value and states that platform commission is not recorded — it is
never invented.

### Xacheus (`xacheus.com`) and AI Secretary (`pilot-sales-distribution`)

Neither platform publishes a schema, so the engine **discovers every collection**
at sync time and classifies by naming convention (`users`, `subscriptions`,
`verificationPayments`, `adCampaigns`, `creatorWithdrawals`, `wallets`,
`invoices`, `usageRecords`, …). Unmatched collections are listed and counted.

Revenue policy: **direct**. Confirmed payments for the platform's own products
(subscriptions, verification, advertising, invoices, and payments with no
third-party payee) count as revenue. Creator earnings, wallets and withdrawals
remain custody. If the source has no payments collection, subscriptions and
invoices become the money source.

## 5. Synchronisation

- **Scheduled:** `monitoringScheduledSync`, every 15 minutes (`Africa/Lusaka`).
- **Manual:** Refresh on any monitoring page, rate-limited to one refresh per
  business per minute.
- **Incremental:** each collection keeps a cursor in `syncState/<business>__<collection>`
  using `updatedAt` (falling back to `createdAt`). Only documents newer than the
  cursor are read. The cursor field is validated against a real page, because
  Firestore silently hides documents missing an `orderBy` field.
- **Bounded:** page size 200, up to 8 pages per collection per run (3 on the
  first run), so a scheduled run cannot download an entire database.
- **Duplicate prevention:** every imported document is written with the
  deterministic id `<business>__<collection>__<sourceDocId>` using a merge. The
  same source record can never produce two reporting rows.
- **Cost control:** the interface never triggers a source read. Pages read the
  central snapshot; “Refresh” is the only source-touching action.
- **Failure handling:** a failed collection is recorded in `syncJobs` and
  `integrationHealth`, keeps its previous data, and is retried on the next run.
  The scheduled function retries once.

## 6. Verification

### 6.1 Offline tests (no credentials)

```bash
cd functions
npm ci
npm test
```

18 tests cover: read-only guard (including bypass attempts), source
traceability, duplicate prevention across repeated syncs, incremental cursors,
multi-page first-sync pagination, bookkeeping-write failures,
revenue rules (pending excluded, wallets/payouts/withdrawals never revenue),
USD consolidation with recorded rates only, unconfigured businesses reporting
zero, SeedwelHub mapping, schema classification, PII masking and project
separation.

### 6.2 Live verification (requires the real keys)

```bash
cd functions && npm ci
node ../scripts/verify-monitoring.mjs          # all four businesses
node ../scripts/verify-monitoring.mjs cmt      # one business
node ../scripts/verify-monitoring.mjs --json   # machine readable
```

It lists each source collection with its document count, reads a sample
document and prints the **exact** failure for anything unreachable:

| Symptom | Missing requirement |
| --- | --- |
| `PERMISSION_DENIED` | Grant `roles/datastore.viewer` to the service account on that source project |
| `NOT_FOUND` / API disabled | Enable Cloud Firestore API in the source project, or the credential's project is wrong |
| `invalid_grant` / decoder error | Key revoked, rotated or malformed → issue a new JSON key, update the secret |
| collection lists but a read fails | Security rules on the **source** project deny that collection to the service account; add a read-only IAM role (rules do not apply to Admin SDK reads, so this usually means the key is from another project) |
| credential project mismatch | Use the key created in that business's own project |

### 6.3 In the management interface

1. **Business connections** — each business shows Connected / Needs attention /
   Not connected, last sync time, freshness, collections available.
2. **Monitoring centre** — recent runs, errors, consolidated totals.
3. **Business → Database** — every collection with document counts, latest
   record timestamp and read status.

## 7. Reporting rules (enforced in `engine.js`)

- Company revenue = confirmed commission / platform fee / direct platform sales.
- Pending payments are reported separately and never counted as collected.
- Refunds are reported and subtracted from revenue.
- Wallet balances, driver earnings, seller payouts and creator earnings are
  custody of other people's money and are never company revenue.
- Gross processed value is labelled as volume, never revenue.
- Each business has exactly one money source, so a payment and its order cannot
  both be counted.
- Original currencies are preserved on every record. USD consolidation uses
  rates recorded by an administrator at **Group finance → Original currencies**
  (`settings/exchangeRates`), with the rate date shown. No rate, no conversion —
  the interface says “Rate not recorded”.

## 8. Collections created in PSE's own project

| Collection | Purpose |
| --- | --- |
| `businessConnections` | Per-business status, last sync, collection inventory |
| `businessMetrics` | Latest computed snapshot per business |
| `monitoredUsers` | People/accounts (email and phone masked in lists) |
| `paymentRecords` | Payment/transaction records with source metadata |
| `financialTransactions` | Every money movement (revenue, volume, pending, refund, withdrawal, payout, wallet) |
| `revenueRecords` | Confirmed company revenue only |
| `expenseRecords` | Operating costs and usage costs |
| `monitoredSubscriptions` | Subscriptions and renewals (kept separate from PSE's own `subscriptions` records) |
| `activityRecords` | Registration, order, ride, delivery, review and audit events |
| `monitoredCatalogue` | Products, services and listings |
| `integrationHealth` | Availability, freshness and errors per business |
| `syncJobs` | One document per synchronization run |
| `syncState` | Incremental cursors per business collection |
| `auditLogs` | Existing audit trail — now also records monitoring access |

Existing PSE collections (`businesses`, `services`, `transactions`,
`subscriptions`, `investments`, `customers`, `announcements`, `messages`,
`notifications`, `users`, `settings`) are unchanged and remain editable by
administrators, because they are PSE's own records rather than imported ones.

Every imported record carries: `sourceBusiness`, `sourceBusinessName`,
`sourceProject`, `sourceCollection`, `sourcePath`, `sourceDocId`,
`sourceCreatedAt`, `sourceUpdatedAt`, `syncedAt`, `currency`, `amount`,
`status`, `rawStatus` and a `recordHash`.

## 9. Troubleshooting

- **“The monitoring service is temporarily unavailable — the Cloud Functions may be restarting…”**
  on **Refresh** only (reads still show the last snapshot) — the manual sync outran the callable
  time limit. A callable's defaults are 60s server-side (`timeoutSeconds`) and 70s in the browser
  SDK, while a first sync of a business with many collections takes longer; the scheduled job for
  the same work is budgeted 540s. `monitoringSyncNow` is therefore pinned to 300s/512MiB
  server-side (`functions/src/monitoring/api.js`) with a matching 330s client timeout
  (`SYNC_CALL_TIMEOUT_MS` in `src/lib/monitoring.ts`), collections sync a few at a time, and
  first-sync pages advance correctly instead of re-reading page one. Fix for an older deployment:
  redeploy **both** sides — `firebase deploy --project <VITE_FIREBASE_PROJECT_ID> --only functions`
  and a fresh website build — then Refresh again. If the server now reports a concrete reason
  (for example a source permission or credential problem), that text is shown in the interface
  and recorded in `syncJobs`/`integrationHealth`.
- **“Business monitoring could not be reached…”** — the browser's callable request did not return a
  valid response. The three usual causes, in order:
  1. **Region mismatch.** The functions pin `us-central1` server-side (`functions/index.js`,
     `functions/src/monitoring/api.js`) and the web app calls the same region
     (`FUNCTIONS_REGION` in `src/lib/firebase.ts`, default `us-central1`). If the functions were
     deployed from an older build, or `VITE_FIREBASE_FUNCTIONS_REGION` was set to something
     else, every monitoring call 404s. Fix: redeploy the functions (below) and leave
     `VITE_FIREBASE_FUNCTIONS_REGION` empty unless you deliberately pin a different region on
     **both** sides, then rebuild/redeploy the website.
  2. **Wrong project.** The functions must be deployed to the **same** project as the web app's
     `VITE_FIREBASE_PROJECT_ID`. Deploy explicitly against it:
     `firebase deploy --project <VITE_FIREBASE_PROJECT_ID> --only functions,firestore:rules,firestore:indexes`
     after setting the server-only credentials.
  3. **Functions not deployed / failing to start.** Verify with `firebase functions:list` (all
     `monitoring*` functions present in `us-central1`) and check the Functions logs for a startup
     error. Requires the Blaze plan.
  Read-only pages recover from the existing central snapshot directly when a callable is
  unreachable, and exchange-rate saving falls back to an admin-only direct write — so a functions
  outage no longer blanks those screens. **Refresh** (pulling fresh records from a source business)
  always requires the deployed functions, because source credentials exist only on the server.
- **“Not connected”** — no key in the functions environment for that business.
- **“Needs attention”** — open the business → Database. Collections with a read
  problem also record the reason in `integrationHealth`.
- **Totals are zero with records present** — the source records no commission
  (see §4) or the USD rate is not recorded. Both are stated in the interface.
- **Index error in payments view** — deploy the composite indexes:
  `firebase deploy --only firestore:indexes`.
- **Refresh says “just ran”** — manual refresh has a 60-second cooldown per
  business to protect source quotas.
