# PSE Businesses — Pilots Sales Enterprise

**PSE Businesses** is the official headquarters platform of **Pilots Sales Enterprise**: a public
website presenting the PSE portfolio, plus a private, administrator-only management dashboard for
businesses, services, finances, customers, subscriptions, investments, users, reports and system
monitoring — being migrated to **Supabase Auth + PostgreSQL** as its central backend.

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
- **System monitoring · Firebase integrations · Settings**

Financial figures are **never invented**: dashboards show zeros/empty states until real records are
entered.

## Security model

- Every registration receives `role: "user"`. Only `role: "admin"` may open the dashboard.
- Role changes are verified by the backend (`setUserRole` Cloud Function) and enforced by
  `firestore.rules` — self-promotion is blocked at every layer and recorded in the audit log.
- Public reads are limited to portfolio content and published announcements; finance, customer,
  user and audit data are admin-only at the database level.

## Tech stack

React 18 · TypeScript · Vite · React Router · Firebase (Auth + Firestore + optional Functions) ·
Recharts · Lucide icons · hand-crafted CSS design system (fully responsive; only wide tables scroll
horizontally on small screens).

## Backend migration status

Supabase schema and browser-client foundation are introduced on the `feature/supabase-central-backend` branch. The existing store/authentication flow remains on Firebase until the application cutover and verification are completed. Follow [`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md); do not remove Firebase production resources yet.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
```

- **No Firebase config?** The app runs in clearly-labelled **local demo mode** (browser storage).
  Demo admin: `admin@psebusinesses.com` / `Admin@123` (shown on the sign-in page; demo only).
- **Production:** follow [`docs/FIREBASE_SETUP.md`](docs/FIREBASE_SETUP.md) — create the Firebase
  project, copy `.env.example` → `.env.local`, deploy `firestore.rules` and `functions/`,
  bootstrap the first admin, then seed the founding portfolio from the dashboard.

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
  lib/         types, formatting, seed portfolio, Firebase init, global store/auth
  components/  public & dashboard layouts, shared UI (modal, fields, badges)
  pages/public/     home, about, businesses, services, announcements, contact, auth
  pages/dashboard/  overview, finance, users, reports, monitoring, integrations…
functions/     setUserRole + onMessageCreated (deploy with Firebase tools)
firestore.rules  database-level security (roles, no self-promotion)
public/images/ temporary photography (replace with licensed brand imagery later)
docs/          FIREBASE_SETUP.md
```

## Deployment on Vercel

- **Framework:** Vite (auto-detected) · **Build command:** `npm run build` · **Output:** `dist`
- `vercel.json` in the repo root provides the SPA history rewrite, so deep links such as
  `/dashboard` and `/businesses/xacheus` work correctly.
- **Environment variables (required for Firebase mode):** in the Vercel project settings add the
  six `VITE_FIREBASE_*` variables from `.env.example` with the values from your Firebase project's
  web app config, then **redeploy** (Vite embeds env values at build time). Without them the
  deployment runs in clearly-labelled local demo mode.
- **Firebase authorized domains:** add your Vercel domain (and custom domain, if any) under
  Firebase console → Authentication → Settings → Authorized domains.
- After the first deployed build: register an account, set its `role` to `admin` once in Firestore
  (`users/{uid}`), sign in, and seed the founding portfolio from Dashboard → Businesses.

## Roadmap note

The official logo is integrated site-wide. Photography in `public/images/` (other than the logo)
is temporary placeholder imagery to be replaced with licensed brand assets over time.
