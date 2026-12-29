import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Banknote,
  Building2,
  CheckCircle2,
  Database,
  Download,
  Eye,
  EyeOff,
  LifeBuoy,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';
import { usePSE } from '../../lib/store';
import { downloadCsv, fmtDate, fmtDateTime, fmtMoney } from '../../lib/format';
import {
  CONNECTED_BUSINESSES,
  connectionStatusLabel,
  fmtUsd,
  freshnessLabel,
  monitoringApi,
  type BusinessDetail,
  type BusinessMetrics,
  type MonitorSection,
  type MonitoringRow,
} from '../../lib/monitoring';
import { EmptyState, PageHead, Spinner } from '../../components/ui';

interface TabDef {
  id: MonitorSection | 'overview' | 'database';
  label: string;
}

const TABS: TabDef[] = [
  { id: 'overview', label: 'Business overview' },
  { id: 'users', label: 'People' },
  { id: 'payments', label: 'Payments' },
  { id: 'ledger', label: 'Money movements' },
  { id: 'revenue', label: 'Company revenue' },
  { id: 'expenses', label: 'Costs' },
  { id: 'activity', label: 'Activity' },
  { id: 'database', label: 'Database' },
];

const STATUS_FILTERS = [
  { value: '', label: 'All statuses' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'pending', label: 'Pending' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'cancelled', label: 'Cancelled / rejected' },
];

function statusBadge(status?: unknown) {
  const value = String(status || '');
  if (value === 'confirmed') return <span className="badge badge-green">Confirmed</span>;
  if (value === 'pending') return <span className="badge badge-amber">Pending</span>;
  if (value === 'refunded') return <span className="badge badge-red-soft">Refunded</span>;
  if (value === 'cancelled') return <span className="badge badge-black">Cancelled</span>;
  return <span className="badge">Not recorded</span>;
}

function text(row: MonitoringRow, key: string): string {
  const value = row[key];
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return '';
  return String(value);
}

function amount(row: MonitoringRow, key = 'amount'): number | null {
  const value = row[key];
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export default function BusinessMonitorPage() {
  const { slug = '' } = useParams();
  const { toast, writeAudit } = usePSE();
  const businessMeta = CONNECTED_BUSINESSES.find((b) => b.slug === slug);

  const [tab, setTab] = useState<TabDef['id']>('overview');
  const [detail, setDetail] = useState<BusinessDetail | null>(null);
  const [rows, setRows] = useState<MonitoringRow[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [recentActivity, setRecentActivity] = useState<MonitoringRow[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [reveal, setReveal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingRows, setLoadingRows] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const activity = await monitoringApi.business({ slug, section: 'activity', limit: 8 });
      setDetail(activity);
      setRecentActivity(activity.rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The business record could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  const loadSection = useCallback(
    async (options: { append?: boolean; revealOverride?: boolean } = {}) => {
      if (tab === 'overview' || tab === 'database') return;
      setLoadingRows(true);
      try {
        const result = await monitoringApi.business({
          slug,
          section: tab,
          limit: 50,
          cursor: options.append ? cursor : null,
          search: search.trim() || undefined,
          status: status || undefined,
          revealPersonal: options.revealOverride ?? reveal,
        });
        setDetail((prev) => (prev ? { ...prev, connection: result.connection, metrics: result.metrics } : result));
        setRows((prev) => (options.append ? [...prev, ...result.rows] : result.rows));
        setTotal(result.total);
        setCursor(result.nextCursor);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'These records could not be loaded.');
      } finally {
        setLoadingRows(false);
      }
    },
    [slug, tab, cursor, search, status, reveal],
  );

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    setRows([]);
    setCursor(null);
    setTotal(null);
    if (tab !== 'overview' && tab !== 'database') void loadSection({ append: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, status, reveal]);

  const runSearch = () => {
    setRows([]);
    setCursor(null);
    if (tab === 'overview' || tab === 'database') return;
    void loadSection({ append: false });
  };

  const refreshFromSource = async () => {
    setRefreshing(true);
    try {
      const result = await monitoringApi.syncNow(slug);
      toast(
        result.result.status === 'healthy'
          ? `${businessMeta?.shortName || 'Business'} refreshed from the latest records.`
          : 'Refresh finished with notes. Check the database tab for details.',
        result.result.status === 'healthy' ? 'success' : 'info',
      );
      await writeAudit('monitoring.sync.manual', businessMeta?.name || slug, `Read ${result.result.documentsRead} records`);
      await loadOverview();
      if (tab !== 'overview' && tab !== 'database') await loadSection({ append: false });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Refresh failed.', 'error');
    } finally {
      setRefreshing(false);
    }
  };

  const metrics: BusinessMetrics | null = useMemo(() => detail?.metrics ?? null, [detail]);
  const connection = detail?.connection ?? null;
  const primary = metrics ? Object.values(metrics.money)[0] : null;
  const rates = metrics?.money ?? {};

  if (!businessMeta) {
    return (
      <div className="card card-pad">
        <EmptyState
          icon={<Building2 size={44} />}
          title="Unknown business"
          message="This business is not part of the monitored portfolio."
        >
          <Link to="/dashboard/businesses" className="btn btn-primary btn-sm">Back to businesses</Link>
        </EmptyState>
      </div>
    );
  }

  const exportRows = () => {
    const exportable = (tab === 'overview' ? recentActivity : rows).map((row) => ({
      Source: text(row, 'sourceCollection'),
      Reference: text(row, 'transactionRef') || text(row, 'sourceDocId'),
      Name: text(row, 'displayName') || text(row, 'name'),
      Event: text(row, 'event'),
      Summary: text(row, 'summary') || text(row, 'description'),
      Amount: text(row, 'amount'),
      Currency: text(row, 'currency'),
      Status: text(row, 'status'),
      Date: text(row, 'occurredAt') || text(row, 'registeredAt'),
    }));
    downloadCsv(`${businessMeta.slug}-${tab}-${new Date().toISOString().slice(0, 10)}.csv`, exportable);
  };

  const rowUsd = (row: MonitoringRow): string => {
    const value = amount(row);
    const currency = text(row, 'currency') || detail?.business.currency || 'USD';
    if (value === null) return '—';
    const rate = rates[currency]?.fxRate;
    return rate ? fmtUsd(value * rate) : 'Rate not recorded';
  };

  const renderRows = () => {
    if (loadingRows && !rows.length) return <Spinner />;
    if (!rows.length) {
      return (
        <EmptyState
          icon={<Database size={40} />}
          title="No records in this view"
          message={
            connection?.status === 'not-configured'
              ? 'This business is not connected yet, so there is nothing to show. Nothing is estimated or invented.'
              : 'No records match the current search or filter. Try a wider filter.'
          }
        />
      );
    }

    if (tab === 'users') {
      return (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Person</th>
                <th>Role</th>
                <th>Contact</th>
                <th>Status</th>
                <th>Registered</th>
                <th>Last active</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <strong>{text(row, 'displayName') || 'Unnamed account'}</strong>
                    <div className="muted small">{text(row, 'sourceCollection')}</div>
                  </td>
                  <td style={{ textTransform: 'capitalize' }}>{text(row, 'role')}</td>
                  <td>
                    <div>{text(row, 'email') || '—'}</div>
                    <div className="muted small">{text(row, 'phone') || '—'}</div>
                  </td>
                  <td>{statusBadge(text(row, 'status'))}</td>
                  <td>{fmtDate(text(row, 'registeredAt'))}</td>
                  <td>{fmtDate(text(row, 'lastActiveAt'))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (tab === 'activity') {
      return (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Activity</th>
                <th>Category</th>
                <th>Amount</th>
                <th>When</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <strong>{text(row, 'summary') || text(row, 'event') || 'Business event'}</strong>
                    <div className="muted small">{text(row, 'event')}</div>
                  </td>
                  <td style={{ textTransform: 'capitalize' }}>{text(row, 'entity') || text(row, 'sourceCollection')}</td>
                  <td>{amount(row) === null ? '—' : fmtMoney(Number(row.amount), text(row, 'currency') || detail?.business.currency || 'USD')}</td>
                  <td>{fmtDateTime(text(row, 'occurredAt'))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (tab === 'subscriptions') {
      return (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Subscriber</th>
                <th>Plan</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Started</th>
                <th>Renews</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td><strong>{text(row, 'subscriberName') || text(row, 'subscriberRef') || 'Subscriber'}</strong></td>
                  <td>{text(row, 'plan') || '—'}</td>
                  <td>{fmtMoney(Number(row.amount || 0), text(row, 'currency') || detail?.business.currency || 'USD')}</td>
                  <td>{statusBadge(text(row, 'status'))}</td>
                  <td>{fmtDate(text(row, 'startedAt'))}</td>
                  <td>{fmtDate(text(row, 'renewsAt'))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (tab === 'catalogue') {
      return (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Item</th>
                <th>Category</th>
                <th>Price</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td><strong>{text(row, 'name') || 'Listing'}</strong></td>
                  <td>{text(row, 'category') || '—'}</td>
                  <td>{fmtMoney(Number(row.price || 0), text(row, 'currency') || detail?.business.currency || 'USD')}</td>
                  <td>{statusBadge(text(row, 'status'))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    return (
      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Reference</th>
              <th>Description</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
              <th style={{ textAlign: 'right' }}>USD</th>
              <th>Status</th>
              <th>Method</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <strong>{text(row, 'transactionRef') || text(row, 'sourceDocId')}</strong>
                  <div className="muted small">{text(row, 'sourceCollection')}</div>
                </td>
                <td>
                  {text(row, 'description') || text(row, 'plan') || '—'}
                  {text(row, 'revenueType') ? (
                    <div className="muted small" style={{ textTransform: 'capitalize' }}>{text(row, 'revenueType')} revenue</div>
                  ) : null}
                </td>
                <td style={{ textAlign: 'right' }}>
                  {amount(row) === null
                    ? '—'
                    : fmtMoney(Number(row.amount), text(row, 'currency') || detail?.business.currency || 'USD')}
                </td>
                <td style={{ textAlign: 'right' }} className="muted small">{rowUsd(row)}</td>
                <td>{statusBadge(text(row, 'status'))}</td>
                <td style={{ textTransform: 'capitalize' }}>{text(row, 'method') || '—'}</td>
                <td>{fmtDate(text(row, 'occurredAt'))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const databasePanel = () => {
    const collections = connection?.collections ?? [];
    if (!collections.length) {
      return (
        <EmptyState
          icon={<Database size={40} />}
          title="No database reading yet"
          message="The first successful synchronization will list every available collection with its document count."
        />
      );
    }
    return (
      <>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Collection</th>
                <th>Data category</th>
                <th style={{ textAlign: 'right' }}>Documents</th>
                <th>Latest record</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {collections.map((collection) => (
                <tr key={collection.name}>
                  <td><strong>{collection.label || collection.name}</strong></td>
                  <td style={{ textTransform: 'capitalize' }}>{collection.entity}</td>
                  <td style={{ textAlign: 'right' }}>{collection.docCount === null ? '—' : collection.docCount.toLocaleString()}</td>
                  <td>{collection.latestAt ? fmtDateTime(collection.latestAt) : '—'}</td>
                  <td>
                    {collection.error ? (
                      <span className="badge badge-red-soft">Read problem</span>
                    ) : collection.mapped ? (
                      <span className="badge badge-green">Monitored</span>
                    ) : (
                      <span className="badge">Counted only</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small" style={{ marginTop: 14, marginBottom: 0 }}>
          Collections marked “counted only” are present in the business database but are not part of PSE's
          reporting categories. They are listed for completeness and are never reinterpreted.
        </p>
      </>
    );
  };

  const overviewPanel = () => {
    if (!metrics) {
      return (
        <EmptyState
          icon={<Activity size={40} />}
          title="No snapshot available yet"
          message={
            connection?.status === 'not-configured'
              ? 'This business is not connected yet. Connect it to begin monitoring its genuine records.'
              : 'The first synchronization has not completed. Use Refresh to read the latest information.'
          }
        >
          {connection?.status !== 'not-configured' && (
            <button type="button" className="btn btn-primary btn-sm" onClick={refreshFromSource} disabled={refreshing}>
              <RefreshCw size={15} /> {refreshing ? 'Refreshing…' : 'Refresh now'}
            </button>
          )}
        </EmptyState>
      );
    }

    return (
      <>
        <div className="split-grid">
          <div className="panel" style={{ marginBottom: 0 }}>
            <h2>Business overview</h2>
            <ul className="list-plain">
              <li><span>Registered users</span><strong>{metrics.users.total.toLocaleString()}</strong></li>
              <li><span>Active accounts</span><strong>{metrics.users.active === null ? 'Not recorded' : metrics.users.active.toLocaleString()}</strong></li>
              <li><span>Currently online</span><strong>{metrics.users.online === null ? 'Not available' : metrics.users.online.toLocaleString()}</strong></li>
              <li><span>New registrations (30 days)</span><strong>{metrics.users.newLast30Days.toLocaleString()}</strong></li>
              <li><span>Confirmed payments</span><strong>{metrics.payments.confirmed === null ? '—' : metrics.payments.confirmed.toLocaleString()}</strong></li>
              <li><span>Pending payments</span><strong>{metrics.payments.pending === null ? '—' : metrics.payments.pending.toLocaleString()}</strong></li>
              <li><span>Active subscriptions</span><strong>{metrics.subscriptions.active.toLocaleString()}</strong></li>
              <li><span>Latest database synchronization</span><strong>{fmtDateTime(connection?.lastSyncAt)}</strong></li>
            </ul>
          </div>

          <div className="panel" style={{ marginBottom: 0 }}>
            <h2>Financial position by currency</h2>
            {Object.values(metrics.money).length ? (
              <div className="table-wrap" style={{ border: 'none', boxShadow: 'none' }}>
                <table className="tbl" style={{ minWidth: 420 }}>
                  <thead>
                    <tr>
                      <th>Currency</th>
                      <th style={{ textAlign: 'right' }}>Company revenue</th>
                      <th style={{ textAlign: 'right' }}>In USD</th>
                      <th style={{ textAlign: 'right' }}>Pending</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.values(metrics.money).map((row) => (
                      <tr key={row.currency}>
                        <td>
                          <strong>{row.currency}</strong>
                          <div className="muted small">
                            {row.fxRate ? `Rate ${row.fxRate} · ${fmtDate(row.fxAsOf || undefined)}` : 'Rate not recorded'}
                          </div>
                        </td>
                        <td style={{ textAlign: 'right' }}>{fmtMoney(row.companyRevenue, row.currency)}</td>
                        <td style={{ textAlign: 'right' }}>{fmtUsd(row.usd.companyRevenue)}</td>
                        <td style={{ textAlign: 'right' }}>{fmtMoney(row.pending, row.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted">No financial records have been recorded by this business yet.</p>
            )}
            <p className="muted small" style={{ marginTop: 12, marginBottom: 0 }}>
              Company revenue counts confirmed commission, fees and platform subscriptions only. Pending
              payments, wallet balances, payouts and driver, seller or creator earnings are reported
              separately and are never counted as revenue.
            </p>
          </div>
        </div>

        <div className="panel mt-24">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
            <h2 style={{ margin: 0 }}>Latest business activity</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTab('activity')}>
              All activity <ArrowRight size={14} />
            </button>
          </div>
          {recentActivity.length ? (
            <ul className="list-plain" style={{ marginTop: 12 }}>
              {recentActivity.map((row) => (
                <li key={row.id} style={{ alignItems: 'flex-start' }}>
                  <span>
                    <strong>{text(row, 'summary') || text(row, 'event')}</strong>
                    <div className="muted small">
                      {text(row, 'entity')} · {text(row, 'sourceCollection')}
                    </div>
                  </span>
                  <span className="muted small" style={{ whiteSpace: 'nowrap' }}>
                    {fmtDateTime(text(row, 'occurredAt'))}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No business events have been recorded in this snapshot.</p>
          )}
        </div>
      </>
    );
  };

  return (
    <>
      <PageHead
        title={businessMeta.name}
        sub={`${businessMeta.shortName} · read-only monitoring of the information this business records.`}
      >
        <Link to="/dashboard/businesses" className="btn btn-outline-dark btn-sm">
          <ArrowLeft size={15} /> Businesses
        </Link>
        <button type="button" className="btn btn-ghost btn-sm" onClick={exportRows} disabled={!rows.length && !recentActivity.length}>
          <Download size={15} /> Export
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={refreshFromSource} disabled={refreshing}>
          <RefreshCw size={15} /> {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </PageHead>

      {loading ? (
        <Spinner />
      ) : error ? (
        <div className="panel">
          <EmptyState
            icon={<AlertTriangle size={40} />}
            title="Business information unavailable"
            message={error}
          >
            <button type="button" className="btn btn-dark btn-sm" onClick={() => void loadOverview()}>
              Try again
            </button>
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="toolbar" style={{ flexWrap: 'wrap', gap: 10 }}>
            <span className={`badge ${connection?.status === 'connected' ? 'badge-green' : connection?.status === 'needs-attention' ? 'badge-amber' : 'badge-black'}`}>
              <ShieldCheck size={12} /> {connectionStatusLabel(connection?.status)}
            </span>
            <span className="badge badge-brand-soft">Read only</span>
            <span className="muted small">{freshnessLabel(connection?.freshnessMinutes)}</span>
            {connection?.lastError ? (
              <span className="muted small">· {connection.lastError}</span>
            ) : null}
            <div className="spacer" />
            <span className="muted small">Snapshot as at {fmtDateTime(connection?.lastSyncAt)}</span>
          </div>

          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Company revenue</span>
                <span className="kpi-icon green"><TrendingUp size={19} /></span>
              </div>
              <span className="kpi-value">{fmtUsd(metrics?.usdTotal?.companyRevenue ?? 0)}</span>
              <span className="muted small">
                {primary ? `${fmtMoney(primary.companyRevenue, primary.currency)} confirmed` : 'No confirmed revenue yet'}
              </span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Registered users</span>
                <span className="kpi-icon"><Users size={19} /></span>
              </div>
              <span className="kpi-value">{(metrics?.users.total ?? 0).toLocaleString()}</span>
              <span className="muted small">
                {metrics?.users.online === null
                  ? 'Presence not recorded by this business'
                  : `${metrics?.users.online ?? 0} online now`}
              </span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Confirmed payments</span>
                <span className="kpi-icon"><CheckCircle2 size={19} /></span>
              </div>
              <span className="kpi-value">{(metrics?.payments.confirmed ?? 0).toLocaleString()}</span>
              <span className="muted small">{fmtUsd(metrics?.usdTotal?.grossVolume ?? 0)} processed value</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Pending payments</span>
                <span className="kpi-icon red"><AlertTriangle size={19} /></span>
              </div>
              <span className="kpi-value">{fmtUsd(metrics?.usdTotal?.pending ?? 0)}</span>
              <span className="muted small">{metrics?.payments.pending ?? 0} awaiting confirmation</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Refunds</span>
                <span className="kpi-icon red"><TrendingDown size={19} /></span>
              </div>
              <span className="kpi-value">{fmtUsd(metrics?.usdTotal?.refunds ?? 0)}</span>
              <span className="muted small">Excluded from revenue</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Earnings held for others</span>
                <span className="kpi-icon"><Wallet size={19} /></span>
              </div>
              <span className="kpi-value">{fmtUsd(metrics?.usdTotal?.walletBalances ?? 0)}</span>
              <span className="muted small">
                Wallets and payouts · never company revenue
              </span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Withdrawals paid out</span>
                <span className="kpi-icon"><Banknote size={19} /></span>
              </div>
              <span className="kpi-value">{fmtUsd(metrics?.usdTotal?.withdrawals ?? 0)}</span>
              <span className="muted small">Custody movements</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Operating costs</span>
                <span className="kpi-icon red"><TrendingDown size={19} /></span>
              </div>
              <span className="kpi-value">{fmtUsd(metrics?.usdTotal?.expenses ?? 0)}</span>
              <span className="muted small">Recorded by the business</span>
            </div>
          </div>

          <div className="tabs" role="tablist" style={{ flexWrap: 'wrap' }}>
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                className={`tab-btn ${tab === item.id ? 'active' : ''}`}
                onClick={() => setTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab !== 'overview' && tab !== 'database' && (
            <div className="toolbar" style={{ flexWrap: 'wrap' }}>
              <div className="search-box">
                <Search size={18} />
                <input
                  className="input"
                  placeholder="Search references, names, amounts…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') runSearch();
                  }}
                  aria-label="Search records"
                />
              </div>
              <div className="filter-row">
                <select className="select" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
                  {STATUS_FILTERS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
                <button type="button" className="btn btn-outline-dark btn-sm" onClick={runSearch} disabled={loadingRows}>
                  Apply
                </button>
                {tab === 'users' && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setReveal((value) => !value)}
                    aria-pressed={reveal}
                  >
                    {reveal ? <EyeOff size={15} /> : <Eye size={15} />}
                    {reveal ? 'Hide personal details' : 'Reveal personal details'}
                  </button>
                )}
              </div>
              <div className="spacer" />
              <span className="muted small">
                {total === null ? `${rows.length} shown` : `${rows.length} of ${total.toLocaleString()} records`}
              </span>
            </div>
          )}

          <div className="panel">
            {tab === 'overview' ? overviewPanel() : tab === 'database' ? databasePanel() : renderRows()}
            {tab !== 'overview' && tab !== 'database' && cursor && (
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16 }}>
                <button
                  type="button"
                  className="btn btn-outline-dark btn-sm"
                  onClick={() => void loadSection({ append: true })}
                  disabled={loadingRows}
                >
                  {loadingRows ? 'Loading…' : 'Load more records'}
                </button>
              </div>
            )}
          </div>

          <div className="panel" style={{ marginBottom: 0 }}>
            <h2 style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
              <LifeBuoy size={19} style={{ color: 'var(--brand)' }} /> How this page works
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              Every figure comes from the records this business actually keeps. PSE reads those records,
              keeps a monitoring copy, and never edits, approves, pays out or deletes anything in the
              original business. When a business has not recorded a value, the page says so rather than
              estimating it.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
              <span className="badge badge-green"><ShieldCheck size={12} /> Read-only access</span>
              <span className="badge"><UserRound size={12} /> Personal details masked by default</span>
              <span className="badge">Administrator access is audit-logged</span>
            </div>
          </div>
        </>
      )}
    </>
  );
}
