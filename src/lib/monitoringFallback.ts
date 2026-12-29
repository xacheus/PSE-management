// Read-only fallback for the central monitoring snapshot.
//
// The callable API is the normal path because it also audits access. If the
// function is unavailable, an administrator can still read the same PSE-owned
// collections directly: firestore.rules already restricts them to admins and
// denies every browser write. Source businesses are never contacted here.

import type { FirebaseHandles } from './firebase';
import type {
  BusinessConnection,
  BusinessDetail,
  BusinessMetrics,
  FinanceReport,
  MonitorSection,
  MonitoringOverview,
  MonitoringRow,
  SectionQuery,
} from './monitoring';

export interface MonitoringBusinessMeta {
  slug: string;
  name: string;
  shortName: string;
  sector: string;
  website: string;
  currency: string;
}

const SECTIONS: Record<MonitorSection, { collection: string; orderBy: string; label: string }> = {
  users: { collection: 'monitoredUsers', orderBy: 'registeredAt', label: 'People' },
  payments: { collection: 'paymentRecords', orderBy: 'occurredAt', label: 'Payment records' },
  ledger: { collection: 'financialTransactions', orderBy: 'occurredAt', label: 'Money movements' },
  revenue: { collection: 'revenueRecords', orderBy: 'occurredAt', label: 'Company revenue' },
  expenses: { collection: 'expenseRecords', orderBy: 'occurredAt', label: 'Costs' },
  subscriptions: { collection: 'monitoredSubscriptions', orderBy: 'startedAt', label: 'Subscriptions' },
  activity: { collection: 'activityRecords', orderBy: 'occurredAt', label: 'Activity' },
  catalogue: { collection: 'monitoredCatalogue', orderBy: 'syncedAt', label: 'Catalogue' },
};

const SEARCH_FIELDS = [
  'displayName',
  'transactionRef',
  'description',
  'summary',
  'event',
  'plan',
  'method',
  'rawStatus',
  'sourceDocId',
  'name',
  'category',
  'payerRef',
  'payeeRef',
  'email',
  'phone',
];

/** Convert Firestore values to data that is safe for React and JSON. */
function plain(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value === undefined || typeof value === 'bigint' || typeof value === 'function' || typeof value === 'symbol') {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (typeof value !== 'object') return null;

  const object = value as {
    toDate?: () => Date;
    path?: unknown;
    id?: unknown;
    collection?: unknown;
    latitude?: unknown;
    longitude?: unknown;
  };
  if (typeof object.toDate === 'function') {
    try {
      return plain(object.toDate(), seen);
    } catch {
      return null;
    }
  }
  if (typeof object.path === 'string' && typeof object.id === 'string' && typeof object.collection === 'function') {
    return object.path;
  }
  if (typeof object.latitude === 'number' && typeof object.longitude === 'number') {
    return { latitude: object.latitude, longitude: object.longitude };
  }
  if (seen.has(object)) return null;
  seen.add(object);
  try {
    if (Array.isArray(value)) return value.map((entry) => plain(entry, seen));
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      // Avoid prototype pollution if an imported source document contains this
      // key. It is not a useful monitoring field in any case.
      if (key === '__proto__') continue;
      out[key] = plain(entry, seen);
    }
    return out;
  } finally {
    seen.delete(object);
  }
}

function record(value: unknown): Record<string, unknown> | null {
  const converted = plain(value);
  return converted && typeof converted === 'object' && !Array.isArray(converted)
    ? (converted as Record<string, unknown>)
    : null;
}

function numberValue(value: unknown, fallback = 0): number {
  const converted = Number(value);
  return Number.isFinite(converted) ? converted : fallback;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function isoValue(value: unknown): string | null {
  const converted = plain(value);
  if (typeof converted === 'string' || typeof converted === 'number') {
    const date = new Date(converted);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  return null;
}

function timeValue(value: unknown): number | null {
  const iso = isoValue(value);
  if (!iso) return null;
  const time = new Date(iso).getTime();
  return Number.isFinite(time) ? time : null;
}

async function readDocument(
  h: FirebaseHandles,
  collection: string,
  id: string,
): Promise<Record<string, unknown> | null> {
  const snap = await h.fs.getDoc(h.fs.doc(h.db, collection, id));
  return snap.exists() ? record(snap.data()) : null;
}

async function readRows(h: FirebaseHandles, collection: string, slug: string): Promise<MonitoringRow[]> {
  // A single equality filter uses Firestore's automatic single-field index.
  // Sorting and pagination happen in memory, so a missing composite index
  // cannot make the fallback fail.
  const query = h.fs.query(
    h.fs.collection(h.db, collection),
    h.fs.where('sourceBusiness', '==', slug),
  );
  const snap = await h.fs.getDocs(query);
  return snap.docs.map((doc) => ({
    id: doc.id,
    ...(record(doc.data()) || {}),
  })) as MonitoringRow[];
}

function maskEmail(value: unknown): string {
  const email = value === null || value === undefined ? '' : String(value).trim().slice(0, 320);
  if (!email) return '';
  const at = email.indexOf('@');
  if (at < 1) return `${email.slice(0, 1)}•••`;
  const name = email.slice(0, at);
  return `${name.slice(0, 1)}${'•'.repeat(Math.max(2, Math.min(6, name.length - 1)))}@${email.slice(at + 1)}`;
}

function maskPhone(value: unknown): string {
  const phone = value === null || value === undefined ? '' : String(value).trim().slice(0, 40);
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 2) return '••';
  return `${'•'.repeat(Math.max(3, digits.length - 2))}${digits.slice(-2)}`;
}

function matchesSearch(row: MonitoringRow, search: string): boolean {
  if (!search) return true;
  const haystack = SEARCH_FIELDS.map((field) => row[field])
    .filter((value) => value !== null && value !== undefined && typeof value !== 'object')
    .join(' ')
    .toLowerCase();
  return haystack.includes(search);
}

function findBusiness(businesses: MonitoringBusinessMeta[], slug: string): MonitoringBusinessMeta {
  const business = businesses.find((entry) => entry.slug === slug);
  if (!business) throw new Error('Unknown business.');
  return business;
}

async function recentJobs(h: FirebaseHandles): Promise<MonitoringOverview['recentJobs']> {
  try {
    const query = h.fs.query(
      h.fs.collection(h.db, 'syncJobs'),
      h.fs.orderBy('startedAt', 'desc'),
      h.fs.limit(12),
    );
    const snap = await h.fs.getDocs(query);
    return snap.docs.map((doc) => record(doc.data()) || {}) as unknown as MonitoringOverview['recentJobs'];
  } catch {
    try {
      const snap = await h.fs.getDocs(h.fs.collection(h.db, 'syncJobs'));
      return snap.docs
        .map((doc) => record(doc.data()) || {})
        .sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')))
        .slice(0, 12) as unknown as MonitoringOverview['recentJobs'];
    } catch {
      return [];
    }
  }
}

/** Read the same consolidated overview as monitoringOverview, without a function call. */
export async function readOverviewSnapshot(
  h: FirebaseHandles,
  businesses: MonitoringBusinessMeta[],
): Promise<MonitoringOverview & { ok: boolean }> {
  const [fxDocument, jobs] = await Promise.all([
    readDocument(h, 'settings', 'exchangeRates').catch(() => null),
    recentJobs(h),
  ]);
  const fxData = fxDocument || {};
  const fx = {
    base: typeof fxData.base === 'string' ? fxData.base : 'USD',
    rates: record(fxData.rates) || {},
    updatedAt: isoValue(fxData.updatedAt),
  } as MonitoringOverview['fx'];

  const connections: BusinessConnection[] = [];
  for (const business of businesses) {
    const [connection, metrics] = await Promise.all([
      readDocument(h, 'businessConnections', business.slug),
      readDocument(h, 'businessMetrics', business.slug),
    ]);
    const lastSyncAt = isoValue(connection?.lastSyncAt);
    const lastSyncTime = lastSyncAt ? new Date(lastSyncAt).getTime() : null;
    const freshnessMinutes =
      lastSyncTime !== null && Number.isFinite(lastSyncTime)
        ? Math.max(0, Math.round((Date.now() - lastSyncTime) / 60000))
        : null;
    connections.push({
      ...(connection || {}),
      ...business,
      status: (connection?.status as BusinessConnection['status']) || 'awaiting-first-sync',
      readOnly: true,
      lastSyncAt,
      freshnessMinutes,
      collections: Array.isArray(connection?.collections)
        ? (plain(connection.collections) as BusinessConnection['collections'])
        : [],
      metrics: metrics as BusinessMetrics | null,
    });
  }

  const totals: MonitoringOverview['totals'] = {
    companyRevenueUsd: 0,
    grossVolumeUsd: 0,
    pendingUsd: 0,
    refundsUsd: 0,
    withdrawalsUsd: 0,
    payoutsUsd: 0,
    walletBalancesUsd: 0,
    expensesUsd: 0,
    netRevenueUsd: 0,
    users: 0,
  };
  for (const connection of connections) {
    const money = connection.metrics?.usdTotal || {};
    totals.companyRevenueUsd = round2(totals.companyRevenueUsd + numberValue(money.companyRevenue));
    totals.grossVolumeUsd = round2(totals.grossVolumeUsd + numberValue(money.grossVolume));
    totals.pendingUsd = round2(totals.pendingUsd + numberValue(money.pending));
    totals.refundsUsd = round2(totals.refundsUsd + numberValue(money.refunds));
    totals.withdrawalsUsd = round2(totals.withdrawalsUsd + numberValue(money.withdrawals));
    totals.payoutsUsd = round2(totals.payoutsUsd + numberValue(money.payouts));
    totals.walletBalancesUsd = round2(totals.walletBalancesUsd + numberValue(money.walletBalances));
    totals.expensesUsd = round2(totals.expensesUsd + numberValue(money.expenses));
    totals.users += numberValue(connection.metrics?.users?.total);
  }
  totals.netRevenueUsd = round2(totals.companyRevenueUsd - totals.expensesUsd);

  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    connections,
    totals,
    fx,
    recentJobs: jobs,
  };
}

/** Read one business section from the central snapshot. */
export async function readBusinessSnapshot(
  h: FirebaseHandles,
  query: SectionQuery,
  businesses: MonitoringBusinessMeta[],
): Promise<BusinessDetail & { ok: boolean }> {
  const business = findBusiness(businesses, query.slug);
  const meta = SECTIONS[query.section];
  if (!meta) throw new Error('Unknown monitoring section.');

  const [connection, metrics, allRows] = await Promise.all([
    readDocument(h, 'businessConnections', query.slug),
    readDocument(h, 'businessMetrics', query.slug),
    readRows(h, meta.collection, query.slug),
  ]);

  const limit = Math.min(200, Math.max(1, Number(query.limit) || 50));
  const search = String(query.search || '').trim().toLowerCase();
  const status = String(query.status || '').trim();
  const cursorTime = query.cursor ? timeValue(query.cursor) : null;
  const sorted = allRows
    .filter((row) => row[meta.orderBy] !== null && row[meta.orderBy] !== undefined)
    .sort((a, b) => {
      const aTime = timeValue(a[meta.orderBy]) || 0;
      const bTime = timeValue(b[meta.orderBy]) || 0;
      return bTime - aTime || String(a.id).localeCompare(String(b.id));
    });
  const afterCursor = cursorTime === null
    ? sorted
    : sorted.filter((row) => (timeValue(row[meta.orderBy]) || 0) < cursorTime);
  const filtered = afterCursor.filter(
    (row) => (!status || row.status === status) && matchesSearch(row, search),
  );
  const page = filtered.slice(0, limit).map((row) =>
    query.section === 'users' && query.revealPersonal !== true
      ? { ...row, email: maskEmail(row.email), phone: maskPhone(row.phone) }
      : row,
  );
  const nextCursor = filtered.length > limit && page.length
    ? isoValue(page[page.length - 1][meta.orderBy])
    : null;

  return {
    ok: true,
    business: {
      slug: business.slug,
      name: business.name,
      shortName: business.shortName,
      sector: business.sector,
      website: business.website,
      currency: business.currency,
      readOnly: true,
    },
    connection: connection as BusinessConnection | null,
    metrics: metrics as BusinessMetrics | null,
    section: query.section,
    label: meta.label,
    rows: page,
    total: allRows.length,
    nextCursor,
  };
}

/** Read the connection inventory used by the Database tab. */
export async function readDatabaseSnapshot(
  h: FirebaseHandles,
  slug: string,
  businesses: MonitoringBusinessMeta[],
): Promise<{ ok: boolean; slug: string; connection: BusinessConnection | null }> {
  findBusiness(businesses, slug);
  const connection = await readDocument(h, 'businessConnections', slug);
  return { ok: true, slug, connection: connection as BusinessConnection | null };
}

function rateFor(currency: string, fx: MonitoringOverview['fx']): number | null {
  const code = String(currency || 'USD').toUpperCase();
  if (code === String(fx.base || 'USD').toUpperCase()) return 1;
  const entry = fx.rates[code];
  const rate = typeof entry === 'number' ? entry : Number(entry && typeof entry === 'object' ? entry.rate : null);
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

function usdFor(amount: number, currency: string, fx: MonitoringOverview['fx']): number | null {
  const rate = rateFor(currency, fx);
  return rate === null ? null : round2(amount * rate);
}

function fxAsOf(currency: string, fx: MonitoringOverview['fx']): string | null {
  const code = String(currency || 'USD').toUpperCase();
  if (code === String(fx.base || 'USD').toUpperCase()) return fx.updatedAt;
  const entry = fx.rates[code];
  return (entry && typeof entry === 'object' ? isoValue(entry.asOf) : null) || fx.updatedAt || null;
}

/** Read the consolidated finance report without inventing revenue or FX rates. */
export async function readFinanceSnapshot(
  h: FirebaseHandles,
  businesses: MonitoringBusinessMeta[],
): Promise<FinanceReport & { ok: boolean }> {
  const snapshot = await readOverviewSnapshot(h, businesses);
  const fx = snapshot.fx;
  const monthly: Array<{ month: string; usd: number; count: number; slug: string; shortName: string }> = [];
  const byCurrency: Record<string, FinanceReport['byCurrency'][number]> = Object.create(null);
  const byBusiness: FinanceReport['byBusiness'] = [];
  const years = new Map<string, { year: string; usd: number; count: number }>();

  for (const business of businesses) {
    const rows = await readRows(h, 'revenueRecords', business.slug);
    const months = new Map<string, { month: string; usd: number; count: number }>();
    let businessUsd = 0;
    let businessNative = 0;
    let businessRate: number | null = null;

    for (const row of rows) {
      if (row.status !== 'confirmed') continue;
      const amount = numberValue(row.amount);
      if (!amount) continue;
      const currency = String(row.currency || business.currency).toUpperCase();
      const usd = usdFor(amount, currency, fx);
      const detail = byCurrency[currency] || {
        currency,
        amount: 0,
        usd: 0,
        fxRate: null,
        fxAsOf: null,
        fxMissing: false,
      };
      detail.amount = round2(detail.amount + amount);
      if (usd === null) detail.fxMissing = true;
      else detail.usd = round2(detail.usd + usd);
      detail.fxRate = rateFor(currency, fx);
      detail.fxAsOf = fxAsOf(currency, fx);
      byCurrency[currency] = detail;

      if (usd !== null) businessUsd = round2(businessUsd + usd);
      if (currency === business.currency.toUpperCase()) {
        businessNative = round2(businessNative + amount);
        businessRate = detail.fxRate;
      }

      const when = String(row.occurredAt || row.syncedAt || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(when)) continue;
      const year = when.slice(0, 4);
      const yearBucket = years.get(year) || { year, usd: 0, count: 0 };
      yearBucket.count += 1;
      if (usd !== null) yearBucket.usd = round2(yearBucket.usd + usd);
      years.set(year, yearBucket);
      const bucket = months.get(when) || { month: when, usd: 0, count: 0 };
      bucket.count += 1;
      if (usd !== null) bucket.usd = round2(bucket.usd + usd);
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
    const entry: Record<string, number | string> = { month };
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
    connections: snapshot.connections.map((connection) => ({
      slug: connection.slug,
      name: connection.name,
      shortName: connection.shortName,
      currency: connection.currency,
      status: connection.status,
      lastSyncAt: connection.lastSyncAt || null,
    })),
    byBusiness,
    byYear: [...years.values()].sort((a, b) => a.year.localeCompare(b.year)),
    byCurrency: Object.values(byCurrency),
    timeline,
  };
}
