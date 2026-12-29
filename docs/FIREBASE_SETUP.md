# Connecting PSE Businesses to Firebase

PSE Businesses runs in two modes:

| Mode | When | Data |
| --- | --- | --- |
| **Local demo mode** | No Firebase config in `.env.local` | Stored only in the current browser (`localStorage`). Clearly labelled in the dashboard. For preview/evaluation only. |
| **Firebase mode (production)** | `VITE_FIREBASE_*` values present at build time | Firebase Authentication + Cloud Firestore, protected by `firestore.rules`. |

> **Never launch production in local demo mode.** Demo accounts and data exist only in one browser,
> and the demo administrator shortcut (see below) must never be reachable by real users.

> **Current status:** the Firebase project **`pse-management`** is created and its web config is
> connected via `.env.local` (gitignored — set the same values as environment variables on any other
> host). Remaining go-live steps: enable Email/Password authentication, create the Firestore database
> if needed, deploy `firestore.rules`, bootstrap the first administrator, then seed the founding
> portfolio from the dashboard. Until those are done, previews may show friendly empty states.

---

## 1. Create the Firebase project

1. Go to the [Firebase console](https://console.firebase.google.com) and create a project
   (suggested ID: `pse-businesses`).
2. _(Optional)_ Enable Google Analytics.

## 2. Enable Authentication

1. **Authentication → Sign-in method → Email/Password → Enable.**
2. That is the only sign-in provider the site uses. Every registration creates an account whose
   Firestore profile is forced to `role: "user"` (enforced by security rules — the client cannot
   register as an admin).

## 3. Create Firestore

1. **Build → Firestore Database → Create database** → choose *production mode* (you will deploy the
   rules from this repo in step 5).
2. No collections need to be created by hand. The app creates documents in:
   `businesses`, `services`, `transactions`, `subscriptions`, `investments`, `customers`,
   `announcements`, `messages`, `notifications`, `auditLogs`, `users`, and `settings/main`.

## 4. Add the web-app config

1. **Project settings → Your apps → Web app (`</>`)** → register the app → copy the config values.
2. In the repo root, copy `.env.example` to `.env.local` and fill it in:

   ```env
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=pse-businesses
   VITE_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
   VITE_FIREBASE_MESSAGING_SENDER_ID=...
   VITE_FIREBASE_APP_ID=1:...:web:...
   ```

3. Restart the dev server (or rebuild/redeploy). Vite reads env values at build time.
4. Verify in **Dashboard → Firebase integrations**: mode should read *Firebase (live)*, and
   “Test connection” should report healthy.

> The Firebase web config values are_project identifiers, not privileged secrets. Real security comes
> from Authentication + Firestore Security Rules. **Never** commit service-account keys.

## 5. Deploy the security rules

```bash
npm install -g firebase-tools   # once
firebase login
firebase deploy --only firestore:rules
```

`firestore.rules` in the repo root enforces:

- **Public read** — businesses, services, announcements, settings (the public website).
- **Messages** — anyone may *create* a contact message; only admins may read/modify/delete them.
- **Users** — you can read/update only your own safe fields (`displayName`, `lastLoginAt`).
  Creating your profile with any role other than `user` is rejected.
- **No self-promotion** — even an admin cannot change their own `role`; only another admin (or the
  Cloud Function below) can change someone else's role.
- **Admin-only** — transactions, subscriptions, investments, customers, notifications, audit logs,
  and all writes to public content.

## 6. Deploy the Cloud Functions (recommended)

```bash
cd functions && npm install && cd ..
firebase deploy --only functions
```

Requires the **Blaze plan** (callable functions/triggers beyond free quota).

- **`setUserRole`** (callable) — verifies the caller is an admin, rejects self-changes, writes
  `users/{uid}.role`, syncs the custom claim `{ role, admin }`, and writes an audit entry.
  The web app calls this first; if functions aren't deployed it falls back to a rules-enforced
  direct Firestore update (still admin-only, still no self-promotion).
- **`onMessageCreated`** — creates an admin notification for each contact-form message.

## 7. Bootstrap the first administrator

There is intentionally **no default admin password in production**:

1. Register the owner account on the public site (`/register`).
2. **Firestore → `users` → that document → set `role` to `admin`** (one-time console action), *or*
   have an existing admin promote via the function/API.
3. The user gains dashboard access immediately — the app subscribes to the profile document, so no
   re-login is needed. (Custom claims sync via the function/token refresh for other backends.)

From then on, all promotions happen in **Dashboard → User management**, are confirmation-gated, and
are written to the audit log.

## 8. Seed the founding portfolio

With Firebase connected and signed in as an admin, open
**Dashboard → Businesses → “Add founding portfolio”** (or Dashboard → Firebase integrations).
This writes Xacheus, SeedwelHub, CMT and AI Secretary, starter services, the welcome announcement
and default settings. Financial collections start **empty by design** — records are added as real
business activity occurs.

## 9. Deploy the website

```bash
npm run build
firebase deploy --only hosting
```

`firebase.json` already configures Hosting with an SPA rewrite, so deep links like `/dashboard`
work. Any static host works too — just ensure history-API fallback to `index.html`, and set the same
`VITE_FIREBASE_*` values in that host's environment settings before building.

**On Vercel:** the repo includes `vercel.json` (SPA rewrite). In the Vercel project settings add the
six `VITE_FIREBASE_*` environment variables (Production — and Preview if desired), redeploy so the
values are baked into the build, and add your Vercel domain under Firebase console →
Authentication → Settings → Authorized domains.

---

## Collection reference

| Collection | Public read | Admin write | Notes |
| --- | --- | --- | --- |
| `businesses` | ✅ | ✅ | Portfolio businesses (name, slug, sector, image, features…) |
| `services` | ✅ | ✅ | Belong to a business (`businessId`) |
| `announcements` | ✅ | ✅ | `published` controls public visibility |
| `settings/main` | ✅ | ✅ | Platform name, tagline, support email, currency |
| `messages` | ❌ | ✅ | Contact form; `create` allowed for anyone with valid shape |
| `users/{uid}` | self/admin | rules | `role` is `user` or `admin`; `suspended` blocks sign-in in-app |
| `transactions` | ❌ | ✅ | Revenue/expense records with business, category, date |
| `subscriptions` | ❌ | ✅ | Plans, billing cycle, status |
| `investments` | ❌ | ✅ | Investor, business, amount, status |
| `customers` | ❌ | ✅ | CRM records (separate from login accounts) |
| `notifications` | ❌ | ✅ | Admin alerts (also created by `onMessageCreated`) |
| `auditLogs` | ❌ | ✅ | Append-only admin action trail (dashboard UI never edits/deletes) |

## Troubleshooting

- **“Missing or insufficient permissions” in the dashboard** — you are not an admin yet (see step 7),
  or rules were never deployed (step 5). Check the document `users/{your-uid}` has `role: "admin"`.
- **App still says “Local demo mode”** — `.env.local` is missing/incomplete or the dev server/host was
  built before the values were set. Restart/rebuild after editing env vars.
- **Role changed but access didn't update** — the app listens to the profile document, so it should be
  instant. If you rely on custom claims elsewhere, the user must refresh their ID token (sign out/in,
  or `getIdToken(true)` in your code).
- **Contact messages arrive but no notification appears** — deploy `functions` (step 6). Messages
  themselves are always saved and visible under Customers → Messages.

## Local demo mode reference

With no Firebase config, the app seeds a demo administrator for evaluation:

- Email: `admin@psebusinesses.com` · Password: `Admin@123`

This exists **only** in browser storage on that one device and is removed automatically once a real
Firebase config is provided. Never use these credentials for anything real.
