import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, RefreshCw } from 'lucide-react';
import { usePSE } from '../../lib/store';
import { fmtDateTime } from '../../lib/format';
import { PageHead } from '../../components/ui';

interface HealthRow {
  label: string;
  status: 'ok' | 'warn' | 'bad';
  detail: string;
}

export default function MonitoringPage() {
  const { db, user, mode, projectId, pingBackend } = usePSE();
  const [ping, setPing] = useState<{ ok: boolean; latencyMs: number; detail: string } | null>(null);
  const [running, setRunning] = useState(false);
  const [ranAt, setRanAt] = useState<string>('');

  const runChecks = useCallback(async () => {
    setRunning(true);
    try {
      const result = await pingBackend();
      setPing(result);
      setRanAt(new Date().toISOString());
    } finally {
      setRunning(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    void runChecks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const counts = useMemo(
    () => [
      ['Businesses', db.businesses.length],
      ['Services', db.services.length],
      ['Transactions', db.transactions.length],
      ['Subscriptions', db.subscriptions.length],
      ['Investments', db.investments.length],
      ['Customers', db.customers.length],
      ['Announcements (published)', db.announcements.filter((a) => a.published).length],
      ['Contact messages (unread)', db.messages.filter((m) => !m.read).length],
      ['Users (admins)', db.users.filter((u) => u.role === 'admin').length],
      ['Audit log entries', db.auditLogs.length],
    ],
    [db],
  );

  const lastAudit = db.auditLogs.length
    ? [...db.auditLogs].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))[0]
    : null;

  const rows: HealthRow[] = [
    {
      label: 'Backend connection',
      status: ping ? (ping.ok ? 'ok' : 'bad') : 'warn',
      detail: ping
        ? `${ping.detail} Round trip: ${ping.latencyMs} ms.`
        : 'Not tested yet — press “Run checks”.',
    },
    {
      label: 'Mode',
      status: mode === 'firebase' ? 'ok' : 'warn',
      detail:
        mode === 'firebase'
          ? `Live Firebase mode (project: ${projectId || 'unknown'}).`
          : 'Local demo mode — data exists only in this browser. Connect Firebase for production.',
    },
    {
      label: 'Administrator access',
      status: user?.role === 'admin' ? 'ok' : 'warn',
      detail: user ? `Signed in as ${user.email} (role: ${user.role}).` : 'No active session.',
    },
    {
      label: 'Portfolio content',
      status: db.businesses.length > 0 ? 'ok' : 'warn',
      detail:
        db.businesses.length > 0
          ? `${db.businesses.length} businesses and ${db.services.length} services are loaded and visible publicly.`
          : 'No businesses loaded — the public portfolio page will be empty.',
    },
    {
      label: 'Financial records',
      status: db.transactions.length > 0 ? 'ok' : 'warn',
      detail:
        db.transactions.length > 0
          ? `${db.transactions.length} transactions recorded.`
          : 'No transactions yet — dashboards intentionally show zero until real records are entered.',
    },
    {
      label: 'Unread items',
      status: db.messages.some((m) => !m.read) || db.notifications.some((n) => !n.read) ? 'warn' : 'ok',
      detail: `${db.messages.filter((m) => !m.read).length} unread messages · ${db.notifications.filter((n) => !n.read).length} unread notifications.`,
    },
    {
      label: 'Last administrative activity',
      status: lastAudit ? 'ok' : 'warn',
      detail: lastAudit
        ? `${lastAudit.action} by ${lastAudit.actorEmail} at ${fmtDateTime(lastAudit.createdAt)}.`
        : 'No audit entries yet.',
    },
    {
      label: 'Browser online',
      status: typeof navigator !== 'undefined' && navigator.onLine ? 'ok' : 'bad',
      detail:
        typeof navigator !== 'undefined' && navigator.onLine
          ? 'This browser reports an active internet connection.'
          : 'Browser reports it is offline — live data may be stale.',
    },
  ];

  const dotClass = (s: HealthRow['status']) => (s === 'ok' ? 'dot dot-ok' : s === 'warn' ? 'dot dot-warn' : 'dot dot-bad');

  return (
    <>
      <PageHead
        title="System monitoring"
        sub={`Live health checks for PSE Businesses.${ranAt ? ` Last run: ${fmtDateTime(ranAt)}.` : ''}`}
      >
        <button type="button" className="btn btn-primary btn-sm" onClick={runChecks} disabled={running}>
          <RefreshCw size={15} /> {running ? 'Running checks…' : 'Run checks'}
        </button>
      </PageHead>

      <div className="split-grid">
        <div className="panel" style={{ marginBottom: 0 }}>
          <h2 style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
            <Activity size={19} style={{ color: 'var(--brand)' }} /> Health checks
          </h2>
          {rows.map((r) => (
            <div className="health-row" key={r.label}>
              <span className={dotClass(r.status)} />
              <div>
                <strong>{r.label}</strong>
                <div className="muted small">{r.detail}</div>
              </div>
            </div>
          ))}
          <p className="muted small" style={{ marginTop: 14, marginBottom: 0 }}>
            Checks run in this browser against the active backend. For server-side uptime, response times and
            error budgets, use Firebase Monitoring / Google Cloud Monitoring linked from the Integrations page.
          </p>
        </div>

        <div>
          <div className="panel">
            <h2>Data volumes</h2>
            <ul className="list-plain">
              {counts.map(([label, value]) => (
                <li key={String(label)}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </li>
              ))}
            </ul>
          </div>

          <div className="panel" style={{ marginBottom: 0 }}>
            <h2>Platform</h2>
            <dl className="kv-grid">
              <div>
                <dt>Application</dt>
                <dd>PSE Businesses (web)</dd>
              </div>
              <div>
                <dt>Backend</dt>
                <dd>{mode === 'firebase' ? `Firebase · ${projectId}` : 'Local browser storage'}</dd>
              </div>
              <div>
                <dt>Currency</dt>
                <dd>{db.settings.currency}</dd>
              </div>
              <div>
                <dt>Browser</dt>
                <dd style={{ fontSize: '0.82rem', overflowWrap: 'anywhere' }}>
                  {typeof navigator !== 'undefined' ? navigator.userAgent : '—'}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </>
  );
}
