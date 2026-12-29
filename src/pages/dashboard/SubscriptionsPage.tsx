import { useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, Repeat, Search, Trash2 } from 'lucide-react';
import { usePSE } from '../../lib/store';
import { fmtDate, fmtMoney, uid } from '../../lib/format';
import type { Subscription } from '../../lib/types';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHead,
  SelectField,
  SubscriptionBadge,
  TextField,
} from '../../components/ui';

interface SubForm {
  customerName: string;
  businessId: string;
  plan: string;
  amount: string;
  billingCycle: Subscription['billingCycle'];
  status: Subscription['status'];
  startDate: string;
  nextBillingDate: string;
}

const today = () => new Date().toISOString().slice(0, 10);
const blank = (firstBusinessId = ''): SubForm => ({
  customerName: '',
  businessId: firstBusinessId,
  plan: '',
  amount: '',
  billingCycle: 'monthly',
  status: 'active',
  startDate: today(),
  nextBillingDate: '',
});

export default function SubscriptionsPage() {
  const { db, createDoc, updateDocById, deleteDocById, writeAudit, toast } = usePSE();
  const currency = db.settings.currency;
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Subscription | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<SubForm>(blank());
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState<Subscription | null>(null);

  const bizName = (id: string) => db.businesses.find((b) => b.id === id)?.name ?? '—';

  const stats = useMemo(() => {
    const active = db.subscriptions.filter((s) => s.status === 'active');
    return {
      active: active.length,
      trials: db.subscriptions.filter((s) => s.status === 'trial').length,
      pastDue: db.subscriptions.filter((s) => s.status === 'past-due').length,
      mrr: active.filter((s) => s.billingCycle === 'monthly').reduce((sum, s) => sum + Number(s.amount || 0), 0),
      arrFromMonthly: active.filter((s) => s.billingCycle === 'monthly').reduce((sum, s) => sum + Number(s.amount || 0), 0) * 12,
    };
  }, [db.subscriptions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...db.subscriptions]
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
      .filter(
        (s) =>
          !q ||
          s.customerName.toLowerCase().includes(q) ||
          s.plan.toLowerCase().includes(q) ||
          bizName(s.businessId).toLowerCase().includes(q),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db.subscriptions, db.businesses, query]);

  const openAdd = () => {
    setEditing(null);
    setForm(blank(db.businesses[0]?.id ?? ''));
    setFormOpen(true);
  };

  const openEdit = (s: Subscription) => {
    setEditing(s);
    setForm({
      customerName: s.customerName,
      businessId: s.businessId,
      plan: s.plan,
      amount: String(s.amount),
      billingCycle: s.billingCycle,
      status: s.status,
      startDate: s.startDate,
      nextBillingDate: s.nextBillingDate || '',
    });
    setFormOpen(true);
  };

  const set = (key: keyof SubForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSave = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        customerName: form.customerName.trim(),
        businessId: form.businessId,
        plan: form.plan.trim(),
        amount: Number(form.amount) || 0,
        billingCycle: form.billingCycle,
        status: form.status,
        startDate: form.startDate || today(),
        nextBillingDate: form.nextBillingDate || '',
      };
      const label = `${payload.customerName as string} · ${payload.plan as string} · ${bizName(form.businessId)}`;
      if (editing) {
        await updateDocById('subscriptions', editing.id, payload);
        await writeAudit('subscription.update', label);
        toast('Subscription updated.');
      } else {
        await createDoc('subscriptions', { ...payload, id: uid(), createdAt: new Date().toISOString() });
        await writeAudit('subscription.create', label);
        toast('Subscription added.');
      }
      setFormOpen(false);
    } catch {
      toast('Could not save the subscription.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await deleteDocById('subscriptions', toDelete.id);
      await writeAudit('subscription.delete', `${toDelete.customerName} · ${toDelete.plan}`);
      toast('Subscription deleted.');
    } catch {
      toast('Could not delete the subscription.', 'error');
    } finally {
      setBusy(false);
      setToDelete(null);
    }
  };

  return (
    <>
      <PageHead title="Subscriptions" sub="Recurring plans across PSE businesses — monthly revenue is calculated from active monthly subscriptions.">
        <button type="button" className="btn btn-primary btn-sm" onClick={openAdd}>
          <Plus size={16} /> Add subscription
        </button>
      </PageHead>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Active subscriptions</span><span className="kpi-icon green"><Repeat size={19} /></span></div>
          <span className="kpi-value">{stats.active}</span>
          <span className="muted small">{stats.trials} on trial</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Monthly recurring revenue</span><span className="kpi-icon"><Repeat size={19} /></span></div>
          <span className="kpi-value">{fmtMoney(stats.mrr, currency)}</span>
          <span className="muted small">From active monthly plans</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Annualised run-rate</span><span className="kpi-icon"><Repeat size={19} /></span></div>
          <span className="kpi-value">{fmtMoney(stats.arrFromMonthly, currency)}</span>
          <span className="muted small">Monthly recurring × 12</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Past due</span><span className="kpi-icon red"><Repeat size={19} /></span></div>
          <span className="kpi-value">{stats.pastDue}</span>
          <span className="muted small">Needs follow-up</span>
        </div>
      </div>

      <div className="toolbar">
        <div className="search-box">
          <Search size={18} />
          <input className="input" placeholder="Search subscriptions…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search subscriptions" />
        </div>
        <span className="muted small">{filtered.length} subscriptions</span>
      </div>

      {filtered.length > 0 ? (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Business</th>
                <th>Plan</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Next billing</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.customerName}</strong></td>
                  <td>{bizName(s.businessId)}</td>
                  <td>
                    {s.plan}
                    <div className="muted small">Started {fmtDate(s.startDate)}</div>
                  </td>
                  <td>
                    {fmtMoney(Number(s.amount), currency)}
                    <div className="muted small">/ {s.billingCycle}</div>
                  </td>
                  <td><SubscriptionBadge status={s.status} /></td>
                  <td>{s.nextBillingDate ? fmtDate(s.nextBillingDate) : '—'}</td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="icon-btn" onClick={() => openEdit(s)} aria-label="Edit subscription"><Pencil size={16} /></button>
                      <button type="button" className="icon-btn danger" onClick={() => setToDelete(s)} aria-label="Delete subscription"><Trash2 size={16} /></button>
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
            icon={<Repeat size={44} />}
            title="No subscriptions yet"
            message="When customers subscribe to a PSE business plan, record it here to track recurring revenue."
          >
            <button type="button" className="btn btn-primary btn-sm" onClick={openAdd}>
              <Plus size={15} /> Add subscription
            </button>
          </EmptyState>
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit subscription' : 'Add a subscription'}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setFormOpen(false)} disabled={busy}>Cancel</button>
            <button type="submit" form="sub-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add subscription'}</button>
          </>
        }
      >
        <form id="sub-form" onSubmit={handleSave}>
          <div className="form-grid">
            <TextField label="Customer name" required value={form.customerName} onChange={set('customerName')} placeholder="Person or company" />
            <SelectField label="Business" required value={form.businessId} onChange={set('businessId')}>
              {db.businesses.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </SelectField>
            <TextField label="Plan" required value={form.plan} onChange={set('plan')} placeholder="e.g. AI Secretary Pro" />
            <TextField label={`Amount (${currency})`} required type="number" min="0" step="0.01" value={form.amount} onChange={set('amount')} placeholder="0.00" />
            <SelectField label="Billing cycle" value={form.billingCycle} onChange={set('billingCycle')}>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
              <option value="one-off">One-off</option>
            </SelectField>
            <SelectField label="Status" value={form.status} onChange={set('status')}>
              <option value="active">Active</option>
              <option value="trial">Trial</option>
              <option value="past-due">Past due</option>
              <option value="cancelled">Cancelled</option>
            </SelectField>
            <TextField label="Start date" type="date" value={form.startDate} onChange={set('startDate')} />
            <TextField label="Next billing date (optional)" type="date" value={form.nextBillingDate} onChange={set('nextBillingDate')} />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete subscription"
        message={`Delete ${toDelete?.customerName}’s “${toDelete?.plan}” subscription record?`}
        confirmLabel="Delete subscription"
        danger
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}
