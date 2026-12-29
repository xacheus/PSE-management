# Business monitoring service accounts — environment variables

Each PSE portfolio business can have its own dedicated **monitoring service
account**, so PSE Businesses can check that business's health (e.g. Google
Cloud / Firebase Monitoring) with least-privilege, read-only credentials
instead of an owner's login. Every business uses the same variable pattern:

| Business | Variable |
| --- | --- |
| Xacheus | `PSE_XACHEUS_SERVICE_ACCOUNT_KEY` |
| SeedwelHub | `PSE_SEEDWELHUB_SERVICE_ACCOUNT_KEY` |
| CMT | `PSE_CMT_SERVICE_ACCOUNT_KEY` |
| AI Secretary | `PSE_AI_SECRETARY_SERVICE_ACCOUNT_KEY` |

> ⚠ A service-account key is a **full credential** (it contains a private
> key). These variables are **server-only**: they live in the Cloud Functions
> environment (`functions/.env` for local emulation, or Firebase Secret
> Manager / `gcloud` secrets when deployed) — templated in
> `functions/.env.example`. **Never** put them in the repo-root `.env.local` /
> `.env.example`, **never** prefix them with `VITE_` (Vite would ship them to
> every browser), and never commit a filled-in copy (`functions/.env*` is
> git-ignored). If one is ever pasted into a client variable or committed,
> treat it as compromised: disable/delete that key in Google Cloud and issue
> a new one.

---

## 1. Create one monitoring service account per business

In **each business's Google Cloud / Firebase project** (skip businesses that
don't need server-side monitoring yet — their variable simply stays empty):

1. **IAM & Admin → Service Accounts → Create service account**, e.g.
   `pse-monitoring` ("PSE monitoring").
2. Grant only read-only monitoring access, e.g. **Monitoring Viewer**
   (`roles/monitoring.viewer`) — never Owner/Editor, and never the default
   App Engine/Firebase service accounts.
3. **Keys → Add key → JSON** → download the key file. Store the download
   somewhere safe; it won't be offered again.

## 2. Set the variable (server side only)

The value is the key JSON as either single-line JSON or base64 of the file
(base64 is recommended in `.env` files — no quoting or newline problems):

```bash
# Example: SeedwelHub
PSE_SEEDWELHUB_SERVICE_ACCOUNT_KEY=$(base64 -w0 seedwelhub-monitoring.json)
```

Put each business's value in `functions/.env` (copy `functions/.env.example`)
for local emulation, or in **Secret Manager** for the deployed functions.
Values for businesses without monitoring stay empty — that's expected.

## 3. Deploy and verify

```bash
firebase deploy --only functions
```

Then open **Dashboard → System monitoring → Run checks**. One health row per
business reports:

- **OK** — key configured on the server and parses as a service-account key;
- **warn** — not set yet (the row names the exact `PSE_…_SERVICE_ACCOUNT_KEY`
  variable to fill in), or "not checked yet" before the first run;
- **bad** — set, but not valid service-account JSON/base64.

The browser never reads these variables itself. **Run checks** calls the
admin-only `businessMonitoringStatus` Cloud Function
(`functions/index.js`), which returns presence/format flags only
(`configured`, `validFormat`) — never key material, emails, or private keys.
If functions aren't deployed (or you're not an admin), the rows show
"not checked yet"; deploy `functions/` to enable the server check.

## Rotation

To rotate a business's key: create a new key for its monitoring service
account → update the matching `PSE_…_SERVICE_ACCOUNT_KEY` secret → redeploy
functions → confirm the row is OK → delete the old key in Google Cloud.
