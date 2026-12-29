import { useMemo, useState } from 'react';
import { Activity, RefreshCw } from 'lucide-react';
import { usePSE } from '../../lib/store';
import { aiSecretaryConfig, getAiSecretaryStatus, isAiSecretaryFirebaseConfigured } from '../../lib/aiSecretary';
import { isAiSecretaryFirebaseReady } from '../../lib/aiSecretaryFirebase';
import { BUSINESS_SERVICE_ACCOUNTS, type BusinessServiceAccountStatus } from '../../lib/monitoring';
import { fmtDateTime } from '../../lib/format';
import { PageHead } from '../../components/ui';

interface HealthRow {
  label: string;
  status: 'ok' | 'warn' | 'bad';
  detail: string;
}

export default function MonitoringPage() {
  const { db, user, projectId, pingBackend, fetchBusinessMonitoringStatus } = usePSE();
  const [ping, setPing] = useState<{ ok: boolean; latencyMs: number; detail: string } | null>(null);
  const [businessKeys, setBusinessKeys] = useState<BusinessServiceAccountStatus[] | null>(null);
  const [running, setRunning] = useState(false);
  const [ranAt, setRanAt] = useState<string>('');

  const runChecks = async () => {
    setRunning(true);
    try {
      // The per-business PSE_<BUSINESS>_SERVICE_ACCOUNT_KEY values are
      // server-only env vars; the admin-only Cloud Function reports their
      // configured/valid state without ever returning key material.
      const [result, keys] = await Promise.all([pingBackend(), fetchBusinessMonitoringStatus()]);
      setPing(result);
      setBusinessKeys(keys);
      setRanAt(new Date().toISOString());
    } finally {
      setRunning(false);
    }
  };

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

  const aiSecretaryStatus = getAiSecretaryStatus();

  const businessKeyRows: HealthRow[] = BUSINESS_SERVICE_ACCOUNTS.map((b) => {
    const found = businessKeys?.find((k) => k.business === b.slug);
    if (!businessKeys) {
      return {
        label: `${b.label} monitoring key`,
        status: 'warn',
        detail: `Not checked yet — run checks to ask the server. Set ${b.envVar} in the functions environment (server-only).`,
      };
    }
    if (!found?.configured) {
      return {
        label: `${b.label} monitoring key`,
        status: 'warn',
        detail: `Not set — add ${b.envVar} to functions/.env (or Secret Manager), then redeploy functions.`,
      };
    }
    if (!found.validFormat) {
      return {
        label: `${b.label} monitoring key`,
        status: 'bad',
        detail: `${b.envVar} is set but does not parse as a service-account JSON key (raw single-line JSON or base64).`,
      };
    }
    return {
      label: `${b.label} monitoring key`,
      status: 'ok',
      detail: `Configured on the server (${b.envVar}); key format valid and never exposed to the browser.`,
    };
  });

  const rows: HealthRow[] = [
    {
      label: 'Backend connection',
      status: ping ? (ping.ok ? 'ok' : 'bad') : 'warn',
      detail: ping
        ? `${ping.detail} Round trip: ${ping.latencyMs} ms.`
        : 'Not tested yet.',
    },
    ...businessKeyRows,
    {
      label: 'AI Secretary',
      status: aiSecretaryStatus === 'configured' && isAiSecretaryFirebaseReady() ? 'ok' : 'warn',
      detail:
        aiSecretaryStatus === 'configured'
          ? `Enabled in this build${aiSecretaryConfig.model ? ` · model ${aiSecretaryConfig.model}` : ' · server-default model'} · Firebase ${aiSecretaryConfig.firebase.projectId || 'not set'}${isAiSecretaryFirebaseReady() ? ' (initialised)' : ''}. Server provider key is never exposed to the browser.`
          : aiSecretaryStatus === 'missing-endpoint'
            ? 'Enabled (VITE_AI_SECRETARY_ENABLED) but VITE_AI_SECRETARY_ENDPOINT_URL is not set in this build.'
            : 'Disabled — set VITE_AI_SECRETARY_ENABLED=true and VITE_AI_SECRETARY_ENDPOINT_URL, then rebuild. See docs/AI_SECRETARY_SETUP.md.',
    },
    {
      label: 'AI Secretary Firebase',
      status: isAiSecretaryFirebaseReady() ? 'ok' : isAiSecretaryFirebaseConfigured ? 'warn' : 'warn',
      detail: isAiSecretaryFirebaseReady()
        ? `Dedicated app "ai-secretary" initialised on project ${aiSecretaryConfig.firebase.projectId}${aiSecretaryConfig.firebase.dedicated ? ' (dedicated VITE_AI_SECRETARY_FIREBASE_*)' : ' (main VITE_FIREBASE_* fallback)'}.`
        : 'Not initialised — set VITE_AI_SECRETARY_FIREBASE_* (or VITE_FIREBASE_*) in this build. See docs/AI_SECRETARY_SETUP.md.',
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
                <dd>{projectId ? `Firebase · ${projectId}` : 'Firebase not configured'}</dd>
              </div>
              <div>
                <dt>Business monitoring keys</dt>
                <dd>
                  {businessKeys === null
                    ? 'Not checked yet (server-side)'
                    : `${businessKeys.filter((k) => k.configured && k.validFormat).length}/${BUSINESS_SERVICE_ACCOUNTS.length} configured`}
                </dd>
              </div>
              <div>
                <dt>AI Secretary</dt>
                <dd>
                  {aiSecretaryStatus === 'configured'
                    ? 'Configured in this build'
                    : aiSecretaryStatus === 'missing-endpoint'
                      ? 'Enabled — endpoint missing'
                      : 'Disabled'}
                </dd>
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
