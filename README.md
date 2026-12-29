# PSE Businesses — Pilots Sales Enterprise

**PSE Businesses** is the official headquarters platform of **Pilots Sales Enterprise**: a public
website presenting the PSE portfolio, plus a private, administrator-only management dashboard for
businesses, services, finances, customers, subscriptions, investments, users, reports and **live
monitoring of every connected business** — backed by **Firebase Authentication + Cloud Firestore**.

> **Branding:** the official PSE logo (deep-teal knot mark) is integrated in the header, footer,
> dashboard sidebar, sign-in pages and favicon. Palette: logo teal `#358192`, black `#171717`,
> white `#FFFFFF`, light grey `#F4F4F4` (red is retained only for destructive/error states).

## Portfolio

| Business | Sector |
| --- | --- |
| **Xacheus** | Social Networking Platform |
| **SeedwelHub** | Online Marketplace |
| **CMT** | Transportation & Delivery |
| **AI Secretary** | Business Communication & Automation |

New businesses can be added from the dashboard at any time. Each business application stays
independent and connects through secure integrations.

## Public website

- Homepage with portfolio, services and latest announcements
- About PSE Businesses · Our businesses (with per-business pages) · Services
- Public announcements · Contact form (messages land in the admin dashboard)
- Optional customer account registration (Firebase Auth; role `user` by default)

## Private dashboard (admins only)

- **Executive overview** — KPIs and charts computed live from stored records
- **Business & service management** — full CRUD reflected on the public site instantly
- **Financial management** — revenue, expenses and transactions with monthly charts + CSV export
- **Subscriptions · Investments · Customers** (with contact-message inbox)
- **User management** — Firestore-backed roles; admins promote others, nobody promotes themselves
- **Announcements · Notifications · Audit logs** (every admin action recorded)
- **Reports** — per-business performance, category/monthly breakdowns, CSV/JSON exports, print
- **Business monitoring** — open CMT, Xacheus, SeedwelHub or AI Secretary to inspect their genuine
  users, payments, transactions, activity and database collections (read-only, searchable, exportable)
- **Monitoring centre · Business connections** — sync status, freshness, record volumes and health
- **Group finance** — consolidated confirmed revenue, costs, refunds, pending payments and custody
  of other people's money, in original currencies and USD at recorded rates
- **Settings**

Financial figures are **never invented**: dashboards show zeros/empty states until real records are
entered.

## Security model

- Every registration receives `role: "user"`. Only `role: "admin"` may open the dashboard.
- Role changes are verified by the backend (`setUserRole` Cloud Function) and enforced by
  `firestore.rules` — self-promotion is blocked at every layer and recorded in the audit log.
- Public reads are limited to portfolio content and published announcements; finance, customer,
  user and audit data are admin-only at the database level.
- **Business monitoring is read-only.** Each connected business is read through a dedicated
  least-privilege service account and a read-only guard that removes every write operation from the
  source handle. PSE never creates, edits, approves, deletes or pays out anything in a source
  business, and monitoring collections in PSE's own database are `allow write: if false` for clients.
- Personal details are masked by default; revealing them and viewing monitoring reports are audited.

## Tech stack

React 18 · TypeScript · Vite · React Router · Firebase (Auth + Firestore + optional Functions) ·
Recharts · Lucide icons · hand-crafted CSS design system (fully responsive; only wide tables scroll
horizontally on small screens).

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
```

- **Firebase is required:** Authentication and Firestore are the only authentication and database backends.
  Missing or incomplete configuration disables sign-in and database operations; there is no browser-storage fallback or default admin account.
- **Production:** follow [`docs/FIREBASE_SETUP.md`](docs/FIREBASE_SETUP.md) — create the Firebase
  project, copy `.env.example` → `.env.local`, deploy `firestore.rules` and `functions/`,
  bootstrap the first admin, then add verified business records from the dashboard.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Dev server on `0.0.0.0:5173` |
| `npm run build` | Type-check + production build to `dist/` |
| `npm run preview` | Preview the production build |
| `firebase deploy --only firestore:rules,hosting` | Deploy rules + website |

## Project structure

```
src/
  lib/         types, formatting, UI defaults, Firebase init, AI Secretary config, global store/auth
  components/  public & dashboard layouts, shared UI (modal, fields, badges)
  pages/public/     home, about, businesses, services, announcements, contact, auth
  pages/dashboard/  overview, finance, users, reports, monitoring, integrations…
functions/     setUserRole + onMessageCreated + aiSecretaryStatus + businessMonitoringStatus (deploy with Firebase tools)
firestore.rules  database-level security (roles, no self-promotion)
public/images/ current brand assets and optional business photography
docs/          FIREBASE_SETUP.md · AI_SECRETARY_SETUP.md · MONITORING_SETUP.md · SECURITY_AUDIT.md
scripts/       verify-monitoring.mjs (live read-only verification of each business connection)
functions/     secure backend: roles, notifications, scheduled incremental business monitoring
functions/test monitoring unit tests (npm test inside functions/)
```

## Deployment on Vercel

- **Framework:** Vite (auto-detected) · **Build command:** `npm run build` · **Output:** `dist`
- `vercel.json` in the repo root provides the SPA history rewrite, so deep links such as
  `/dashboard` and `/businesses/xacheus` work correctly.
- **Environment variables (required for Firebase mode):** in the Vercel project settings add the
  six `VITE_FIREBASE_*` variables from `.env.example` with the values from your Firebase project's
  web app config, then **redeploy** (Vite embeds env values at build time). Without them the
  deployment disables authentication and database operations until valid configuration is supplied.
- **Business monitoring (server-side):** deploy `functions/` (scheduled sync) and the Firestore
  rules/indexes. Each business's read-only service-account key is set only in the functions
  environment (`functions/.env.example` / Secret Manager) — never as a client/`VITE_` variable.
  Verify with `node scripts/verify-monitoring.mjs`. See
  [`docs/MONITORING_SETUP.md`](docs/MONITORING_SETUP.md) and
  [`docs/SECURITY_AUDIT.md`](docs/SECURITY_AUDIT.md).
- **AI Secretary variables (optional, disabled by default):** add the public `VITE_AI_SECRETARY_*`
  variables from `.env.example` (`VITE_AI_SECRETARY_ENABLED`, `VITE_AI_SECRETARY_ENDPOINT_URL`,
  `VITE_AI_SECRETARY_MODEL`) to enable the AI Secretary client in a build. The provider API key is
  a **server-only** secret (`AI_SECRETARY_API_KEY` in `functions/.env.example`, read by the Cloud
  Functions) — never add it to Vercel/client variables, where `VITE_` values are shipped to the
  browser. See [`docs/AI_SECRETARY_SETUP.md`](docs/AI_SECRETARY_SETUP.md).
- **Firebase authorized domains:** add your Vercel domain (and custom domain, if any) under
  Firebase console → Authentication → Settings → Authorized domains.
- After the first deployed build: register an account, set its `role` to `admin` once in Firestore
  (`users/{uid}`), sign in, and add verified business records from Dashboard → Businesses.

## Roadmap note

The PSE logo is integrated site-wide. Business images are optional and use image URLs supplied through Firestore; no sample businesses or welcome announcements are generated automatically.
