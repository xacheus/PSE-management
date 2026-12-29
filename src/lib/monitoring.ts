// PSE Businesses — business monitoring client.
//
// The interface only ever reads the monitoring snapshot that the secure
// backend keeps in PSE's own database. Nothing here can write to a source
// business: the monitoring endpoints are read-only, administrator-only and
// audit-logged, and every page renders without edit controls.

import { getFirebase, isFirebaseConfigured, type FirebaseHandles } from './firebase';
import {
  readBusinessSnapshot,
  readDatabaseSnapshot,
  readFinanceSnapshot,
  readOverviewSnapshot,
  type MonitoringBusinessMeta,
} from './monitoringFallback';

export type ConnectionStatus =
  | 'connected'
  | 'needs-attention'
  | 'not-configured'
  | 'awaiting-first-sync';

export interface CollectionInfo {
  name: string;
  entity: string;
  label: string;
  mapped: boolean;
  docCount: number | null;
  processed?: number;
  latestAt?: string | null;
  fields?: string[];
  error?: string | null;
}

export interface CurrencyTotals {
  currency: string;
  grossVolume: number;
  companyRevenue: number;
  pending: number;
  refunds: number;
  withdrawals: number;
  payouts: number;
  walletBalances: number;
  expenses: number;
  usd: {
    grossVolume: number;
    companyRevenue: number;
    pending: number;
    refunds: number;
    withdrawals: number;
    payouts: number;
    walletBalances: number;
    expenses: number;
  };
  fxRate: number | null;
  fxAsOf: string | null;
  fxMissing?: boolean;
}

export interface BusinessMetrics {
  slug: string;
  name: string;
  shortName: string;
  currency: string;
  computedAt: string;
  users: { total: number; active: number | null; online: number | null; newLast30Days: number };
  payments: { pending: number | null; confirmed: number | null; refunded: number | null };
  subscriptions: { total: number; active: number; cancelled: number };
  money: Record<string, CurrencyTotals>;
  usdTotal: Record<string, number>;
  fx: { base: string; updatedAt: string | null };
}

export interface BusinessConnection {
  slug: string;
  name: string;
  shortName: string;
  sector: string;
  website: string;
  currency: string;
  status: ConnectionStatus;
  readOnly: boolean;
  lastSyncAt?: string | null;
  lastAttemptAt?: string | null;
  lastError?: string | null;
  documentsRead?: number;
  recordsWritten?: number;
  freshnessMinutes?: number | null;
  presence?: { collection: string; online: number | null; checkedAt: string } | null;
  collections: CollectionInfo[];
  metrics?: BusinessMetrics | null;
}

export interface SyncJob {
  business: string;
  mode: 'scheduled' | 'manual';
  status: string;
  startedAt: string;
  finishedAt?: string;
  collectionsProcessed?: number;
  documentsRead?: number;
  recordsWritten?: number;
  errors?: string[];
}

export interface ConsolidatedTotals {
  companyRevenueUsd: number;
  grossVolumeUsd: number;
  pendingUsd: number;
  refundsUsd: number;
  withdrawalsUsd: number;
  payoutsUsd: number;
  walletBalancesUsd: number;
  expensesUsd: number;
  netRevenueUsd: number;
  users: number;
}

export interface MonitoringOverview {
  generatedAt: string;
  connections: BusinessConnection[];
  totals: ConsolidatedTotals;
  fx: { base: string; rates: Record<string, number | { rate: number; asOf: string }>; updatedAt: string | null };
  recentJobs: SyncJob[];
}

export type MonitorSection =
  | 'users'
  | 'payments'
  | 'ledger'
  | 'revenue'
  | 'expenses'
  | 'subscriptions'
  | 'activity'
  | 'catalogue';

export type MonitoringRow = Record<string, unknown> & { id: string };

export interface BusinessDetail {
  business: {
    slug: string;
    name: string;
    shortName: string;
    sector: string;
    website: string;
    currency: string;
    readOnly: boolean;
  };
  connection: BusinessConnection | null;
  metrics: BusinessMetrics | null;
  section: MonitorSection;
  label: string;
  rows: MonitoringRow[];
  total: number | null;
  nextCursor: string | null;
}

export interface SectionQuery {
  slug: string;
  section: MonitorSection;
  limit?: number;
  cursor?: string | null;
  search?: string;
  status?: string;
  revealPersonal?: boolean;
}

const UNAVAILABLE =
  'Business monitoring is not available right now. Please contact your system administrator.';
const FUNCTION_UNAVAILABLE =
  'Business monitoring could not be reached. Check the Cloud Functions deployment and your connection, then try again.';

function errorCode(err: unknown): string {
  return String((err as { code?: unknown } | null)?.code || '').toLowerCase();
}

function errorMessage(err: unknown): string {
  return String((err as { message?: unknown } | null)?.message || '');
}

/** Only read APIs may use the central snapshot when the callable is unavailable. */
function canUseSnapshot(err: unknown): boolean {
  const code = errorCode(err);
  if (
    code.includes('permission-denied') ||
    code.includes('unauthenticated') ||
    code.includes('invalid-argument') ||
    code.includes('resource-exhausted')
  ) {
    return false;
  }
  // A local Firebase initialisation error, a network/CORS failure, a missing
  // function, or an internal callable error can all be recovered by reading
  // the same admin-only central collections directly.
  return true;
}

function friendlyError(err: unknown): string {
  const raw = errorMessage(err);
  // Callable errors arrive prefixed; show the human sentence only.
  const cleaned = raw.replace(/^.*?:\s*/, '').trim();
  const code = errorCode(err);
  const normalized = cleaned.toLowerCase();
  if (cleaned === UNAVAILABLE) return UNAVAILABLE;
  if (
    !cleaned ||
    ['internal', 'unknown', 'not-found', 'unavailable', 'network error', 'failed to fetch'].includes(normalized) ||
    code.includes('internal') ||
    code.includes('unavailable')
  ) {
    return FUNCTION_UNAVAILABLE;
  }
  return cleaned;
}

/** Apply the same administrator check before using direct Firestore reads. */
async function requireSnapshotAdmin(h: FirebaseHandles): Promise<void> {
  const user = h.auth.currentUser;
  if (!user) throw new Error('You must be signed in.');
  const snap = await h.fs.getDoc(h.fs.doc(h.db, 'users', user.uid));
  if (!snap.exists() || snap.data()?.role !== 'admin') {
    throw new Error('Only PSE administrators can open business monitoring.');
  }
}

/** Keep the audit trail when a read is recovered through direct Firestore access. */
async function auditSnapshotRead(h: FirebaseHandles, name: string, payload: Record<string, unknown>): Promise<void> {
  const user = h.auth.currentUser;
  if (!user) return;
  const action =
    name === 'monitoringOverview'
      ? 'monitoring.overview.view'
      : name === 'monitoringBusiness'
        ? 'monitoring.business.view'
        : name === 'monitoringDatabase'
          ? 'monitoring.database.view'
          : name === 'monitoringFinance'
            ? 'monitoring.finance.view'
            : 'monitoring.read';
  const target =
    name === 'monitoringBusiness' || name === 'monitoringDatabase'
      ? String(payload.slug || 'unknown')
      : 'all businesses';
  try {
    await h.fs.addDoc(h.fs.collection(h.db, 'auditLogs'), {
      actorEmail: user.email || user.uid,
      action,
      target,
      details: `Central snapshot fallback${payload.revealPersonal === true ? ' · personal details revealed' : ''}`,
      createdAt: new Date().toISOString(),
    });
  } catch {
    // Auditing must never turn a successful read into a failed page.
  }
}

async function call<T>(
  name: string,
  payload: Record<string, unknown>,
  snapshot?: (h: FirebaseHandles) => Promise<T>,
): Promise<T> {
  let failure: unknown;
  try {
    if (!isFirebaseConfigured) throw new Error(UNAVAILABLE);
    // Use the exact app and auth instance owned by the store. Creating a
    // second default app here can select the wrong project or race lazy init.
    const h = await getFirebase();
    if (!h) throw new Error(UNAVAILABLE);
    const functions = h.functionsApi.getFunctions(h.app);
    const callable = h.functionsApi.httpsCallable<Record<string, unknown>, T>(functions, name);
    const result = await callable(payload);
    return result.data;
  } catch (err) {
    failure = err;
    if (snapshot && canUseSnapshot(err)) {
      try {
        const h = await getFirebase();
        if (h) {
          await requireSnapshotAdmin(h);
          const result = await snapshot(h);
          await auditSnapshotRead(h, name, payload);
          return result;
        }
      } catch (fallbackError) {
        failure = fallbackError;
      }
    }
    throw new Error(friendlyError(failure));
  }
}

export interface FinanceBusinessRow {
  slug: string;
  name: string;
  shortName: string;
  currency: string;
  revenueUsd: number;
  revenueNative: number;
  fxRate: number | null;
  revenueRecords: number;
  monthly: Array<{ month: string; usd: number; count: number }>;
}

export interface FinanceCurrencyRow {
  currency: string;
  amount: number;
  usd: number;
  fxRate: number | null;
  fxAsOf: string | null;
  fxMissing: boolean;
}

export interface FinanceReport {
  generatedAt: string;
  totals: ConsolidatedTotals;
  connections: Array<{
    slug: string;
    name: string;
    shortName: string;
    currency: string;
    status: ConnectionStatus;
    lastSyncAt: string | null;
  }>;
  byBusiness: FinanceBusinessRow[];
  byYear: Array<{ year: string; usd: number; count: number }>;
  byCurrency: FinanceCurrencyRow[];
  timeline: Array<Record<string, number | string>>;
  fx: { base: string; rates: Record<string, number | { rate: number; asOf: string }>; updatedAt: string | null };
}

export const monitoringApi = {
  overview: () =>
    call<MonitoringOverview & { ok: boolean }>('monitoringOverview', {}, (h) =>
      readOverviewSnapshot(h, CONNECTED_BUSINESSES),
    ),
  business: (query: SectionQuery) =>
    call<BusinessDetail & { ok: boolean }>('monitoringBusiness', { ...query }, (h) =>
      readBusinessSnapshot(h, query, CONNECTED_BUSINESSES),
    ),
  database: (slug: string) =>
    call<{ ok: boolean; connection: BusinessConnection | null }>('monitoringDatabase', { slug }, (h) =>
      readDatabaseSnapshot(h, slug, CONNECTED_BUSINESSES),
    ),
  syncNow: (slug: string) =>
    call<{ ok: boolean; result: { status: string; documentsRead: number; recordsWritten: number; errors: string[] } }>(
      'monitoringSyncNow',
      { slug },
    ),
  finance: () =>
    call<FinanceReport & { ok: boolean }>('monitoringFinance', {}, (h) =>
      readFinanceSnapshot(h, CONNECTED_BUSINESSES),
    ),
  saveExchangeRates: (rates: Record<string, number>) =>
    call<{ ok: boolean; rates: Record<string, { rate: number; asOf: string }>; updatedAt: string }>(
      'monitoringSaveExchangeRates',
      { rates },
    ),
};

/** The four connected businesses, used for stable ordering and friendly names. */
export const CONNECTED_BUSINESSES: MonitoringBusinessMeta[] = [
  {
    slug: 'cmt',
    name: 'CMT Chama Mobility Transport',
    shortName: 'CMT',
    sector: 'Mobility, rides and deliveries',
    website: 'https://cmt-psi-nine.vercel.app/',
    currency: 'ZMW',
  },
  {
    slug: 'xacheus',
    name: 'Xacheus Social Platform',
    shortName: 'Xacheus',
    sector: 'Social platform, creators and marketplace',
    website: 'https://xacheus.com/',
    currency: 'ZMW',
  },
  {
    slug: 'seedwelhub',
    name: 'SeedwelHub Marketplace',
    shortName: 'SeedwelHub',
    sector: 'Multi-vendor marketplace',
    website: 'https://seedwelhub.vercel.app/',
    currency: 'ZMW',
  },
  {
    slug: 'ai-secretary',
    name: 'AI Secretary',
    shortName: 'AI Secretary',
    sector: 'Business communication and automation',
    website: 'https://ai-assistant-platform-eta.vercel.app/',
    currency: 'USD',
  },
];

export function connectionStatusLabel(status?: ConnectionStatus | null): string {
  switch (status) {
    case 'connected':
      return 'Connected';
    case 'needs-attention':
      return 'Needs attention';
    case 'not-configured':
      return 'Not connected';
    case 'awaiting-first-sync':
      return 'Awaiting first sync';
    default:
      return 'Not connected';
  }
}

export function freshnessLabel(minutes?: number | null): string {
  if (minutes === null || minutes === undefined) return 'No snapshot yet';
  if (minutes < 2) return 'Synced just now';
  if (minutes < 60) return `Synced ${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Synced ${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `Synced ${days} day${days === 1 ? '' : 's'} ago`;
}

export function fmtUsd(amount: number | null | undefined): string {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(Number(amount || 0));
}
