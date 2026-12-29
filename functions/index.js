/**
 * PSE Businesses — secure backend.
 *
 * Deploy with:  firebase deploy --only functions
 *
 * 1) Role management and contact notifications (unchanged)
 *    setUserRole / onMessageCreated keep the platform's own access control and
 *    admin notification behaviour exactly as before.
 *
 * 2) Business monitoring (new)
 *    Read-only synchronisation of the four connected businesses into PSE's own
 *    Firestore. Sources are reached through separate named Firebase Admin
 *    applications with least-privilege read-only service accounts, guarded by
 *    functions/src/monitoring/readOnly.js. Source databases are never written.
 *
 *    Scheduled:  monitoringScheduledSync   every 15 minutes
 *    On demand:  monitoringOverview, monitoringBusiness, monitoringDatabase,
 *                monitoringSyncNow, monitoringConnections,
 *                monitoringSaveExchangeRates   (all administrator only)
 *
 *    See docs/MONITORING_SETUP.md for the server-side credential setup. The
 *    management interface never shows keys, project internals or setup steps.
 */

const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');

const { createEngine } = require('./src/monitoring/engine');
const { sourceFor } = require('./src/monitoring/connections');
const monitoringApi = require('./src/monitoring/api');

// PSE's own project — the only project this default app can reach.
initializeApp();
const db = getFirestore();
const auth = getAuth();

async function getRole(uid) {
  const snap = await db.collection('users').doc(uid).get();
  if (!snap.exists) return null;
  return snap.data().role || 'user';
}

// Pin browser-called functions to the same explicit region the web app uses
// (see FUNCTIONS_REGION in src/lib/firebase.ts — default 'us-central1').
// A region mismatch is the classic cause of "could not be reached" errors:
// the function exists, but the browser is calling a different region.
exports.setUserRole = onCall({ region: 'us-central1' }, async (request) => {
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
    details: `Role set to "${role}"`,
    createdAt: new Date().toISOString(),
  });

  return { ok: true, uid: targetUid, role };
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

/* ------------------------------------------------------------------ monitoring */

/** Scheduled read-only synchronisation of every connected business. */
exports.monitoringScheduledSync = onSchedule(
  {
    schedule: 'every 15 minutes',
    timeZone: 'Africa/Lusaka',
    timeoutSeconds: 540,
    memory: '512MiB',
    retryCount: 1,
  },
  async () => {
    const engine = createEngine({ central: db, sourceFor });
    const results = await engine.syncAll({ mode: 'scheduled' });
    console.log(
      '[monitoring] scheduled sync',
      results.map((r) => `${r.business}:${r.status}`).join(' '),
    );
  },
);

/** Manual refresh from the management interface (administrator only). */
exports.monitoringSyncNow = monitoringApi.monitoringSyncNow;
exports.monitoringOverview = monitoringApi.monitoringOverview;
exports.monitoringBusiness = monitoringApi.monitoringBusiness;
exports.monitoringDatabase = monitoringApi.monitoringDatabase;
exports.monitoringFinance = monitoringApi.monitoringFinance;
exports.monitoringConnections = monitoringApi.monitoringConnections;
exports.monitoringSaveExchangeRates = monitoringApi.monitoringSaveExchangeRates;
