// PSE Businesses — business monitoring client.
//
// The interface only ever reads the monitoring snapshot that the secure
// backend keeps in PSE's own database. Nothing here can write to a source
// business: the monitoring endpoints are read-only, administrator-only and
// audit-logged, and every page renders without edit controls.

import {
  FUNCTIONS_REGION,
  getFirebase,
  isFirebaseConfigured,
  type FirebaseHandles,
} from './firebase';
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
/**
 * The callable request never returned a valid response. Each cause gets its
 * own message so an administrator can act on the real problem instead of
 * guessing: a 404 means the functions are not deployed in the region/project
 * this site calls, an unavailable/internal response means the service is
 * down, and a network failure means the request did not leave the browser.
 */
const FUNCTIONS_NOT_DEPLOYED =
  'The monitoring Cloud Functions are not deployed where this site calls them (or were deployed to a different region or project). Deploy them with: firebase deploy --project <project-id> --only functions,firestore:rules,firestore:indexes — then refresh this page.';
const FUNCTIONS_DOWN =
  'The monitoring service is temporarily unavailable — the Cloud Functions may be restarting. Try again in a moment.';
const FUNCTIONS_NETWORK =
  'The monitoring service could not be reached from this browser. Check your connection and try again.';

function errorCode(err: unknown): string {
  return String((err as { code?: unknown } | null)?.code || '').toLowerCase();
}

function errorMessage(err: unknown): string {
  return String((err as { message?: unknown } | null)?.message || '');
}

/** Only read APIs may use the central snapshot when the callable is unavailable. */
function canUseSnapshot(err: unknown): boolean {
  const code = errorCode(err);
  if (code.includes('invalid-argument') || code.includes('resource-exhausted')) {
    // The request itself was rejected (bad payload, or the manual-refresh
    // cooldown). A snapshot would hide that, so surface the real message.
    return false;
  }
  // Everything else can be recovered by reading the same admin-only central
  // collections directly: a missing/wrong-region function (not-found), a
  // network/CORS failure (unavailable/internal), or an auth race
  // (unauthenticated/permission-denied while the session is being restored).
  // The fallback re-checks administrator status against the profile document
  // and the security rules enforce the same restriction, so allowing those
  // codes here cannot widen access — it only stops a transient function or
  // auth problem from blanking a monitoring page that is otherwise readable.
  return true;
}

/**
 * Bare code words / SDK boilerplate carry no diagnosis. Anything else the
 * server sent is a complete sentence it chose for the administrator (every
 * message the monitoring functions throw ends with sentence punctuation);
 * showing it is what makes a failed refresh actionable instead of leaving
 * "may be restarting" guesswork.
 */
const ERROR_BOILERPLATE = new Set([
  'internal',
  'internal error',
  'unknown',
  'unavailable',
  'not-found',
  'not found',
  'function not found',
  'deadline-exceeded',
  'deadline exceeded',
  'network error',
  'failed to fetch',
  'error',
]);

function friendlyError(err: unknown): string {
  const raw = errorMessage(err);
  // Callable errors arrive prefixed with their code ("functions/internal: …");
  // show the human sentence only. Only strip a `service/code:` prefix so a
  // plain message that happens to contain a colon is never mangled.
  const cleaned = raw.replace(/^[a-z][a-z0-9_-]*\/[a-z0-9_-]+:\s*/i, '').trim();
  const normalized = cleaned.toLowerCase();
  if (cleaned === UNAVAILABLE) return UNAVAILABLE;
  const code = errorCode(err);

  const isSentByServer = Boolean(cleaned) && !ERROR_BOILERPLATE.has(normalized) && /[.!?]$/.test(cleaned);
  if (isSentByServer) return cleaned;

  // No usable detail from the server — map the failure code instead:
  //   • not-found              → the callable does not exist in the region/
  //                              project the browser is calling (not deployed,
  //                              or wrong region/project)
  //   • unavailable/internal/
  //     deadline-exceeded      → the function exists but did not answer
  //   • network error / failed to fetch → the request never reached the service
  if (code.includes('not-found')) return FUNCTIONS_NOT_DEPLOYED;
  if (code.includes('unavailable') || code.includes('internal') || code.includes('deadline')) {
    return FUNCTIONS_DOWN;
  }
  if (normalized === 'network error' || normalized === 'failed to fetch') return FUNCTIONS_NETWORK;
  return FUNCTION_UNAVAILABLE;
}

/**
 * Resolve the signed-in user, waiting briefly for Firebase Auth to restore
 * the session. Reading `auth.currentUser` synchronously right after a page
 * (re)load can race session restoration and wrongly report "signed out" —
 * which then also makes the callable go out unauthenticated. Resolves null
 * when signed out (immediately) or if restoration takes unusually long.
 */
async function waitForCurrentUser(
  h: FirebaseHandles,
  timeoutMs = 5000,
): Promise<FirebaseHandles['auth']['currentUser']> {
  if (h.auth.currentUser) return h.auth.currentUser;
  return new Promise((resolve) => {
    let settled = false;
    let unsubscribe: () => void = () => undefined;
    const finish = (user: FirebaseHandles['auth']['currentUser']) => {
      if (settled) return;
      settled = true;
      unsubscribe();
      resolve(user);
    };
    unsubscribe = h.authApi.onAuthStateChanged(h.auth, (user) => finish(user), () => finish(null));
    window.setTimeout(() => finish(h.auth.currentUser), timeoutMs);
  });
}

/** Apply the same administrator check before using direct Firestore reads. */
async function requireSnapshotAdmin(h: FirebaseHandles): Promise<void> {
  const user = await waitForCurrentUser(h);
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

/**
 * Fallback for saving exchange rates when the callable is unreachable.
 * `settings` is admin-writable under firestore.rules, so an administrator
 * can record rates directly; the same validation as the server is applied
 * here (positive finite numbers only, upper-cased currency codes).
 */
async function writeExchangeRatesSnapshot(
  h: FirebaseHandles,
  ratesInput: Record<string, number>,
): Promise<{ ok: boolean; rates: Record<string, { rate: number; asOf: string }>; updatedAt: string }> {
  const rates: Record<string, { rate: number; asOf: string }> = {};
  const asOf = new Date().toISOString();
  for (const [code, value] of Object.entries(ratesInput || {})) {
    const currency = String(code).toUpperCase().slice(0, 8);
    const rate = Number(value);
    if (!currency || !Number.isFinite(rate) || rate <= 0) continue;
    rates[currency] = { rate, asOf };
  }
  if (!Object.keys(rates).length) {
    throw new Error('Enter at least one positive exchange rate.');
  }
  await h.fs.setDoc(
    h.fs.doc(h.db, 'settings', 'exchangeRates'),
    {
      base: 'USD',
      rates,
      updatedAt: asOf,
      updatedBy: h.auth.currentUser?.email || h.auth.currentUser?.uid || 'admin',
    },
    { merge: true },
  );
  return { ok: true, rates, updatedAt: asOf };
}

/**
 * Per-callable client timeouts (ms). The SDK default is 70s and the server
 * default timeout is 60s, but a Refresh runs a full business sync — the
 * scheduled job gets 540s for the same work and monitoringSyncNow is now
 * pinned to 300s server-side. The browser must wait at least as long,
 * otherwise it aborts with deadline-exceeded while the server is still
 * working (the old "temporarily unavailable" failure).
 */
export const SYNC_CALL_TIMEOUT_MS = 330_000;
export const FINANCE_CALL_TIMEOUT_MS = 130_000;

async function call<T>(
  name: string,
  payload: Record<string, unknown>,
  snapshot?: (h: FirebaseHandles) => Promise<T>,
  options?: { timeoutMs?: number },
): Promise<T> {
  let failure: unknown;
  try {
    if (!isFirebaseConfigured) throw new Error(UNAVAILABLE);
    // Use the exact app and auth instance owned by the store. Creating a
    // second default app here can select the wrong project or race lazy init.
    const h = await getFirebase();
    if (!h) throw new Error(UNAVAILABLE);
    // Let Auth finish restoring the session first so the callable goes out
    // authenticated instead of racing startup and failing unauthenticated.
    await waitForCurrentUser(h);
    // Always address the pinned functions region — the SDK default happens
    // to be us-central1 today, but relying on an SDK default is how a
    // region mismatch (and this exact "could not be reached" error) happens.
    const functions = h.functionsApi.getFunctions(h.app, FUNCTIONS_REGION);
    const callable = h.functionsApi.httpsCallable<Record<string, unknown>, T>(
      functions,
      name,
      options?.timeoutMs ? { timeout: options.timeoutMs } : undefined,
    );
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
    call<{
      ok: boolean;
      result: {
        status: string;
        documentsRead: number;
        recordsWritten: number;
        errors: string[];
        /** Present when the refresh could not run (not configured, source unreachable). */
        reason?: string;
      };
    }>('monitoringSyncNow', { slug }, undefined, { timeoutMs: SYNC_CALL_TIMEOUT_MS }),
  finance: () =>
    call<FinanceReport & { ok: boolean }>(
      'monitoringFinance',
      {},
      (h) => readFinanceSnapshot(h, CONNECTED_BUSINESSES),
      { timeoutMs: FINANCE_CALL_TIMEOUT_MS },
    ),
  saveExchangeRates: (rates: Record<string, number>) =>
    call<{ ok: boolean; rates: Record<string, { rate: number; asOf: string }>; updatedAt: string }>(
      'monitoringSaveExchangeRates',
      { rates },
      (h) => writeExchangeRatesSnapshot(h, rates),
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
