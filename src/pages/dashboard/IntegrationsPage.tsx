import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Database,
  LockKeyhole,
  RefreshCw,
  Satellite,
  ShieldCheck,
} from 'lucide-react';
import { usePSE } from '../../lib/store';
import { fmtCount, fmtDateTime } from '../../lib/format';
import {
  connectionStatusLabel,
  fmtUsd,
  freshnessLabel,
  monitoringApi,
  type BusinessConnection,
  type MonitoringOverview,
} from '../../lib/monitoring';
import { EmptyState, PageHead, Spinner } from '../../components/ui';

export default function ConnectionsPage() {
  const { toast, writeAudit } = usePSE();
  const [data, setData] = useState<MonitoringOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await monitoringApi.overview());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Business connections could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = async (connection: BusinessConnection) => {
    setBusy(connection.slug);
    try {
      const result = await monitoringApi.syncNow(connection.slug);
      if (result.result.reason) {
        toast(`${connection.shortName} was not refreshed: ${result.result.reason}`, 'error');
        await load();
        return;
      }
      await writeAudit('monitoring.sync.manual', connection.name, 'Connection refreshed');
      toast(
        `${connection.shortName} refreshed.`,
        result.result.status === 'healthy' ? 'success' : 'info',
      );
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Refresh failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const connections = data?.connections ?? [];

  return (
    <>
      <PageHead
        title="Business connections"
        sub="The businesses PSE monitors, what each one reports, and when its information was last synchronized."
      >
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={15} /> {loading ? 'Loading…' : 'Refresh list'}
        </button>
      </PageHead>

      {loading ? (
        <Spinner />
      ) : error ? (
        <div className="panel">
          <EmptyState icon={<AlertTriangle size={40} />} title="Connections unavailable" message={error}>
            <button type="button" className="btn btn-dark btn-sm" onClick={() => void load()}>Try again</button>
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="grid grid-2">
            {connections.map((connection) => {
              const metrics = connection.metrics;
              const collections = connection.collections || [];
              const mapped = collections.filter((collection) => collection.mapped).length;
              return (
                <div className="card card-pad" key={connection.slug}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
                    <div>
                      <div className="eyebrow">{connection.sector}</div>
                      <h2 style={{ margin: '6px 0 4px' }}>{connection.name}</h2>
                      <div className="muted small">{connection.website}</div>
                    </div>
                    <span
                      className={`badge ${
                        connection.status === 'connected'
                          ? 'badge-green'
                          : connection.status === 'needs-attention'
                            ? 'badge-amber'
                            : 'badge-black'
                      }`}
                    >
                      {connection.status === 'connected' ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                      {connectionStatusLabel(connection.status)}
                    </span>
                  </div>

                  <dl className="kv-grid" style={{ marginTop: 18 }}>
                    <div>
                      <dt>Last synchronized</dt>
                      <dd>{fmtDateTime(connection.lastSyncAt || undefined)}</dd>
                    </div>
                    <div>
                      <dt>Freshness</dt>
                      <dd>{freshnessLabel(connection.freshnessMinutes)}</dd>
                    </div>
                    <div>
                      <dt>Data collections</dt>
                      <dd>{collections.length ? `${collections.length} available · ${mapped} monitored` : 'Not read yet'}</dd>
                    </div>
                    <div>
                      <dt>People monitored</dt>
                      <dd>{metrics ? fmtCount(metrics.users.total) : '—'}</dd>
                    </div>
                    <div>
                      <dt>Confirmed revenue</dt>
                      <dd>{metrics ? fmtUsd(metrics.usdTotal?.companyRevenue ?? 0) : '—'}</dd>
                    </div>
                    <div>
                      <dt>Pending payments</dt>
                      <dd>{metrics ? fmtUsd(metrics.usdTotal?.pending ?? 0) : '—'}</dd>
                    </div>
                  </dl>

                  {connection.lastError ? (
                    <p className="muted small" style={{ marginTop: 12 }}>
                      <AlertTriangle size={13} /> {connection.lastError}
                    </p>
                  ) : null}

                  <div style={{ display: 'flex', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
                    <Link to={`/dashboard/businesses/${connection.slug}`} className="btn btn-primary btn-sm">
                      Open monitoring <ArrowRight size={14} />
                    </Link>
                    <button
                      type="button"
                      className="btn btn-outline-dark btn-sm"
                      onClick={() => void refresh(connection)}
                      disabled={busy === connection.slug || connection.status === 'not-configured'}
                    >
                      <RefreshCw size={14} /> {busy === connection.slug ? 'Refreshing…' : 'Refresh data'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {!connections.length && (
            <div className="panel">
              <EmptyState
                icon={<Building2 size={44} />}
                title="No businesses connected"
                message="Business connections are set up by the PSE team. Once a business is connected its records appear here automatically."
              />
            </div>
          )}

          <div className="panel mt-24">
            <h2 style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
              <ShieldCheck size={19} style={{ color: 'var(--brand)' }} /> How connections work
            </h2>
            <p className="muted" style={{ marginTop: 0 }}>
              Each business keeps its own database and its own accounts. PSE receives read-only reporting
              access, retrieves new and updated records on a fixed schedule, and stores a monitoring copy in
              PSE's own database. The original records stay exactly as the business recorded them.
            </p>
            <div className="grid grid-4" style={{ marginTop: 18 }}>
              <div className="stat-cell">
                <Satellite size={20} />
                <strong>Automatic</strong>
                <span className="muted small">Synchronises every 15 minutes</span>
              </div>
              <div className="stat-cell">
                <Database size={20} />
                <strong>Incremental</strong>
                <span className="muted small">Only new and changed records</span>
              </div>
              <div className="stat-cell">
                <LockKeyhole size={20} />
                <strong>Read-only</strong>
                <span className="muted small">Payments, roles and settings cannot change</span>
              </div>
              <div className="stat-cell">
                <ShieldCheck size={20} />
                <strong>Audited</strong>
                <span className="muted small">Management access is recorded</span>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
