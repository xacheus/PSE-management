/**
 * PSE Businesses — source connections.
 *
 * Each connected business is initialised as its OWN named Firebase Admin
 * application, using that business's least-privilege read-only service account.
 * PSE's own project stays separate: the default app is never reused for a
 * source business, and a source app can never reach PSE data.
 *
 * Credentials live only in the server environment / Secret Manager:
 *   PSE_<BUSINESS>_SERVICE_ACCOUNT_KEY = service-account JSON (raw or base64)
 *
 * Nothing in this module returns key material to a caller. The only facts that
 * ever leave the server are `configured`, `validFormat` and the project id.
 */

const { initializeApp, getApp, getApps, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { readOnly } = require('./readOnly');
const { BUSINESSES } = require('./registry');

/** Normalise a service-account value: raw JSON, base64 JSON, or escaped JSON. */
function parseServiceAccount(rawValue) {
  const raw = String(rawValue || '').trim();
  if (!raw) return { configured: false, validFormat: false, account: null };

  const candidates = [raw];
  if (!raw.startsWith('{')) {
    try {
      const decoded = Buffer.from(raw, 'base64').toString('utf8');
      if (decoded && decoded !== raw) candidates.push(decoded);
    } catch {
      /* not base64 */
    }
  }

  for (const candidate of candidates) {
    try {
      let text = candidate;
      if (text.startsWith('"') && text.endsWith('"')) text = JSON.parse(text);
      const parsed = JSON.parse(text);
      if (
        parsed &&
        parsed.type === 'service_account' &&
        typeof parsed.client_email === 'string' &&
        typeof parsed.private_key === 'string'
      ) {
        return { configured: true, validFormat: true, account: parsed };
      }
    } catch {
      /* try next candidate */
    }
  }
  return { configured: true, validFormat: false, account: null };
}

function credentialStatus(business) {
  const { configured, validFormat } = parseServiceAccount(process.env[business.credentialEnv]);
  return { configured, validFormat };
}

/**
 * Return a guarded Firestore handle for a business, or a reason it is
 * unavailable. Cached per named app so a warm function instance reuses it.
 */
function sourceFor(business) {
  const { account, configured, validFormat } = parseServiceAccount(process.env[business.credentialEnv]);
  if (!configured) {
    return { db: null, reason: 'No read-only credential is configured for this business.' };
  }
  if (!validFormat || !account) {
    return { db: null, reason: 'The stored credential for this business could not be read.' };
  }
  if (account.project_id && account.project_id !== business.projectId) {
    return {
      db: null,
      reason: `The credential belongs to project "${account.project_id}", not the expected "${business.projectId}".`,
    };
  }

  const appName = `pse-monitor-${business.slug}`;
  const existing = getApps().find((app) => app.name === appName);
  const app = existing || initializeApp({ credential: cert(account), projectId: business.projectId }, appName);

  // Defence in depth: even the handle the engine receives cannot write.
  const db = readOnly(getFirestore(app), `${business.shortName} (${business.projectId})`);
  return { db, reason: null };
}

function connectionsStatus() {
  return BUSINESSES.map((business) => ({
    slug: business.slug,
    name: business.name,
    projectId: business.projectId,
    ...credentialStatus(business),
  }));
}

module.exports = { parseServiceAccount, credentialStatus, sourceFor, connectionsStatus, getApp };
