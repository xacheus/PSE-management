/**
 * PSE Businesses — monitoring API (callable functions).
 *
 * Every endpoint here is administrator-only, read-only with respect to source
 * businesses, and audit-logged. The browser never receives credentials, source
 * project internals or raw personal data unless an administrator explicitly
 * reveals it (which is itself audited).
 */

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { getFirestore } = require('firebase-admin/firestore');
const { BUSINESS_BY_SLUG, BUSINESSES } = require('./registry');
const { sourceFor, connectionsStatus } = require('./connections');
const { createEngine, COL } = require('./engine');
const N = require('./normalize');

const SECTIONS = {
  users: { collection: COL.users, orderBy: 'registeredAt', label: 'People' },
  payments: { collection: COL.payments, orderBy: 'occurredAt', label: 'Payment records' },
  ledger: { collection: COL.ledger, orderBy: 'occurredAt', label: 'Money movements' },
  revenue: { collection: COL.revenue, orderBy: 'occurredAt', label: 'Company revenue' },
  expenses: { collection: COL.expenses, orderBy: 'occurredAt', label: 'Costs' },
  subscriptions: { collection: COL.subscriptions, orderBy: 'startedAt', label: 'Subscriptions' },
  activity: { collection: COL.activity, orderBy: 'occurredAt', label: 'Activity' },
  catalogue: { collection: COL.catalogue, orderBy: 'syncedAt', label: 'Catalogue' },
};

const MANUAL_SYNC_COOLDOWN_MS = 60 * 1000;

/**
 * Keep expected callable errors intact, but turn an unexpected exception into
 * a safe, actionable response. The detailed exception stays in Cloud Functions
 * logs; it must not become a generic browser error or leak credentials.
 */
function jsonSafe(value, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value === undefined || typeof value === 'bigint' || typeof value === 'function' || typeof value === 'symbol') {
    return null;
  }
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (typeof value !== 'object') return null;

  if (typeof value.toDate === 'function') {
    try {
      return jsonSafe(value.toDate(), seen);
    } catch {
      return null;
    }
  }
  if (typeof value.path === 'string' && typeof value.id === 'string' && typeof value.collection === 'function') {
    return value.path;
  }
  if (seen.has(value)) return null;
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.map((entry) => jsonSafe(entry, seen));
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
      if (key === '__proto__') continue;
      out[key] = jsonSafe(entry, seen);
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

// Pin every callable to one explicit region. The web app calls
// getFunctions(app, FUNCTIONS_REGION) with the same value (default
// 'us-central1', overridable via VITE_FIREBASE_FUNCTIONS_REGION). Without an
// explicit region on either side, the deployment and the browser can silently
// disagree about where the functions live — the browser then gets a 404 and
// reports "Business monitoring could not be reached" even though the
// functions deployed successfully somewhere else.
const MONITORING_REGION = 'us-central1';

/**
 * A manual refresh runs the same full sync as the scheduled job, which is
 * budgeted 540 seconds (functions/index.js) — but a callable's default
 * timeout is only 60 seconds, and the browser's callable client gives up at
 * 70 seconds. A first sync (no cursor yet) of a business with many
 * collections routinely exceeds 60 seconds, so Refresh always failed with
 * a deadline/unavailable error and no snapshot was ever stored. Read
 * callables get a shorter budget; Refresh gets 300s (512MiB to hold a sync
 * in flight), matched by a longer client-side timeout in
 * src/lib/monitoring.ts.
 */
const READ_TIMEOUT_SECONDS = 120;
const SYNC_TIMEOUT_SECONDS = 300;

function monitoringOnCall(handler, options = {}) {
  return onCall(
    { region: MONITORING_REGION, timeoutSeconds: READ_TIMEOUT_SECONDS, ...options },
    async (request) => {
      try {
        return jsonSafe(await handler(request));
      } catch (err) {
        if (err instanceof HttpsError) throw err;
        console.error('[monitoring] unhandled callable error', err);
        throw new HttpsError(
          'internal',
          'The monitoring service could not complete this request. Please try again.',
        );
      }
    },
  );
}

function centralDb() {
  return getFirestore();
}

async function requireAdmin(request) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'You must be signed in.');
  const snap = await centralDb().collection('users').doc(request.auth.uid).get();
  const role = snap.exists ? snap.data().role : null;
  if (role !== 'admin') {
    throw new HttpsError('permission-denied', 'Only PSE administrators can open business monitoring.');
  }
  return { uid: request.auth.uid, email: request.auth.token.email || request.auth.uid };
}

async function audit(actor, action, target, details) {
  try {
    await centralDb().collection('auditLogs').add({
      actorEmail: actor.email,
      action,
      target,
      details: details || '',
      createdAt: new Date().toISOString(),
    });
  } catch {
    /* auditing must never break a read */
  }
}

function engine() {
  return createEngine({ central: centralDb(), sourceFor });
}

/* --------------------------------------------------------------- read APIs */

function maskUser(row, reveal) {
  if (reveal) return row;
  return { ...row, email: N.maskEmail(row.email), phone: N.maskPhone(row.phone) };
}

async function fetchSection(slug, section, options) {
  const meta = SECTIONS[section];
  if (!meta) throw new HttpsError('invalid-argument', 'Unknown monitoring section.');

  const db = centralDb();
  const limit = Math.min(200, Math.max(1, Number(options.limit) || 50));
  const search = String(options.search || '').trim().toLowerCase();
  const status = String(options.status || '').trim();

  // Filtering by source business plus one time field keeps the query on a
  // single composite index. Status and text filters are applied in memory over
  // the returned page, so no extra index is required.
  const buildQuery = () =>
    db.collection(meta.collection).where('sourceBusiness', '==', slug).orderBy(meta.orderBy, 'desc');

  const rows = [];
  let cursor = options.cursor ? new Date(options.cursor) : null;
  let lastValue = null;
  let pages = 0;
  const maxPages = search || status ? 6 : 1;

  while (pages < maxPages && rows.length < limit) {
    let query = buildQuery();
    if (cursor) query = query.startAfter(cursor);
    let snap;
    try {
      snap = await query.limit(search ? Math.max(limit, 100) : limit).get();
    } catch (err) {
      throw new HttpsError(
        'failed-precondition',
        `The monitoring index for ${meta.label.toLowerCase()} is not ready yet. Try again shortly.`,
      );
    }
    pages += 1;
    if (snap.empty) break;

    snap.forEach((doc) => {
      const data = { id: doc.id, ...doc.data() };
      lastValue = data[meta.orderBy] || lastValue;
      if (status && data.status !== status) return;
      if (search && !matchesSearch(data, search)) return;
      rows.push(section === 'users' ? maskUser(data, options.revealPersonal) : data);
    });

    const lastDoc = snap.docs[snap.docs.length - 1];
    const next = lastDoc ? lastDoc.get(meta.orderBy) : null;
    if (!next) break;
    cursor = next && typeof next.toDate === 'function' ? next.toDate() : next;
    if (snap.size < (search ? Math.max(limit, 100) : limit)) break;
  }

  let total = null;
  try {
    total = (await db.collection(meta.collection).where('sourceBusiness', '==', slug).count().get()).data().count;
  } catch {
    total = null;
  }

  return {
    section,
    label: meta.label,
    rows: rows.slice(0, limit),
    total,
    nextCursor: rows.length >= limit && cursor ? new Date(cursor).toISOString() : null,
  };
}

function matchesSearch(data, search) {
  const haystack = [
    data.displayName,
    data.transactionRef,
    data.description,
    data.summary,
    data.event,
    data.plan,
    data.method,
    data.rawStatus,
    data.sourceDocId,
    data.name,
    data.category,
    data.payerRef,
    data.payeeRef,
    data.email,
    data.phone,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return haystack.includes(search);
}

exports.monitoringOverview = monitoringOnCall(async (request) => {
  const actor = await requireAdmin(request);
  const result = await engine().overview();

  const recentJobs = await centralDb()
    .collection(COL.jobs)
    .orderBy('startedAt', 'desc')
    .limit(12)
    .get()
    .then((snap) => snap.docs.map((doc) => doc.data()))
    .catch(() => []);

  await audit(actor, 'monitoring.overview.view', 'all businesses');
  return { ok: true, ...result, recentJobs };
});

exports.monitoringBusiness = monitoringOnCall(async (request) => {
  const actor = await requireAdmin(request);
  const slug = String(request.data?.slug || '');
  const business = BUSINESS_BY_SLUG[slug];
  if (!business) throw new HttpsError('invalid-argument', 'Unknown business.');

  const db = centralDb();
  const [connectionSnap, metricsSnap] = await Promise.all([
    db.collection(COL.connections).doc(slug).get(),
    db.collection(COL.metrics).doc(slug).get(),
  ]);

  const section = String(request.data?.section || 'users');
  const payload = await fetchSection(slug, section, {
    limit: request.data?.limit,
    cursor: request.data?.cursor,
    search: request.data?.search,
    status: request.data?.status,
    revealPersonal: request.data?.revealPersonal === true,
  });

  await audit(
    actor,
    'monitoring.business.view',
    business.name,
    `${section}${request.data?.search ? ` · search "${request.data.search}"` : ''}${
      request.data?.revealPersonal ? ' · personal details revealed' : ''
    }`,
  );

  return {
    ok: true,
    business: {
      slug,
      name: business.name,
      shortName: business.shortName,
      sector: business.sector,
      website: business.website,
      currency: business.currency,
      readOnly: true,
    },
    connection: connectionSnap.exists ? connectionSnap.data() : null,
    metrics: metricsSnap.exists ? metricsSnap.data() : null,
    ...payload,
  };
});

/** Database monitoring: collections, counts, latest timestamps, health. */
exports.monitoringDatabase = monitoringOnCall(async (request) => {
  const actor = await requireAdmin(request);
  const slug = String(request.data?.slug || '');
  const business = BUSINESS_BY_SLUG[slug];
  if (!business) throw new HttpsError('invalid-argument', 'Unknown business.');

  const connectionSnap = await centralDb().collection(COL.connections).doc(slug).get();
  const connection = connectionSnap.exists ? connectionSnap.data() : null;
  await audit(actor, 'monitoring.database.view', business.name);
  return { ok: true, slug, connection };
});

exports.monitoringSyncNow = monitoringOnCall(
  async (request) => {
    const actor = await requireAdmin(request);
    const slug = String(request.data?.slug || '');
    const business = BUSINESS_BY_SLUG[slug];
    if (!business) throw new HttpsError('invalid-argument', 'Unknown business.');

    const db = centralDb();
    const recent = await db.collection(COL.jobs).where('business', '==', slug).limit(20).get().catch(() => null);

    if (recent && !recent.empty) {
      const last = recent.docs
        .map((doc) => doc.data())
        .sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')))[0];
      if (last && last.startedAt && Date.now() - new Date(last.startedAt).getTime() < MANUAL_SYNC_COOLDOWN_MS) {
        throw new HttpsError(
          'resource-exhausted',
          'A refresh for this business just ran. Please wait a moment before refreshing again.',
        );
      }
    }

    let result;
    try {
      result = await engine().syncBusiness(slug, { mode: 'manual', requestedBy: actor.email });
    } catch (err) {
      // Expected refresh failures (source unreachable, central snapshot busy,
      // …) must reach the administrator as the real reason, not as a bare
      // internal error. The message contains no credential material — the
      // engine already records the same reasons in syncJobs/lastError.
      console.error('[monitoring] manual sync failed', err);
      const reason = String((err && err.message) || 'Unknown error').slice(0, 300);
      throw new HttpsError(
        'unavailable',
        `Refresh could not finish: ${reason} Please try again in a moment.`,
      );
    }
    await audit(actor, 'monitoring.sync.manual', business.name, `status: ${result.status}`);
    return { ok: true, result };
  },
  { timeoutSeconds: SYNC_TIMEOUT_SECONDS, memory: '512MiB' },
);

/** Administrator records the exchange rates used for USD consolidation. */
exports.monitoringSaveExchangeRates = monitoringOnCall(async (request) => {
  const actor = await requireAdmin(request);
  const ratesInput = request.data?.rates;
  if (!ratesInput || typeof ratesInput !== 'object') {
    throw new HttpsError('invalid-argument', 'A rate per currency is required.');
  }

  const rates = {};
  const asOf = new Date().toISOString();
  for (const [code, value] of Object.entries(ratesInput)) {
    const currency = String(code).toUpperCase().slice(0, 8);
    const rate = Number(typeof value === 'object' ? value.rate : value);
    if (!currency || !Number.isFinite(rate) || rate <= 0) continue;
    rates[currency] = { rate, asOf };
  }
  if (!Object.keys(rates).length) {
    throw new HttpsError('invalid-argument', 'Enter at least one positive exchange rate.');
  }

  await centralDb()
    .collection(COL.settings)
    .doc('exchangeRates')
    .set({ base: 'USD', rates, updatedAt: asOf, updatedBy: actor.email }, { merge: true });

  await audit(actor, 'monitoring.fx.update', 'USD reporting rates', Object.keys(rates).join(', '));
  return { ok: true, rates, updatedAt: asOf };
});

/**
 * Read-only capability report used by the connections screen. Returns only
 * whether a business is connected — never credential details.
 */
exports.monitoringConnections = monitoringOnCall(async (request) => {
  await requireAdmin(request);
  return { ok: true, businesses: connectionsStatus() };
});

/**
 * Consolidated financial reporting across every connected business.
 * Revenue is read from confirmed company-revenue records only; every figure
 * keeps its original currency and is also converted to USD using the recorded
 * rates, with the conversion timestamp reported alongside.
 */
exports.monitoringFinance = monitoringOnCall(async (request) => {
  await requireAdmin(request);
  const db = centralDb();
  const engineInstance = engine();
  const fx = await engineInstance.loadFx();
  const snapshot = await engineInstance.overview();

  const monthly = [];
  const byCurrency = {};
  const byBusiness = [];
  const years = new Map();

  for (const business of BUSINESSES) {
    const rows = await engineInstance.readAllRows(COL.revenue, business.slug, 4000);
    const months = new Map();
    let businessUsd = 0;
    let businessNative = 0;
    let businessRate = null;

    for (const row of rows) {
      if (row.status !== 'confirmed') continue;
      const amount = Number(row.amount) || 0;
      if (!amount) continue;
      const currency = String(row.currency || business.currency).toUpperCase();
      const usd = engineInstance.convertToUsd(amount, currency, fx);

      const detail = byCurrency[currency] || { currency, amount: 0, usd: 0, fxRate: null, fxAsOf: null, fxMissing: false };
      detail.amount = N.round2(detail.amount + amount);
      if (usd === null) detail.fxMissing = true;
      else detail.usd = N.round2(detail.usd + usd);
      const rateEntry = fx.rates[currency];
      detail.fxRate = currency === (fx.base || 'USD') ? 1 : rateEntry ? Number(typeof rateEntry === 'object' ? rateEntry.rate : rateEntry) : null;
      detail.fxAsOf = (typeof rateEntry === 'object' && rateEntry.asOf) || fx.updatedAt || null;
      byCurrency[currency] = detail;

      if (usd !== null) businessUsd = N.round2(businessUsd + usd);
      if (currency === business.currency) {
        businessNative = N.round2(businessNative + amount);
        businessRate = detail.fxRate;
      }

      const when = String(row.occurredAt || row.syncedAt || '').slice(0, 7);
      if (!when.match(/^\d{4}-\d{2}$/)) continue;
      const year = when.slice(0, 4);
      const yearBucket = years.get(year) || { year, usd: 0, count: 0 };
      yearBucket.count += 1;
      if (usd !== null) yearBucket.usd = N.round2(yearBucket.usd + usd);
      years.set(year, yearBucket);
      const bucket = months.get(when) || { month: when, usd: 0, count: 0 };
      bucket.count += 1;
      if (usd !== null) bucket.usd = N.round2(bucket.usd + usd);
      months.set(when, bucket);
    }

    byBusiness.push({
      slug: business.slug,
      name: business.name,
      shortName: business.shortName,
      currency: business.currency,
      revenueUsd: businessUsd,
      revenueNative: businessNative,
      fxRate: businessRate,
      revenueRecords: rows.length,
      monthly: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)),
    });
    for (const bucket of months.values()) {
      monthly.push({ ...bucket, slug: business.slug, shortName: business.shortName });
    }
  }

  const months = [...new Set(monthly.map((row) => row.month))].sort().slice(-12);
  const timeline = months.map((month) => {
    const entry = { month };
    for (const business of byBusiness) {
      const found = business.monthly.find((row) => row.month === month);
      entry[business.slug] = found ? found.usd : 0;
    }
    return entry;
  });

  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    fx,
    totals: snapshot.totals,
    connections: snapshot.connections.map((c) => ({
      slug: c.slug,
      name: c.name,
      shortName: c.shortName,
      currency: c.currency,
      status: c.status,
      lastSyncAt: c.lastSyncAt || null,
    })),
    byBusiness,
    byYear: [...years.values()].sort((a, b) => a.year.localeCompare(b.year)),
    byCurrency: Object.values(byCurrency),
    timeline,
  };
});
