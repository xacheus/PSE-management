import { useMemo, useState, type FormEvent } from 'react';
import { Download, Pencil, Plus, Search, Trash2, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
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
import { downloadCsv, fmtDate, fmtMoney, fmtMonth, uid } from '../../lib/format';
import type { Transaction } from '../../lib/types';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHead,
  SelectField,
  TextField,
  TxnTypeBadge,
} from '../../components/ui';

const REVENUE_CATEGORIES = ['Sales', 'Service fees', 'Subscriptions', 'Delivery fees', 'Commissions', 'Other income'];
const EXPENSE_CATEGORIES = ['Operations', 'Transport & fuel', 'Marketing', 'Salaries & wages', 'Software & tools', 'Rent & utilities', 'Other expense'];
const PAYMENT_METHODS = ['Cash', 'Bank transfer', 'Mobile money', 'Card', 'Online payment', 'Cheque', 'Other'];

interface TxnForm {
  type: 'revenue' | 'expense';
  businessId: string;
  category: string;
  description: string;
  amount: string;
  date: string;
  paymentMethod: string;
  reference: string;
}

const today = () => new Date().toISOString().slice(0, 10);
const blank = (firstBusinessId = ''): TxnForm => ({
  type: 'revenue',
  businessId: firstBusinessId,
  category: REVENUE_CATEGORIES[0],
  description: '',
  amount: '',
  date: today(),
  paymentMethod: PAYMENT_METHODS[0],
  reference: '',
});

export default function FinancePage() {
  const { db, createDoc, updateDocById, deleteDocById, writeAudit, toast } = usePSE();
  const currency = db.settings.currency;

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'revenue' | 'expense'>('all');
  const [businessFilter, setBusinessFilter] = useState('all');
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<TxnForm>(blank());
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState<Transaction | null>(null);

  const bizName = (id: string) => db.businesses.find((b) => b.id === id)?.name ?? '—';

  const totals = useMemo(() => {
    const revenue = db.transactions.filter((t) => t.type === 'revenue').reduce((s, t) => s + Number(t.amount || 0), 0);
    const expenses = db.transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount || 0), 0);
    const month = today().slice(0, 7);
    const inMonth = db.transactions.filter((t) => (t.date || '').startsWith(month));
    const monthRevenue = inMonth.filter((t) => t.type === 'revenue').reduce((s, t) => s + Number(t.amount || 0), 0);
    const monthExpenses = inMonth.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount || 0), 0);
    return { revenue, expenses, net: revenue - expenses, monthRevenue, monthExpenses, monthNet: monthRevenue - monthExpenses };
  }, [db.transactions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...db.transactions]
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || +new Date(b.createdAt) - +new Date(a.createdAt))
      .filter((t) => {
        if (typeFilter !== 'all' && t.type !== typeFilter) return false;
        if (businessFilter !== 'all' && t.businessId !== businessFilter) return false;
        if (!q) return true;
        return (
          t.description.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          (t.reference || '').toLowerCase().includes(q) ||
          bizName(t.businessId).toLowerCase().includes(q)
        );
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db.transactions, db.businesses, query, typeFilter, businessFilter]);

  const monthly = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 6 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const inMonth = db.transactions.filter((t) => (t.date || '').startsWith(key));
      return {
        label: fmtMonth(key),
        revenue: inMonth.filter((t) => t.type === 'revenue').reduce((s, t) => s + Number(t.amount || 0), 0),
        expenses: inMonth.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount || 0), 0),
      };
    });
  }, [db.transactions]);

  const categories = form.type === 'revenue' ? REVENUE_CATEGORIES : EXPENSE_CATEGORIES;

  const openAdd = () => {
    setEditing(null);
    setForm(blank(db.businesses[0]?.id ?? ''));
    setFormOpen(true);
  };

  const openEdit = (t: Transaction) => {
    setEditing(t);
    setForm({
      type: t.type,
      businessId: t.businessId,
      category: t.category,
      description: t.description,
      amount: String(t.amount),
      date: t.date,
      paymentMethod: t.paymentMethod || PAYMENT_METHODS[0],
      reference: t.reference || '',
    });
    setFormOpen(true);
  };

  const set = (key: keyof TxnForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => {
      const next = { ...f, [key]: e.target.value };
      if (key === 'type') {
        next.category = e.target.value === 'revenue' ? REVENUE_CATEGORIES[0] : EXPENSE_CATEGORIES[0];
      }
      return next;
    });

  const handleSave = async (ev: FormEvent) => {
    ev.preventDefault();
    const amount = Number(form.amount);
    if (!(amount > 0)) {
      toast('Enter an amount greater than zero.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        type: form.type,
        businessId: form.businessId,
        category: form.category.trim(),
        description: form.description.trim(),
        amount,
        date: form.date || today(),
        paymentMethod: form.paymentMethod,
        reference: form.reference.trim(),
      };
      const label = `${form.type} · ${fmtMoney(amount, currency)} · ${payload.description as string}`;
      if (editing) {
        await updateDocById('transactions', editing.id, payload);
        await writeAudit('transaction.update', label);
        toast('Transaction updated.');
      } else {
        await createDoc('transactions', { ...payload, id: uid(), createdAt: new Date().toISOString() });
        await writeAudit('transaction.create', label);
        toast(form.type === 'revenue' ? 'Revenue recorded.' : 'Expense recorded.');
      }
      setFormOpen(false);
    } catch {
      toast('Could not save the transaction.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await deleteDocById('transactions', toDelete.id);
      await writeAudit(
        'transaction.delete',
        `${toDelete.type} · ${fmtMoney(Number(toDelete.amount), currency)} · ${toDelete.description}`,
      );
      toast('Transaction deleted.');
    } catch {
      toast('Could not delete the transaction.', 'error');
    } finally {
      setBusy(false);
      setToDelete(null);
    }
  };

  const exportCsv = () => {
    downloadCsv(
      `pse-transactions-${today()}.csv`,
      filtered.map((t) => ({
        date: t.date,
        type: t.type,
        business: bizName(t.businessId),
        category: t.category,
        description: t.description,
        amount: t.amount,
        paymentMethod: t.paymentMethod,
        reference: t.reference || '',
      })),
    );
    toast('Transaction CSV downloaded.');
  };

  return (
    <>
      <PageHead title="Financial management" sub="Revenue, expenses and every transaction across all PSE businesses. Figures update instantly.">
        <button type="button" className="btn btn-dark btn-sm" onClick={exportCsv} disabled={filtered.length === 0}>
          <Download size={15} /> Export CSV
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={openAdd}>
          <Plus size={16} /> Record transaction
        </button>
      </PageHead>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Revenue (all time)</span><span className="kpi-icon green"><TrendingUp size={19} /></span></div>
          <span className="kpi-value">{fmtMoney(totals.revenue, currency)}</span>
          <span className="muted small">This month: {fmtMoney(totals.monthRevenue, currency)}</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Expenses (all time)</span><span className="kpi-icon red"><TrendingDown size={19} /></span></div>
          <span className="kpi-value">{fmtMoney(totals.expenses, currency)}</span>
          <span className="muted small">This month: {fmtMoney(totals.monthExpenses, currency)}</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Net (all time)</span><span className="kpi-icon"><Wallet size={19} /></span></div>
          <span className={`kpi-value ${totals.net < 0 ? 'money-neg' : 'money-pos'}`}>{fmtMoney(totals.net, currency)}</span>
          <span className="muted small">This month: {fmtMoney(totals.monthNet, currency)}</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Records</span><span className="kpi-icon"><Wallet size={19} /></span></div>
          <span className="kpi-value">{db.transactions.length}</span>
          <span className="muted small">Revenue &amp; expense entries</span>
        </div>
      </div>

      <div className="panel">
        <h2>Revenue vs expenses — last 6 months</h2>
        {db.transactions.length > 0 ? (
          <div className="chart-box" style={{ height: 280 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly} margin={{ top: 10, right: 8, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eee" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12 }} axisLine={false} tickLine={false} width={56} />
                <Tooltip
                  formatter={(v: number, name: string) => [fmtMoney(Number(v), currency), name]}
                  contentStyle={{ background: '#171717', color: '#fff', border: 'none', borderRadius: 8, fontSize: '0.85rem' }}
                />
                <Legend />
                <Bar dataKey="revenue" name="Revenue" fill="#171717" radius={[6, 6, 0, 0]} />
                <Bar dataKey="expenses" name="Expenses" fill="#D62828" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyState
            icon={<Wallet size={40} />}
            title="No financial data yet"
            message="Record your first revenue or expense and the chart, totals and reports will build themselves from real data."
          >
            <button type="button" className="btn btn-primary btn-sm" onClick={openAdd}>
              <Plus size={15} /> Record transaction
            </button>
          </EmptyState>
        )}
      </div>

      <div className="toolbar">
        <div className="toolbar-group">
          <div className="search-box" style={{ maxWidth: 300 }}>
            <Search size={18} />
            <input className="input" placeholder="Search transactions…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search transactions" />
          </div>
          <select className="select" style={{ width: 'auto' }} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)} aria-label="Filter by type">
            <option value="all">Revenue &amp; expenses</option>
            <option value="revenue">Revenue only</option>
            <option value="expense">Expenses only</option>
          </select>
          <select className="select" style={{ width: 'auto' }} value={businessFilter} onChange={(e) => setBusinessFilter(e.target.value)} aria-label="Filter by business">
            <option value="all">All businesses</option>
            {db.businesses.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </div>
        <span className="muted small">
          Showing {filtered.length} of {db.transactions.length} · Net in view:{' '}
          <strong>
            {fmtMoney(
              filtered.reduce((s, t) => s + (t.type === 'revenue' ? Number(t.amount || 0) : -Number(t.amount || 0)), 0),
              currency,
            )}
          </strong>
        </span>
      </div>

      {filtered.length > 0 ? (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Date</th>
                <th>Description</th>
                <th>Business</th>
                <th>Type</th>
                <th>Payment</th>
                <th style={{ textAlign: 'right' }}>Amount</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t) => (
                <tr key={t.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(t.date)}</td>
                  <td>
                    <strong>{t.description}</strong>
                    <div className="muted small">
                      {t.category}
                      {t.reference ? ` · Ref ${t.reference}` : ''}
                    </div>
                  </td>
                  <td>{bizName(t.businessId)}</td>
                  <td><TxnTypeBadge type={t.type} /></td>
                  <td>{t.paymentMethod}</td>
                  <td style={{ textAlign: 'right' }}>
                    <span className={t.type === 'revenue' ? 'money-pos' : 'money-neg'}>
                      {t.type === 'revenue' ? '+' : '−'}{fmtMoney(Number(t.amount), currency)}
                    </span>
                  </td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="icon-btn" onClick={() => openEdit(t)} aria-label="Edit transaction"><Pencil size={16} /></button>
                      <button type="button" className="icon-btn danger" onClick={() => setToDelete(t)} aria-label="Delete transaction"><Trash2 size={16} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card">
          <EmptyState
            icon={<Wallet size={44} />}
            title="No transactions match"
            message="Record a transaction, or clear the filters to see everything."
          >
            <button type="button" className="btn btn-primary btn-sm" onClick={openAdd}>
              <Plus size={15} /> Record transaction
            </button>
          </EmptyState>
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit transaction' : 'Record a transaction'}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setFormOpen(false)} disabled={busy}>Cancel</button>
            <button type="submit" form="txn-form" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Record transaction'}
            </button>
          </>
        }
      >
        <form id="txn-form" onSubmit={handleSave}>
          <div className="form-grid">
            <SelectField label="Type" value={form.type} onChange={set('type')}>
              <option value="revenue">Revenue (money in)</option>
              <option value="expense">Expense (money out)</option>
            </SelectField>
            <SelectField label="Business" required value={form.businessId} onChange={set('businessId')}>
              {db.businesses.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </SelectField>
            <div className="field span-2">
              <label htmlFor="txn-desc">Description</label>
              <input id="txn-desc" className="input" required value={form.description} onChange={set('description')} placeholder={form.type === 'revenue' ? 'e.g. Marketplace order payment' : 'e.g. Fuel for CMT delivery run'} />
            </div>
            <div className="field">
              <label htmlFor="txn-cat">Category</label>
              <input id="txn-cat" className="input" required value={form.category} onChange={set('category')} list="txn-categories" />
              <datalist id="txn-categories">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <TextField label={`Amount (${currency})`} required type="number" min="0" step="0.01" value={form.amount} onChange={set('amount')} placeholder="0.00" />
            <TextField label="Date" required type="date" value={form.date} onChange={set('date')} />
            <SelectField label="Payment method" value={form.paymentMethod} onChange={set('paymentMethod')}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </SelectField>
            <div className="span-2">
              <TextField label="Reference (optional)" value={form.reference} onChange={set('reference')} placeholder="Invoice no, receipt no…" />
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete transaction"
        message={`Delete this ${toDelete?.type} of ${toDelete ? fmtMoney(Number(toDelete.amount), currency) : ''} (“${toDelete?.description}”)? Totals and reports will update immediately.`}
        confirmLabel="Delete transaction"
        danger
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}
