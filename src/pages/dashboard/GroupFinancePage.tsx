import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Coins,
  Download,
  RefreshCw,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { usePSE } from '../../lib/store';
import { downloadCsv, fmtDate, fmtDateTime, fmtMonth, fmtMoney } from '../../lib/format';
import { fmtUsd, monitoringApi, type FinanceReport } from '../../lib/monitoring';
import { EmptyState, PageHead, Spinner, TextField } from '../../components/ui';

const CHART_COLORS = ['#171717', '#358192', '#6b6b6b', '#28626F'];

export default function GroupFinancePage() {
  const { toast, writeAudit } = usePSE();
  const [report, setReport] = useState<FinanceReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rates, setRates] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await monitoringApi.finance();
      setReport(data);
      const next: Record<string, string> = {};
      for (const row of data.byCurrency) {
        next[row.currency] = row.fxRate ? String(row.fxRate) : '';
      }
      setRates((prev) => ({ ...next, ...Object.fromEntries(Object.entries(prev).filter(([code]) => !next[code])) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Consolidated reporting could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const timeline = useMemo(
    () =>
      (report?.timeline ?? []).map((row) => ({
        ...row,
        label: fmtMonth(String(row.month)),
      })),
    [report],
  );

  const businessBars = useMemo(
    () =>
      (report?.byBusiness ?? [])
        .map((row) => ({ name: row.shortName, revenue: row.revenueUsd, slug: row.slug }))
        .sort((a, b) => b.revenue - a.revenue),
    [report],
  );

  const saveRates = async () => {
    const payload: Record<string, number> = {};
    for (const [code, value] of Object.entries(rates)) {
      const n = Number(value);
      if (Number.isFinite(n) && n > 0) payload[code] = n;
    }
    if (!Object.keys(payload).length) {
      toast('Enter at least one exchange rate to the US dollar.', 'error');
      return;
    }
    setSaving(true);
    try {
      await monitoringApi.saveExchangeRates(payload);
      await writeAudit('monitoring.fx.update', 'USD reporting rates', Object.keys(payload).join(', '));
      toast('Exchange rates recorded. USD figures now use these values.');
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'The rates could not be saved.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const exportReport = () => {
    if (!report) return;
    downloadCsv(
      `group-finance-${new Date().toISOString().slice(0, 10)}.csv`,
      report.byBusiness.flatMap((business) =>
        business.monthly.map((month) => ({
          Business: business.shortName,
          Month: month.month,
          Currency: business.currency,
          'Revenue (native)': month.usd && business.fxRate ? (month.usd / business.fxRate).toFixed(2) : '',
          'Revenue (USD)': Number.isFinite(month.usd) ? month.usd.toFixed(2) : '',
          Records: month.count,
        })),
      ),
    );
  };

  const totals = report?.totals;

  return (
    <>
      <PageHead
        title="Group finance"
        sub="Confirmed revenue, costs and money held for other people across every connected business."
      >
        <button type="button" className="btn btn-ghost btn-sm" onClick={exportReport} disabled={!report}>
          <Download size={15} /> Export
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={15} /> {loading ? 'Loading…' : 'Refresh'}
        </button>
      </PageHead>

      {loading ? (
        <Spinner />
      ) : error ? (
        <div className="panel">
          <EmptyState icon={<AlertTriangle size={40} />} title="Reporting unavailable" message={error}>
            <button type="button" className="btn btn-dark btn-sm" onClick={() => void load()}>
              Try again
            </button>
          </EmptyState>
        </div>
      ) : !report || !report.byBusiness.length ? (
        <div className="panel">
          <EmptyState
            icon={<BarChart3 size={40} />}
            title="No consolidated revenue yet"
            message="Once a connected business confirms a payment for its own products, it appears here. Pending payments and other people's earnings are never counted."
          >
            <Link to="/dashboard/monitoring" className="btn btn-primary btn-sm">Open monitoring</Link>
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Confirmed revenue</span>
                <span className="kpi-icon green"><TrendingUp size={19} /></span>
              </div>
              <span className="kpi-value">{fmtUsd(totals?.companyRevenueUsd)}</span>
              <span className="muted small">USD consolidated · {report.byCurrency.length} currencies</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Operating costs</span>
                <span className="kpi-icon red"><TrendingDown size={19} /></span>
              </div>
              <span className="kpi-value">{fmtUsd(totals?.expensesUsd)}</span>
              <span className="muted small">Recorded by the businesses</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Net platform earnings</span>
                <span className="kpi-icon"><Coins size={19} /></span>
              </div>
              <span className="kpi-value">{fmtUsd(totals?.netRevenueUsd)}</span>
              <span className="muted small">Confirmed revenue minus costs</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Pending payments</span>
                <span className="kpi-icon red"><AlertTriangle size={19} /></span>
              </div>
              <span className="kpi-value">{fmtUsd(totals?.pendingUsd)}</span>
              <span className="muted small">Never counted as collected</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Refunds</span>
                <span className="kpi-icon red"><TrendingDown size={19} /></span>
              </div>
              <span className="kpi-value">{fmtUsd(totals?.refundsUsd)}</span>
              <span className="muted small">Removed from revenue</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Held for others</span>
                <span className="kpi-icon"><Wallet size={19} /></span>
              </div>
              <span className="kpi-value">{fmtUsd(totals?.walletBalancesUsd)}</span>
              <span className="muted small">Wallets, payouts and earnings</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Processed value</span>
                <span className="kpi-icon"><BarChart3 size={19} /></span>
              </div>
              <span className="kpi-value">{fmtUsd(totals?.grossVolumeUsd)}</span>
              <span className="muted small">Gross volume · not revenue</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Withdrawals paid</span>
                <span className="kpi-icon"><Wallet size={19} /></span>
              </div>
              <span className="kpi-value">{fmtUsd(totals?.withdrawalsUsd)}</span>
              <span className="muted small">Driver, seller and creator payouts</span>
            </div>
          </div>

          <div className="split-grid">
            <div className="panel" style={{ marginBottom: 0 }}>
              <h2>Revenue by business</h2>
              <div className="chart-box" style={{ height: 260 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={businessBars} margin={{ top: 10, right: 8, left: 8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eee" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 12 }} axisLine={false} tickLine={false} width={64} />
                    <Tooltip
                      formatter={(value: number) => fmtUsd(value)}
                      contentStyle={{ background: '#171717', color: '#fff', border: 'none', borderRadius: 8, fontSize: '0.85rem' }}
                    />
                    <Bar dataKey="revenue" name="Confirmed revenue (USD)" fill="#171717" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <ul className="list-plain">
                {report.byBusiness.map((business) => (
                  <li key={business.slug}>
                    <span>
                      <Link to={`/dashboard/businesses/${business.slug}`}>{business.name}</Link>
                      <div className="muted small">
                        {business.revenueRecords} revenue records · {business.currency}
                        {business.fxRate ? ` @ ${business.fxRate}` : ' · rate not recorded'}
                      </div>
                    </span>
                    <strong>{fmtUsd(business.revenueUsd)}</strong>
                  </li>
                ))}
              </ul>
            </div>

            <div className="panel" style={{ marginBottom: 0 }}>
              <h2>Revenue by month</h2>
              {timeline.length ? (
                <div className="chart-box" style={{ height: 260 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={timeline} margin={{ top: 10, right: 8, left: 8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#eee" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 12 }} axisLine={false} tickLine={false} width={64} />
                      <Tooltip
                        formatter={(value: number, name: string) => [fmtUsd(value), name]}
                        contentStyle={{ background: '#171717', color: '#fff', border: 'none', borderRadius: 8, fontSize: '0.85rem' }}
                      />
                      <Legend />
                      {report.byBusiness.map((business, index) => (
                        <Bar
                          key={business.slug}
                          dataKey={business.slug}
                          name={business.shortName}
                          fill={CHART_COLORS[index % CHART_COLORS.length]}
                          radius={[4, 4, 0, 0]}
                        />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="muted">Monthly revenue appears once confirmed payments are recorded.</p>
              )}
            </div>
          </div>

          <div className="panel mt-24">
            <h2>Revenue by year</h2>
            {(report.byYear ?? []).length ? (
              <div className="table-wrap" style={{ border: 'none', boxShadow: 'none' }}>
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Year</th>
                      <th style={{ textAlign: 'right' }}>Confirmed revenue (USD)</th>
                      <th style={{ textAlign: 'right' }}>Revenue records</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.byYear.map((row) => (
                      <tr key={row.year}>
                        <td><strong>{row.year}</strong></td>
                        <td style={{ textAlign: 'right' }}>{fmtUsd(row.usd)}</td>
                        <td style={{ textAlign: 'right' }}>{row.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted">Yearly revenue appears once confirmed revenue records exist.</p>
            )}
          </div>

          <div className="panel mt-24">
            <h2>Original currencies</h2>
            <div className="table-wrap" style={{ border: 'none', boxShadow: 'none' }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Currency</th>
                    <th style={{ textAlign: 'right' }}>Confirmed revenue</th>
                    <th style={{ textAlign: 'right' }}>USD</th>
                    <th>Rate used</th>
                    <th>Rate recorded</th>
                  </tr>
                </thead>
                <tbody>
                  {report.byCurrency.map((row) => (
                    <tr key={row.currency}>
                      <td><strong>{row.currency}</strong></td>
                      <td style={{ textAlign: 'right' }}>{fmtMoney(row.amount, row.currency)}</td>
                      <td style={{ textAlign: 'right' }}>{row.fxMissing ? 'Rate not recorded' : fmtUsd(row.usd)}</td>
                      <td>{row.fxRate ?? '—'}</td>
                      <td>{row.fxAsOf ? fmtDateTime(row.fxAsOf) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="form-grid" style={{ marginTop: 18 }}>
              {Object.keys(rates).map((code) => (
                <TextField
                  key={code}
                  label={`Value of 1 ${code} in USD`}
                  type="number"
                  step="0.000001"
                  min="0"
                  value={rates[code]}
                  onChange={(e) => setRates((prev) => ({ ...prev, [code]: e.target.value }))}
                  hint="recorded rate"
                />
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 16 }}>
              <button type="button" className="btn btn-dark btn-sm" onClick={saveRates} disabled={saving}>
                {saving ? 'Saving…' : 'Record exchange rates'}
              </button>
              <span className="muted small">
                USD figures use these recorded rates and their recorded dates. PSE never invents a rate.
              </span>
            </div>
          </div>

          <div className="panel" style={{ marginBottom: 0 }}>
            <h2 style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
              <ShieldCheck size={19} style={{ color: 'var(--brand)' }} /> What is counted
            </h2>
            <ul className="list-plain">
              <li><span>Confirmed revenue</span><strong>Only confirmed commission, platform fees and platform subscriptions</strong></li>
              <li><span>Pending payments</span><strong>Reported separately · never counted as collected</strong></li>
              <li><span>Driver, seller and creator earnings</span><strong>Held for others · never company revenue</strong></li>
              <li><span>Wallet balances</span><strong>Custody of customer money · never company revenue</strong></li>
              <li><span>Duplicates</span><strong>One source record = one monitoring record, so nothing is counted twice</strong></li>
            </ul>
            <p className="muted small" style={{ marginBottom: 0 }}>
              Snapshot generated {fmtDateTime(report.generatedAt)}. Source records remain unchanged in each
              business; see <Link to="/dashboard/monitoring">Monitoring centre</Link> for synchronization details.
            </p>
            <div style={{ marginTop: 12 }}>
              <Link to="/dashboard/businesses" className="btn btn-outline-dark btn-sm">
                Open a business <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </>
      )}
    </>
  );
}
