// PSE Businesses — business monitoring client.
//
// The interface only ever reads the monitoring snapshot that the secure
// backend keeps in PSE's own database. Nothing here can write to a source
// business: the monitoring endpoints are read-only, administrator-only and
// audit-logged, and every page renders without edit controls.

import { getApp, getApps, initializeApp } from 'firebase/app';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { firebaseConfig, isFirebaseConfigured } from './firebase';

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

function functionsClient() {
  if (!isFirebaseConfigured) return null;
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  return getFunctions(app);
}

async function call<T>(name: string, payload: Record<string, unknown>): Promise<T> {
  const functions = functionsClient();
  if (!functions) throw new Error(UNAVAILABLE);
  try {
    const callable = httpsCallable<Record<string, unknown>, T>(functions, name);
    const result = await callable(payload);
    return result.data;
  } catch (err) {
    const message = (err as { message?: string })?.message || '';
    // Callable errors arrive prefixed; show the human sentence only.
    const cleaned = message.replace(/^.*?:\s*/, '').trim();
    throw new Error(cleaned && cleaned.length > 3 ? cleaned : UNAVAILABLE);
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
  overview: () => call<MonitoringOverview & { ok: boolean }>('monitoringOverview', {}),
  business: (query: SectionQuery) =>
    call<BusinessDetail & { ok: boolean }>('monitoringBusiness', { ...query }),
  database: (slug: string) =>
    call<{ ok: boolean; connection: BusinessConnection | null }>('monitoringDatabase', { slug }),
  syncNow: (slug: string) =>
    call<{ ok: boolean; result: { status: string; documentsRead: number; recordsWritten: number; errors: string[] } }>(
      'monitoringSyncNow',
      { slug },
    ),
  finance: () => call<FinanceReport & { ok: boolean }>('monitoringFinance', {}),
  saveExchangeRates: (rates: Record<string, number>) =>
    call<{ ok: boolean; rates: Record<string, { rate: number; asOf: string }>; updatedAt: string }>(
      'monitoringSaveExchangeRates',
      { rates },
    ),
};

/** The four connected businesses, used for stable ordering and friendly names. */
export const CONNECTED_BUSINESSES: Array<{ slug: string; name: string; shortName: string }> = [
  { slug: 'cmt', name: 'CMT Chama Mobility Transport', shortName: 'CMT' },
  { slug: 'xacheus', name: 'Xacheus Social Platform', shortName: 'Xacheus' },
  { slug: 'seedwelhub', name: 'SeedwelHub Marketplace', shortName: 'SeedwelHub' },
  { slug: 'ai-secretary', name: 'AI Secretary', shortName: 'AI Secretary' },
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
