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
