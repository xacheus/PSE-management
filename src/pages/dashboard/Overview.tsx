import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Bell,
  HandCoins,
  Repeat,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { usePSE } from '../../lib/store';
import { fmtDateTime, fmtMoney, fmtMonth } from '../../lib/format';
import {
  connectionStatusLabel,
  fmtUsd,
  freshnessLabel,
  monitoringApi,
  type MonitoringOverview,
} from '../../lib/monitoring';
import { EmptyState, TxnTypeBadge } from '../../components/ui';

const PIE_COLORS = ['#171717', '#358192', '#6b6b6b', '#c9c9c9', '#28626F', '#444444'];

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function Overview() {
  const { db, user } = usePSE();
  const currency = db.settings.currency;
  const [monitoring, setMonitoring] = useState<MonitoringOverview | null>(null);

  useEffect(() => {
    let active = true;
    monitoringApi
      .overview()
      .then((result) => {
        if (active) setMonitoring(result);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const totals = useMemo(() => {
    const revenue = db.transactions.filter((t) => t.type === 'revenue').reduce((s, t) => s + Number(t.amount || 0), 0);
    const expenses = db.transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount || 0), 0);
    const activeSubs = db.subscriptions.filter((s) => s.status === 'active');
    const monthlyRecurring = activeSubs
      .filter((s) => s.billingCycle === 'monthly')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const investments = db.investments
      .filter((i) => i.status !== 'returned')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    return { revenue, expenses, net: revenue - expenses, activeSubs: activeSubs.length, monthlyRecurring, investments };
  }, [db.transactions, db.subscriptions, db.investments]);

  const monthly = useMemo(() => {
    const now = new Date();
    const out: Array<{ month: string; label: string; revenue: number; expenses: number }> = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = monthKey(d);
      const inMonth = db.transactions.filter((t) => (t.date || '').startsWith(key));
      out.push({
        month: key,
        label: fmtMonth(key),
        revenue: inMonth.filter((t) => t.type === 'revenue').reduce((s, t) => s + Number(t.amount || 0), 0),
        expenses: inMonth.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount || 0), 0),
      });
    }
    return out;
  }, [db.transactions]);

  const byBusiness = useMemo(() => {
    return db.businesses
      .map((b) => ({
        name: b.name,
        value: db.transactions
          .filter((t) => t.businessId === b.id && t.type === 'revenue')
          .reduce((s, t) => s + Number(t.amount || 0), 0),
      }))
      .filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [db.businesses, db.transactions]);

  const recentTxns = [...db.transactions]
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 6);
  const bizName = (id: string) => db.businesses.find((b) => b.id === id)?.name ?? '—';
  const unread = db.notifications.filter((n) => !n.read).length;
  const hasFinance = db.transactions.length > 0;
  const moneyTip = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null;
    return (
      <div style={{ background: '#171717', color: '#fff', padding: '10px 12px', borderRadius: 8, fontSize: '0.85rem' }}>
        <div style={{ fontWeight: 700, marginBottom: 4 }}>{label}</div>
        {payload.map((p: any) => (
          <div key={p.dataKey}>
            {p.name}: <strong>{fmtMoney(Number(p.value || 0), currency)}</strong>
          </div>
        ))}
      </div>
    );
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Executive overview</h1>
          <p className="sub">
            Welcome back, {user?.displayName || 'Administrator'}. Every figure below is calculated from
            records stored in PSE Businesses, nothing is estimated or invented.
          </p>
        </div>
        <div className="toolbar-group">
          <Link to="/dashboard/finance" className="btn btn-primary btn-sm">
            Add a transaction <ArrowRight size={15} />
          </Link>
          <Link to="/dashboard/reports" className="btn btn-dark btn-sm">
            View reports
          </Link>
        </div>
      </div>

      {!hasFinance && (
        <div className="alert alert-info" role="status">
          <BarChart3 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            <strong>No financial records yet.</strong> Totals and charts will appear here as soon as real
            revenue and expenses are entered under <Link to="/dashboard/finance">Finance</Link>. PSE
            Businesses never shows sample figures as business performance.
          </span>
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total revenue (all time)</span>
            <span className="kpi-icon green"><TrendingUp size={19} /></span>
          </div>
          <span className="kpi-value">{fmtMoney(totals.revenue, currency)}</span>
          <span className="muted small">{db.transactions.filter((t) => t.type === 'revenue').length} revenue records</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Connected business revenue</span>
            <span className="kpi-icon green"><TrendingUp size={19} /></span>
          </div>
          <span className="kpi-value">{fmtUsd(monitoring?.totals.companyRevenueUsd)}</span>
          <span className="muted small">Confirmed · all connected businesses</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Pending payments</span>
            <span className="kpi-icon red"><Wallet size={19} /></span>
          </div>
          <span className="kpi-value">{fmtUsd(monitoring?.totals.pendingUsd)}</span>
          <span className="muted small">Awaiting confirmation</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total expenses (all time)</span>
            <span className="kpi-icon red"><TrendingDown size={19} /></span>
          </div>
          <span className="kpi-value">{fmtMoney(totals.expenses, currency)}</span>
          <span className="muted small">{db.transactions.filter((t) => t.type === 'expense').length} expense records</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Net position</span>
            <span className="kpi-icon"><Wallet size={19} /></span>
          </div>
          <span className={`kpi-value ${totals.net < 0 ? 'money-neg' : ''}`}>
            {fmtMoney(totals.net, currency)}
          </span>
          <span className="muted small">Revenue minus expenses</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Active subscriptions</span>
            <span className="kpi-icon"><Repeat size={19} /></span>
          </div>
          <span className="kpi-value">{totals.activeSubs}</span>
          <span className="muted small">
            {fmtMoney(totals.monthlyRecurring, currency)} monthly recurring
          </span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Customers</span>
            <span className="kpi-icon"><Users size={19} /></span>
          </div>
          <span className="kpi-value">{db.customers.length}</span>
          <span className="muted small">{db.messages.filter((m) => !m.read).length} unread messages</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Investments under management</span>
            <span className="kpi-icon"><HandCoins size={19} /></span>
          </div>
          <span className="kpi-value">{fmtMoney(totals.investments, currency)}</span>
          <span className="muted small">Excludes returned investments</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Businesses</span>
            <span className="kpi-icon"><BarChart3 size={19} /></span>
          </div>
          <span className="kpi-value">{db.businesses.length}</span>
          <span className="muted small">{db.services.filter((s) => s.status === 'active').length} active services</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Notifications</span>
            <span className="kpi-icon red"><Bell size={19} /></span>
          </div>
          <span className="kpi-value">{unread} unread</span>
          <span className="muted small">
            <Link to="/dashboard/notifications">Open notification centre</Link>
          </span>
        </div>
      </div>

      <div className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>Connected businesses</h2>
          <Link to="/dashboard/monitoring" className="btn btn-ghost btn-sm">
            Monitoring centre <ArrowRight size={14} />
          </Link>
        </div>
        <div className="table-wrap" style={{ border: 'none', boxShadow: 'none' }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Business</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>People</th>
                <th style={{ textAlign: 'right' }}>Confirmed revenue (USD)</th>
                <th style={{ textAlign: 'right' }}>Pending (USD)</th>
                <th>Freshness</th>
                <th style={{ textAlign: 'right' }}>Open</th>
              </tr>
            </thead>
            <tbody>
              {(monitoring?.connections ?? []).map((connection) => (
                <tr key={connection.slug}>
                  <td>
                    <strong>{connection.shortName}</strong>
                    <div className="muted small">{connection.sector}</div>
                  </td>
                  <td>
                    <span className={`badge ${connection.status === 'connected' ? 'badge-green' : connection.status === 'needs-attention' ? 'badge-amber' : 'badge-black'}`}>
                      {connectionStatusLabel(connection.status)}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>{(connection.metrics?.users.total ?? 0).toLocaleString()}</td>
                  <td style={{ textAlign: 'right' }}>{fmtUsd(connection.metrics?.usdTotal?.companyRevenue ?? 0)}</td>
                  <td style={{ textAlign: 'right' }}>{fmtUsd(connection.metrics?.usdTotal?.pending ?? 0)}</td>
                  <td>{freshnessLabel(connection.freshnessMinutes)}</td>
                  <td style={{ textAlign: 'right' }}>
                    <Link to={`/dashboard/businesses/${connection.slug}`} className="btn btn-outline-dark btn-sm">
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
              {!(monitoring?.connections ?? []).length && (
                <tr>
                  <td colSpan={7} className="muted">
                    Monitoring data will appear here once a business connection reports its first snapshot.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="split-grid mt-24">
        <div className="panel" style={{ marginBottom: 0 }}>
          <h2>Revenue vs expenses, last 6 months</h2>
          {hasFinance ? (
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly} margin={{ top: 10, right: 8, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eee" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12 }} axisLine={false} tickLine={false} tickFormatter={(v: number) => `${v}`} width={56} />
                  <Tooltip content={moneyTip} cursor={{ fill: 'rgba(53,130,146,0.06)' }} />
                  <Legend />
                  <Bar dataKey="revenue" name="Revenue" fill="#171717" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses" fill="#D62828" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState
              icon={<BarChart3 size={40} />}
              title="Chart waiting for data"
              message="Add revenue or expense transactions and this chart will plot the last six months automatically."
            >
              <Link to="/dashboard/finance" className="btn btn-primary btn-sm">Add first transaction</Link>
            </EmptyState>
          )}
        </div>

        <div className="panel" style={{ marginBottom: 0 }}>
          <h2>Revenue by business</h2>
          {byBusiness.length > 0 ? (
            <>
              <div className="chart-box" style={{ height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={byBusiness} dataKey="value" nameKey="name" outerRadius={82} innerRadius={48} paddingAngle={2}>
                      {byBusiness.map((entry, i) => (
                        <Cell key={entry.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: number, name: string) => [fmtMoney(Number(value), currency), name]}
                      contentStyle={{ background: '#171717', color: '#fff', border: 'none', borderRadius: 8, fontSize: '0.85rem' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="list-plain">
                {byBusiness.map((b, i) => (
                  <li key={b.name}>
                    <span>
                      <span className="dot" style={{ display: 'inline-block', background: PIE_COLORS[i % PIE_COLORS.length], marginRight: 8 }} />
                      {b.name}
                    </span>
                    <strong>{fmtMoney(b.value, currency)}</strong>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <EmptyState
              icon={<Wallet size={40} />}
              title="No revenue recorded yet"
              message="Revenue by business will appear once revenue transactions are added."
            />
          )}
        </div>
      </div>

      <div className="split-grid mt-24">
        <div className="panel" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <h2>Recent transactions</h2>
            <Link to="/dashboard/finance" className="btn btn-ghost btn-sm">Open finance <ArrowRight size={14} /></Link>
          </div>
          {recentTxns.length > 0 ? (
            <div className="table-wrap" style={{ border: 'none', boxShadow: 'none' }}>
              <table className="tbl" style={{ minWidth: 480 }}>
                <thead>
                  <tr>
                    <th>Description</th>
                    <th>Business</th>
                    <th>Type</th>
                    <th style={{ textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {recentTxns.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <strong>{t.description}</strong>
                        <div className="muted small">{t.date} · {t.category}</div>
                      </td>
                      <td>{bizName(t.businessId)}</td>
                      <td><TxnTypeBadge type={t.type} /></td>
                      <td style={{ textAlign: 'right' }}>
                        <span className={t.type === 'revenue' ? 'money-pos' : 'money-neg'}>
                          {t.type === 'revenue' ? '+' : '−'}{fmtMoney(Number(t.amount), currency)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">No transactions recorded yet.</p>
          )}
        </div>

        <div className="panel" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <h2>Recent activity</h2>
            <Link to="/dashboard/audit-logs" className="btn btn-ghost btn-sm">Audit logs <ArrowRight size={14} /></Link>
          </div>
          {db.auditLogs.length > 0 ? (
            <ul className="list-plain">
              {db.auditLogs.slice(0, 6).map((log) => (
                <li key={log.id} style={{ alignItems: 'flex-start' }}>
                  <span>
                    <strong>{log.action}</strong>
                    <div className="muted small">
                      {log.target}
                      {log.details ? `, ${log.details}` : ''}
                    </div>
                    <div className="muted small">{log.actorEmail}</div>
                  </span>
                  <span className="muted small" style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(log.createdAt)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">
              Administrative actions (creating records, changing roles) will be recorded here with the
              responsible administrator and timestamp.
            </p>
          )}
        </div>
      </div>
    </>
  );
}
