# AI Secretary — environment variables

AI Secretary is one of the PSE portfolio businesses (**Business
Communication & Automation**). Its configuration follows the same two-tier
pattern as Firebase in this repo: a few **public** values the browser is
allowed to see, and **server-only** values (including the provider API key)
that live only in the Cloud Functions environment.

> **The one rule that matters:** anything prefixed `VITE_` is embedded in the
> JavaScript bundle at build time and shipped to every visitor's browser.
> It is configuration, never a secret. The AI provider API key must therefore
> **never** be a `VITE_` variable — it has no `VITE_` prefix and is read only
> by the Cloud Functions (`functions/index.js`).

AI Secretary is **disabled by default**. Missing or incomplete values disable
the feature; nothing is invented and no key is ever exposed. You can confirm
the browser-side state any time in **Dashboard → Firebase integrations →
AI Secretary — environment**, and in **Dashboard → System monitoring**.

---

## 1. Public (client) variables — repo-root `.env.local`

Copy `.env.example` to `.env.local` (or set these in your host's environment
settings, e.g. Vercel) and fill in:

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_AI_SECRETARY_ENABLED` | No (default `false`) | Master switch for the AI Secretary UI in this build: `true` \| `false` |
| `VITE_AI_SECRETARY_ENDPOINT_URL` | Yes, when enabled | Public HTTPS endpoint the browser calls, e.g. the deployed Cloud Function URL `https://<region>-<project>.cloudfunctions.net/aiSecretaryChat`. A URL — never a key. |
| `VITE_AI_SECRETARY_MODEL` | No | Optional model identifier sent to the endpoint, e.g. `gpt-4o-mini`. Leave empty to use the server-side default. A model name is not a secret. |

```env
VITE_AI_SECRETARY_ENABLED=true
VITE_AI_SECRETARY_ENDPOINT_URL=https://us-central1-pse-businesses.cloudfunctions.net/aiSecretaryChat
VITE_AI_SECRETARY_MODEL=gpt-4o-mini
```

Restart the dev server / redeploy after changing these — Vite reads env
values at build time. The values are parsed in `src/lib/aiSecretary.ts`
(`aiSecretaryConfig`, `isAiSecretaryConfigured`, `getAiSecretaryStatus()`
→ `disabled` \| `missing-endpoint` \| `configured`) and typed in
`src/vite-env.d.ts`.

### 1b. AI Secretary's own Firebase project (optional, dedicated)

AI Secretary can run on its **own Firebase project**, separate from the
main PSE project. Fill these with that project's web app config
(Firebase console → Project settings → Your apps → Web app → `</>`):

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_AI_SECRETARY_FIREBASE_API_KEY` | No | Dedicated project `apiKey` (public identifier, not a secret) |
| `VITE_AI_SECRETARY_FIREBASE_AUTH_DOMAIN` | No | e.g. `pilot-sales-distribution.firebaseapp.com` |
| `VITE_AI_SECRETARY_FIREBASE_PROJECT_ID` | No | e.g. `pilot-sales-distribution` |
| `VITE_AI_SECRETARY_FIREBASE_STORAGE_BUCKET` | No | e.g. `pilot-sales-distribution.firebasestorage.app` |
| `VITE_AI_SECRETARY_FIREBASE_MESSAGING_SENDER_ID` | No | e.g. `729127273727` |
| `VITE_AI_SECRETARY_FIREBASE_APP_ID` | No | e.g. `1:729127273727:web:...` |
| `VITE_AI_SECRETARY_FIREBASE_MEASUREMENT_ID` | No | Analytics `measurementId`, e.g. `G-XXXXXXXXXX` |

```env
VITE_AI_SECRETARY_FIREBASE_API_KEY=AIza...
VITE_AI_SECRETARY_FIREBASE_AUTH_DOMAIN=pilot-sales-distribution.firebaseapp.com
VITE_AI_SECRETARY_FIREBASE_PROJECT_ID=pilot-sales-distribution
VITE_AI_SECRETARY_FIREBASE_STORAGE_BUCKET=pilot-sales-distribution.firebasestorage.app
VITE_AI_SECRETARY_FIREBASE_MESSAGING_SENDER_ID=729127273727
VITE_AI_SECRETARY_FIREBASE_APP_ID=1:729127273727:web:...
VITE_AI_SECRETARY_FIREBASE_MEASUREMENT_ID=G-XXXXXXXXXX
```

When these are empty, AI Secretary **falls back per-field to the main
`VITE_FIREBASE_*` values** — so a single-project deployment only needs
one set. When set, `src/lib/aiSecretaryFirebase.ts` initialises a
**named app** (`"ai-secretary"`, never colliding with the main default
app) and enables **Google Analytics** when a `measurementId` is present
(the equivalent of `initializeApp(firebaseConfig)` + `getAnalytics(app)`
from the Firebase web snippet). These values are public project
identifiers, not secrets — real security comes from Authentication +
Firestore Security Rules. Never commit `.env.local`; set the same
variables in your host's environment settings (e.g. Vercel) and
redeploy.

## 2. Server-only variables — `functions/` environment

Copy `functions/.env.example` to `functions/.env` for local emulation, or set
the same variables for the deployed functions (Firebase console, Secret
Manager, or `gcloud functions deploy … --set-env-vars`). `functions/.env*`
is git-ignored — never commit a filled-in copy.

| Variable | Required | Purpose |
| --- | --- | --- |
| `AI_SECRETARY_ENABLED` | Yes, to enable | Server-side master switch: `true` \| `false` |
| `AI_SECRETARY_API_KEY` | Yes, to call a provider | **Secret** provider API key. Server only — never in `.env.local`, never in Vercel client variables. Prefer Firebase Secret Manager for the deployed key. |
| `AI_SECRETARY_API_BASE_URL` | No (default `https://api.openai.com/v1`) | Base URL of any OpenAI-compatible provider API |
| `AI_SECRETARY_MODEL` | No (default `gpt-4o-mini`) | Server-side default model, used when the client sends none |
| `AI_SECRETARY_SYSTEM_PROMPT` | No | Optional system prompt defining the secretary's role/tone |
| `AI_SECRETARY_MAX_OUTPUT_TOKENS` | No (default `1024`) | Upper bound on reply length per request |
| `AI_SECRETARY_TEMPERATURE` | No (default `0.3` in the template) | Sampling temperature, `0` (deterministic) to `2` (creative) |

```env
AI_SECRETARY_ENABLED=true
AI_SECRETARY_API_KEY=sk-...
AI_SECRETARY_API_BASE_URL=https://api.openai.com/v1
AI_SECRETARY_MODEL=gpt-4o-mini
AI_SECRETARY_SYSTEM_PROMPT=
AI_SECRETARY_MAX_OUTPUT_TOKENS=1024
AI_SECRETARY_TEMPERATURE=0.3
```

The provider is intentionally **OpenAI-compatible**: point
`AI_SECRETARY_API_BASE_URL` at any compatible endpoint and the same variables
work unchanged. Deploy/redeploy the functions after changing server values:

```bash
firebase deploy --only functions
```

## 3. Verifying the setup

1. **Browser side:** Dashboard → Firebase integrations shows the AI Secretary
   status badge (`Configured` / `Enabled — endpoint missing` / `Disabled`),
   the enabled flag, endpoint URL, model, Firebase project (dedicated vs
   main-project fallback), app/Analytics state and masked API key for the
   current build. Dashboard → System monitoring has matching
   `AI Secretary` and `AI Secretary Firebase` health rows.
2. **Server side:** the admin-only callable `aiSecretaryStatus`
   (`functions/index.js`) returns `{ enabled, providerConfigured, model,
   maxOutputTokens, temperature }` — presence flags and limits only, never
   the API key. Non-admins are rejected, exactly like `setUserRole`.

## Troubleshooting

- **Status shows "Disabled"** — `VITE_AI_SECRETARY_ENABLED` is not `true` in
  this build. Set it in `.env.local` / your host's environment settings and
  rebuild/redeploy (values are baked in at build time).
- **Status shows "Enabled — endpoint missing"** — `VITE_AI_SECRETARY_ENABLED`
  is `true` but `VITE_AI_SECRETARY_ENDPOINT_URL` is empty. Set it to the
  deployed endpoint URL and rebuild.
- **Browser says configured, but requests fail** — check the server tier:
  `AI_SECRETARY_ENABLED=true` and a valid `AI_SECRETARY_API_KEY` must be set
  in the *functions* environment (not the repo-root `.env.local`), and the
  functions must have been redeployed since the change.
- **A key was ever placed in a `VITE_` variable or committed** — treat it as
  compromised: rotate it at the provider immediately, remove it from the
  client env, and redeploy. Client-exposed keys cannot be "unpublished".
