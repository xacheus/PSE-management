/**
 * PSE Businesses — secure backend functions (optional but recommended).
 *
 * Deploy with:  firebase deploy --only functions
 * Requires:     Blaze (pay-as-you-go) plan for callable functions & triggers
 *               beyond the free quotas.
 *
 * 1) setUserRole (callable)
 *    The only supported server-side path for changing a user's role.
 *    - Verifies the caller is signed in AND an administrator (Firestore doc).
 *    - Rejects self-promotion / self-demotion.
 *    - Writes users/{uid}.role in Firestore (the app's source of truth).
 *    - Syncs a matching custom claim { role, admin } for other backends.
 *    - Writes an auditLogs entry.
 *    The web app calls this first and falls back to a direct Firestore
 *    update (still rules-enforced) if functions are not deployed yet.
 *
 * 2) onMessageCreated (Firestore trigger)
 *    Turns public contact-form submissions into admin notifications.
 *
 * 3) aiSecretaryStatus (callable, admins only)
 *    Reports whether AI Secretary is configured on the server from the
 *    AI_SECRETARY_* environment variables (see functions/.env.example).
 *    It returns enabled/model/limits only — never the API key, which is a
 *    server-only secret that must never be prefixed with VITE_ or shipped
 *    to the browser. The matching public client variables are
 *    VITE_AI_SECRETARY_* in the repo-root .env.example.
 *
 * 4) businessMonitoringStatus (callable, admins only)
 *    Reports, per PSE business, whether its monitoring service-account key
 *    (PSE_<BUSINESS>_SERVICE_ACCOUNT_KEY in the server environment — see
 *    functions/.env.example) is configured and parses as a service-account
 *    JSON key. Returns presence/validity flags only — never key material.
 */

const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');

initializeApp();
const db = getFirestore();
const auth = getAuth();

async function getRole(uid) {
  const snap = await db.collection('users').doc(uid).get();
  if (!snap.exists) return null;
  return snap.data().role || 'user';
}

exports.setUserRole = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'You must be signed in.');
  }
  const callerUid = request.auth.uid;
  const callerRole = await getRole(callerUid);
  if (callerRole !== 'admin') {
    throw new HttpsError('permission-denied', 'Only PSE administrators can change user roles.');
  }

  const { uid: targetUid, role } = request.data || {};
  if (!targetUid || typeof targetUid !== 'string') {
    throw new HttpsError('invalid-argument', 'Missing target user id.');
  }
  if (!['user', 'admin'].includes(role)) {
    throw new HttpsError('invalid-argument', 'Role must be "user" or "admin".');
  }
  if (targetUid === callerUid) {
    throw new HttpsError('failed-precondition', 'For security, you cannot change your own role.');
  }

  const targetRef = db.collection('users').doc(targetUid);
  const targetSnap = await targetRef.get();
  if (!targetSnap.exists) {
    throw new HttpsError('not-found', 'Target user profile was not found.');
  }
  const targetEmail = targetSnap.data().email || targetUid;

  await targetRef.update({ role, roleUpdatedAt: FieldValue.serverTimestamp() });
  await auth.setCustomUserClaims(targetUid, { role, admin: role === 'admin' });
  await db.collection('auditLogs').add({
    actorEmail: request.auth.token.email || callerUid,
    action: 'user.role.change',
    target: targetEmail,
    details: `Role set to "${role}" via Cloud Function`,
    createdAt: new Date().toISOString(),
  });

  return { ok: true, uid: targetUid, role };
});

// AI Secretary (Business Communication & Automation) — server-side config.
// These AI_SECRETARY_* variables are read only here, on the server; the
// browser only ever sees the public VITE_AI_SECRETARY_* values (see
// src/lib/aiSecretary.ts). The API key is never returned to any client.
function aiSecretaryServerConfig() {
  const parseBoolean = (value) =>
    ['true', '1', 'yes', 'on'].includes(String(value || '').trim().toLowerCase());
  const parsePositiveInt = (value, fallback) => {
    const parsed = Number.parseInt(String(value || ''), 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
  };
  const parseTemperature = (value) => {
    if (value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 && parsed <= 2 ? parsed : null;
  };

  return {
    enabled: parseBoolean(process.env.AI_SECRETARY_ENABLED),
    // Presence flag only — the key itself never leaves the server.
    providerConfigured: Boolean((process.env.AI_SECRETARY_API_KEY || '').trim()),
    model: (process.env.AI_SECRETARY_MODEL || '').trim(),
    maxOutputTokens: parsePositiveInt(process.env.AI_SECRETARY_MAX_OUTPUT_TOKENS, 1024),
    temperature: parseTemperature(process.env.AI_SECRETARY_TEMPERATURE),
  };
}

exports.aiSecretaryStatus = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'You must be signed in.');
  }
  const callerRole = await getRole(request.auth.uid);
  if (callerRole !== 'admin') {
    throw new HttpsError('permission-denied', 'Only PSE administrators can view AI Secretary status.');
  }
  return { ok: true, aiSecretary: aiSecretaryServerConfig() };
});

// Business monitoring service accounts — per-business, server-only secrets.
// Each PSE_XACHEUS_/SEEDWELHUB_/CMT_/AI_SECRETARY_SERVICE_ACCOUNT_KEY holds a
// dedicated least-privilege monitoring service account JSON key (raw
// single-line JSON or base64 of the key file). These are full credentials:
// they live only in the functions environment / Secret Manager, are never
// prefixed VITE_, and are never returned to any client — only the
// configured/validFormat flags below leave the server.
const BUSINESS_SERVICE_ACCOUNTS = [
  { business: 'xacheus', envVar: 'PSE_XACHEUS_SERVICE_ACCOUNT_KEY' },
  { business: 'seedwelhub', envVar: 'PSE_SEEDWELHUB_SERVICE_ACCOUNT_KEY' },
  { business: 'cmt', envVar: 'PSE_CMT_SERVICE_ACCOUNT_KEY' },
  { business: 'ai-secretary', envVar: 'PSE_AI_SECRETARY_SERVICE_ACCOUNT_KEY' },
];

function serviceAccountKeyStatus(rawValue) {
  const raw = String(rawValue || '').trim();
  if (!raw) return { configured: false, validFormat: false };

  const candidates = [raw];
  try {
    const decoded = Buffer.from(raw, 'base64').toString('utf8');
    if (decoded && decoded !== raw) candidates.push(decoded);
  } catch {
    /* Not base64 — the raw candidate above is what matters. */
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (
        parsed &&
        parsed.type === 'service_account' &&
        typeof parsed.client_email === 'string' &&
        typeof parsed.private_key === 'string'
      ) {
        return { configured: true, validFormat: true };
      }
    } catch {
      /* Try the next candidate format. */
    }
  }
  return { configured: true, validFormat: false };
}

exports.businessMonitoringStatus = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'You must be signed in.');
  }
  const callerRole = await getRole(request.auth.uid);
  if (callerRole !== 'admin') {
    throw new HttpsError('permission-denied', 'Only PSE administrators can view business monitoring status.');
  }
  return {
    ok: true,
    businesses: BUSINESS_SERVICE_ACCOUNTS.map(({ business, envVar }) => ({
      business,
      envVar,
      ...serviceAccountKeyStatus(process.env[envVar]),
    })),
  };
});

exports.onMessageCreated = onDocumentCreated('messages/{messageId}', async (event) => {
  const message = event.data?.data();
  if (!message) return;
  await db.collection('notifications').add({
    title: 'New contact message',
    body: `${message.name || 'Visitor'} — ${message.subject || 'General enquiry'}`,
    kind: 'message',
    read: false,
    createdAt: new Date().toISOString(),
  });
});
