import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Database,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { usePSE } from '../../lib/store';
import { fmtDateTime } from '../../lib/format';
import {
  connectionStatusLabel,
  fmtUsd,
  freshnessLabel,
  monitoringApi,
  type MonitoringOverview,
} from '../../lib/monitoring';
import { EmptyState, PageHead, Spinner } from '../../components/ui';

export default function MonitoringPage() {
  const { toast, writeAudit } = usePSE();
  const [data, setData] = useState<MonitoringOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await monitoringApi.overview();
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Monitoring status could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const syncBusiness = async (slug: string, name: string) => {
    setBusy(slug);
    try {
      const result = await monitoringApi.syncNow(slug);
      if (result.result.status === 'healthy') {
        toast(`${name} refreshed from its latest records.`, 'success');
      } else if (result.result.reason) {
        toast(`${name} was not refreshed: ${result.result.reason}`, 'error');
      } else {
        toast(`${name} refreshed with notes.`, 'info');
      }
      await writeAudit('monitoring.sync.manual', name, `${result.result.documentsRead} records read`);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'The refresh could not start.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const connections = data?.connections ?? [];
  const connected = connections.filter((c) => c.status === 'connected').length;
  const stale = connections.filter((c) => (c.freshnessMinutes ?? 9999) > 60);
  const failures = connections.filter((c) => c.status === 'needs-attention');

  return (
    <>
      <PageHead
        title="Monitoring centre"
        sub="Synchronization health, data freshness and record volumes for every connected business."
      >
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={15} /> {loading ? 'Checking…' : 'Refresh status'}
        </button>
      </PageHead>

      {loading ? (
        <Spinner />
      ) : error ? (
        <div className="panel">
          <EmptyState icon={<AlertTriangle size={40} />} title="Monitoring unavailable" message={error}>
            <button type="button" className="btn btn-dark btn-sm" onClick={() => void load()}>
              Try again
            </button>
          </EmptyState>
        </div>
      ) : (
        <>
          {stale.length > 0 && (
            <div className="alert alert-info" role="status">
              <Clock size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                <strong>Some snapshots are older than an hour.</strong> Data below is the most recent
                synchronized information, not a live feed. Use Refresh on the affected business to pull
                the latest records.
              </span>
            </div>
          )}
          {failures.length > 0 && (
            <div className="alert alert-error" role="status">
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                <strong>{failures.length} business connection needs attention.</strong> Open the business to
                review the affected collections and try again. Nothing in the source business is changed.
              </span>
            </div>
          )}

          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Connected businesses</span>
                <span className="kpi-icon"><PlugZap size={19} /></span>
              </div>
              <span className="kpi-value">{connected}/{connections.length}</span>
              <span className="muted small">Read-only connections</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Confirmed revenue</span>
                <span className="kpi-icon green"><CheckCircle2 size={19} /></span>
              </div>
              <span className="kpi-value">{fmtUsd(data?.totals.companyRevenueUsd)}</span>
              <span className="muted small">USD consolidated</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">People monitored</span>
                <span className="kpi-icon"><Users size={19} /></span>
              </div>
              <span className="kpi-value">{(data?.totals.users ?? 0).toLocaleString()}</span>
              <span className="muted small">Across all connected businesses</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Pending payments</span>
                <span className="kpi-icon red"><AlertTriangle size={19} /></span>
              </div>
              <span className="kpi-value">{fmtUsd(data?.totals.pendingUsd)}</span>
              <span className="muted small">Awaiting confirmation</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Held for others</span>
                <span className="kpi-icon"><Database size={19} /></span>
              </div>
              <span className="kpi-value">{fmtUsd(data?.totals.walletBalancesUsd)}</span>
              <span className="muted small">Wallets and payouts</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Snapshot generated</span>
                <span className="kpi-icon"><Clock size={19} /></span>
              </div>
              <span className="kpi-value" style={{ fontSize: '1.05rem', paddingTop: 6 }}>{fmtDateTime(data?.generatedAt)}</span>
              <span className="muted small">Central monitoring copy</span>
            </div>
          </div>

          <div className="panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <h2 style={{ margin: 0 }}>Business connections</h2>
              <Link to="/dashboard/integrations" className="btn btn-ghost btn-sm">
                Connection details <ArrowRight size={14} />
              </Link>
            </div>
            <div className="table-wrap" style={{ border: 'none', boxShadow: 'none' }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Business</th>
                    <th>Status</th>
                    <th>Last successful sync</th>
                    <th>Freshness</th>
                    <th style={{ textAlign: 'right' }}>Collections</th>
                    <th style={{ textAlign: 'right' }}>Records read</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {connections.map((connection) => (
                    <tr key={connection.slug}>
                      <td>
                        <strong>{connection.name}</strong>
                        <div className="muted small">{connection.sector}</div>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            connection.status === 'connected'
                              ? 'badge-green'
                              : connection.status === 'needs-attention'
                                ? 'badge-amber'
                                : 'badge-black'
                          }`}
                        >
                          {connectionStatusLabel(connection.status)}
                        </span>
                      </td>
                      <td>{fmtDateTime(connection.lastSyncAt || undefined)}</td>
                      <td>{freshnessLabel(connection.freshnessMinutes)}</td>
                      <td style={{ textAlign: 'right' }}>{(connection.collections || []).length}</td>
                      <td style={{ textAlign: 'right' }}>{(connection.documentsRead ?? 0).toLocaleString()}</td>
                      <td>
                        <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn btn-outline-dark btn-sm"
                            onClick={() => void syncBusiness(connection.slug, connection.name)}
                            disabled={busy === connection.slug || connection.status === 'not-configured'}
                          >
                            <RefreshCw size={14} /> {busy === connection.slug ? 'Refreshing…' : 'Refresh'}
                          </button>
                          <Link to={`/dashboard/businesses/${connection.slug}`} className="btn btn-dark btn-sm">
                            Open
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="split-grid">
            <div className="panel" style={{ marginBottom: 0 }}>
              <h2 style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
                <Activity size={19} style={{ color: 'var(--brand)' }} /> Recent synchronization runs
              </h2>
              {(data?.recentJobs ?? []).length ? (
                <ul className="list-plain">
                  {data?.recentJobs.map((job, index) => (
                    <li key={`${job.business}-${job.startedAt}-${index}`} style={{ alignItems: 'flex-start' }}>
                      <span>
                        <strong>{connections.find((c) => c.slug === job.business)?.shortName || job.business}</strong>
                        <div className="muted small">
                          {job.mode === 'manual' ? 'Manual refresh' : 'Scheduled'} · {job.status.replace(/-/g, ' ')}
                          {job.errors && job.errors.length ? ` · ${job.errors.length} note${job.errors.length === 1 ? '' : 's'}` : ''}
                        </div>
                      </span>
                      <span className="muted small" style={{ whiteSpace: 'nowrap' }}>
                        {fmtDateTime(job.startedAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">
                  No synchronization has run yet. The schedule runs automatically every 15 minutes once a
                  business is connected.
                </p>
              )}
            </div>

            <div className="panel" style={{ marginBottom: 0 }}>
              <h2 style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
                <ShieldCheck size={19} style={{ color: 'var(--brand)' }} /> Monitoring guarantees
              </h2>
              <ul className="list-plain">
                <li><span>Source records</span><strong>Never modified, approved or deleted</strong></li>
                <li><span>Access</span><strong>Read-only · administrator only</strong></li>
                <li><span>Audit trail</span><strong>Every report view is recorded</strong></li>
                <li><span>Synchronization</span><strong>Incremental · no repeated downloads</strong></li>
                <li><span>Duplicates</span><strong>One source record maps to one monitored record</strong></li>
                <li><span>Freshness</span><strong>Snapshots are labelled with their sync time</strong></li>
              </ul>
            </div>
          </div>
        </>
      )}
    </>
  );
}
