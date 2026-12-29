import { useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  FileJson,
  FileSpreadsheet,
  HandCoins,
  Printer,
  Repeat,
  Users,
  Wallet,
} from 'lucide-react';
import { usePSE } from '../../lib/store';
import { downloadCsv, downloadJson, fmtDate, fmtMoney, fmtMonth } from '../../lib/format';
import { PageHead } from '../../components/ui';

export default function ReportsPage() {
  const { db, writeAudit, toast } = usePSE();
  const currency = db.settings.currency;
  const [busy, setBusy] = useState(false);

  const bizName = (id: string) => db.businesses.find((b) => b.id === id)?.name ?? '—';

  const businessRows = useMemo(() => {
    return db.businesses.map((b) => {
      const rev = db.transactions
        .filter((t) => t.businessId === b.id && t.type === 'revenue')
        .reduce((s, t) => s + Number(t.amount || 0), 0);
      const exp = db.transactions
        .filter((t) => t.businessId === b.id && t.type === 'expense')
        .reduce((s, t) => s + Number(t.amount || 0), 0);
      return {
        business: b.name,
        sector: b.sector,
        revenue: rev,
        expenses: exp,
        net: rev - exp,
        subscriptions: db.subscriptions.filter((s) => s.businessId === b.id && s.status === 'active').length,
        investmentsConfirmed: db.investments
          .filter((i) => i.businessId === b.id && i.status === 'confirmed')
          .reduce((s, i) => s + Number(i.amount || 0), 0),
        customers: db.customers.filter((c) => c.businessId === b.id).length,
      };
    });
  }, [db.businesses, db.transactions, db.subscriptions, db.investments, db.customers]);

  const totals = useMemo(
    () => ({
      revenue: businessRows.reduce((s, r) => s + r.revenue, 0),
      expenses: businessRows.reduce((s, r) => s + r.expenses, 0),
      net: businessRows.reduce((s, r) => s + r.net, 0),
      subscriptions: businessRows.reduce((s, r) => s + r.subscriptions, 0),
      investments: businessRows.reduce((s, r) => s + r.investmentsConfirmed, 0),
      customers: businessRows.reduce((s, r) => s + r.customers, 0),
    }),
    [businessRows],
  );

  const monthlyRows = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 6 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const inMonth = db.transactions.filter((t) => (t.date || '').startsWith(key));
      const rev = inMonth.filter((t) => t.type === 'revenue').reduce((s, t) => s + Number(t.amount || 0), 0);
      const exp = inMonth.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount || 0), 0);
      return { month: fmtMonth(key), revenue: rev, expenses: exp, net: rev - exp, transactions: inMonth.length };
    });
  }, [db.transactions]);

  const categoryRows = (type: 'revenue' | 'expense') => {
    const map = new Map<string, number>();
    db.transactions
      .filter((t) => t.type === type)
      .forEach((t) => map.set(t.category, (map.get(t.category) || 0) + Number(t.amount || 0)));
    return [...map.entries()].map(([category, total]) => ({ category, total })).sort((a, b) => b.total - a.total);
  };

  const exportWithAudit = async (label: string, fn: () => void) => {
    setBusy(true);
    try {
      fn();
      await writeAudit('report.export', label);
      toast(`${label} downloaded.`);
    } finally {
      setBusy(false);
    }
  };

  const exportsList = [
    {
      icon: <Wallet size={20} />,
      title: 'Transactions',
      desc: `${db.transactions.length} revenue & expense records`,
      run: () =>
        exportWithAudit('Transactions CSV', () =>
          downloadCsv('pse-transactions.csv', db.transactions.map((t) => ({
            date: t.date, type: t.type, business: bizName(t.businessId), category: t.category,
            description: t.description, amount: t.amount, paymentMethod: t.paymentMethod, reference: t.reference || '',
          }))),
        ),
    },
    {
      icon: <Repeat size={20} />,
      title: 'Subscriptions',
      desc: `${db.subscriptions.length} subscription records`,
      run: () =>
        exportWithAudit('Subscriptions CSV', () =>
          downloadCsv('pse-subscriptions.csv', db.subscriptions.map((s) => ({
            customer: s.customerName, business: bizName(s.businessId), plan: s.plan, amount: s.amount,
            billingCycle: s.billingCycle, status: s.status, startDate: s.startDate, nextBillingDate: s.nextBillingDate || '',
          }))),
        ),
    },
    {
      icon: <HandCoins size={20} />,
      title: 'Investments',
      desc: `${db.investments.length} investment records`,
      run: () =>
        exportWithAudit('Investments CSV', () =>
          downloadCsv('pse-investments.csv', db.investments.map((i) => ({
            investor: i.investorName, business: bizName(i.businessId), type: i.type, amount: i.amount,
            status: i.status, date: i.date, notes: i.notes || '',
          }))),
        ),
    },
    {
      icon: <Users size={20} />,
      title: 'Customers',
      desc: `${db.customers.length} customer records`,
      run: () =>
        exportWithAudit('Customers CSV', () =>
          downloadCsv('pse-customers.csv', db.customers.map((c) => ({
            name: c.name, email: c.email, phone: c.phone || '', type: c.type,
            business: c.businessId ? bizName(c.businessId) : '', status: c.status, joinedAt: c.joinedAt,
          }))),
        ),
    },
    {
      icon: <FileJson size={20} />,
      title: 'Full platform backup (JSON)',
      desc: 'Every collection, exactly as stored',
      run: () =>
        exportWithAudit('Full backup JSON', () =>
          downloadJson(`pse-backup-${new Date().toISOString().slice(0, 10)}.json`, {
            exportedAt: new Date().toISOString(),
            exportedBy: db.settings.platformName,
            data: db,
          })),
    },
  ];

  return (
    <>
      <PageHead title="Reports" sub="A clear financial picture of Pilots Sales Enterprise — generated live from recorded data, ready to export or print.">
        <button type="button" className="btn btn-dark btn-sm" onClick={() => window.print()}>
          <Printer size={15} /> Print report
        </button>
      </PageHead>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Total revenue</span><span className="kpi-icon green"><BarChart3 size={19} /></span></div>
          <span className="kpi-value">{fmtMoney(totals.revenue, currency)}</span>
          <span className="muted small">All businesses, all time</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Total expenses</span><span className="kpi-icon red"><Wallet size={19} /></span></div>
          <span className="kpi-value">{fmtMoney(totals.expenses, currency)}</span>
          <span className="muted small">All businesses, all time</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Net position</span><span className="kpi-icon"><BarChart3 size={19} /></span></div>
          <span className={`kpi-value ${totals.net < 0 ? 'money-neg' : 'money-pos'}`}>{fmtMoney(totals.net, currency)}</span>
          <span className="muted small">Revenue minus expenses</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Generated</span><span className="kpi-icon"><FileSpreadsheet size={19} /></span></div>
          <span className="kpi-value" style={{ fontSize: '1.05rem', paddingTop: 6 }}>{fmtDate(new Date().toISOString())}</span>
          <span className="muted small">Currency: {currency}</span>
        </div>
      </div>

      <div className="panel">
        <h2>Performance by business</h2>
        {businessRows.length > 0 ? (
          <div className="table-wrap" style={{ border: 'none', boxShadow: 'none' }}>
            <table className="tbl" style={{ minWidth: 720 }}>
              <thead>
                <tr>
                  <th>Business</th>
                  <th style={{ textAlign: 'right' }}>Revenue</th>
                  <th style={{ textAlign: 'right' }}>Expenses</th>
                  <th style={{ textAlign: 'right' }}>Net</th>
                  <th style={{ textAlign: 'right' }}>Active subs</th>
                  <th style={{ textAlign: 'right' }}>Confirmed investments</th>
                  <th style={{ textAlign: 'right' }}>Customers</th>
                </tr>
              </thead>
              <tbody>
                {businessRows.map((r) => (
                  <tr key={r.business}>
                    <td>
                      <strong>{r.business}</strong>
                      <div className="muted small">{r.sector}</div>
                    </td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(r.revenue, currency)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(r.expenses, currency)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <strong className={r.net < 0 ? 'money-neg' : 'money-pos'}>{fmtMoney(r.net, currency)}</strong>
                    </td>
                    <td style={{ textAlign: 'right' }}>{r.subscriptions}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(r.investmentsConfirmed, currency)}</td>
                    <td style={{ textAlign: 'right' }}>{r.customers}</td>
                  </tr>
                ))}
                <tr style={{ background: '#F4F4F4', fontWeight: 700 }}>
                  <td>PSE Businesses total</td>
                  <td style={{ textAlign: 'right' }}>{fmtMoney(totals.revenue, currency)}</td>
                  <td style={{ textAlign: 'right' }}>{fmtMoney(totals.expenses, currency)}</td>
                  <td style={{ textAlign: 'right' }}>{fmtMoney(totals.net, currency)}</td>
                  <td style={{ textAlign: 'right' }}>{totals.subscriptions}</td>
                  <td style={{ textAlign: 'right' }}>{fmtMoney(totals.investments, currency)}</td>
                  <td style={{ textAlign: 'right' }}>{totals.customers}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">No businesses yet — add businesses, then record financial activity to populate this report.</p>
        )}
      </div>

      <div className="split-grid">
        <div className="panel" style={{ marginBottom: 0 }}>
          <h2>Last 6 months</h2>
          <div className="table-wrap" style={{ border: 'none', boxShadow: 'none' }}>
            <table className="tbl" style={{ minWidth: 420 }}>
              <thead>
                <tr>
                  <th>Month</th>
                  <th style={{ textAlign: 'right' }}>Revenue</th>
                  <th style={{ textAlign: 'right' }}>Expenses</th>
                  <th style={{ textAlign: 'right' }}>Net</th>
                </tr>
              </thead>
              <tbody>
                {monthlyRows.map((r) => (
                  <tr key={r.month}>
                    <td>{r.month}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(r.revenue, currency)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(r.expenses, currency)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <strong className={r.net < 0 ? 'money-neg' : 'money-pos'}>{fmtMoney(r.net, currency)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel" style={{ marginBottom: 0 }}>
          <h2>By category (all time)</h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
            <div>
              <h3 style={{ fontSize: '0.95rem' }}>Revenue</h3>
              {categoryRows('revenue').length ? (
                <ul className="list-plain">
                  {categoryRows('revenue').map((r) => (
                    <li key={r.category}>
                      <span>{r.category}</span>
                      <strong>{fmtMoney(r.total, currency)}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">No revenue recorded.</p>
              )}
            </div>
            <div>
              <h3 style={{ fontSize: '0.95rem' }}>Expenses</h3>
              {categoryRows('expense').length ? (
                <ul className="list-plain">
                  {categoryRows('expense').map((r) => (
                    <li key={r.category}>
                      <span>{r.category}</span>
                      <strong>{fmtMoney(r.total, currency)}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">No expenses recorded.</p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="panel mt-24">
        <h2>Exports</h2>
        <p className="muted">
          Download real records for accounting, audits or backups. Every export is recorded in the audit log.
        </p>
        <div className="grid grid-3">
          {exportsList.map((item) => (
            <div key={item.title} className="card card-pad" style={{ boxShadow: 'none' }}>
              <span className="icon-tile" style={{ marginBottom: 12 }}>{item.icon}</span>
              <h3 style={{ fontSize: '1rem' }}>{item.title}</h3>
              <p className="muted small">{item.desc}</p>
              <button type="button" className="btn btn-dark btn-sm" onClick={item.run} disabled={busy}>
                <Download size={14} /> Download
              </button>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
