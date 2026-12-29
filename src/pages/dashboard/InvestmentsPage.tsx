import { useMemo, useState, type FormEvent } from 'react';
import { HandCoins, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { usePSE } from '../../lib/store';
import { fmtDate, fmtMoney, uid } from '../../lib/format';
import type { Investment } from '../../lib/types';
import {
  ConfirmDialog,
  EmptyState,
  InvestmentBadge,
  Modal,
  PageHead,
  SelectField,
  TextAreaField,
  TextField,
} from '../../components/ui';

interface InvForm {
  investorName: string;
  businessId: string;
  amount: string;
  type: string;
  status: Investment['status'];
  date: string;
  notes: string;
}

const today = () => new Date().toISOString().slice(0, 10);
const blank = (firstBusinessId = ''): InvForm => ({
  investorName: '',
  businessId: firstBusinessId,
  amount: '',
  type: 'Equity investment',
  status: 'pending',
  date: today(),
  notes: '',
});

const TYPES = ['Equity investment', 'Loan', 'Grant', 'Joint venture', 'Other'];

export default function InvestmentsPage() {
  const { db, createDoc, updateDocById, deleteDocById, writeAudit, toast } = usePSE();
  const currency = db.settings.currency;
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Investment | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<InvForm>(blank());
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState<Investment | null>(null);

  const bizName = (id: string) => db.businesses.find((b) => b.id === id)?.name ?? '—';

  const stats = useMemo(() => {
    const sum = (status: Investment['status']) =>
      db.investments.filter((i) => i.status === status).reduce((s, i) => s + Number(i.amount || 0), 0);
    return { confirmed: sum('confirmed'), pending: sum('pending'), returned: sum('returned'), count: db.investments.length };
  }, [db.investments]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...db.investments]
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .filter(
        (i) =>
          !q ||
          i.investorName.toLowerCase().includes(q) ||
          i.type.toLowerCase().includes(q) ||
          bizName(i.businessId).toLowerCase().includes(q),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db.investments, db.businesses, query]);

  const openAdd = () => {
    setEditing(null);
    setForm(blank(db.businesses[0]?.id ?? ''));
    setFormOpen(true);
  };

  const openEdit = (inv: Investment) => {
    setEditing(inv);
    setForm({
      investorName: inv.investorName,
      businessId: inv.businessId,
      amount: String(inv.amount),
      type: inv.type,
      status: inv.status,
      date: inv.date,
      notes: inv.notes || '',
    });
    setFormOpen(true);
  };

  const set = (key: keyof InvForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSave = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        investorName: form.investorName.trim(),
        businessId: form.businessId,
        amount: Number(form.amount) || 0,
        type: form.type,
        status: form.status,
        date: form.date || today(),
        notes: form.notes.trim(),
      };
      const label = `${payload.investorName as string} · ${fmtMoney(Number(payload.amount), currency)} · ${bizName(form.businessId)}`;
      if (editing) {
        await updateDocById('investments', editing.id, payload);
        await writeAudit('investment.update', label);
        toast('Investment updated.');
      } else {
        await createDoc('investments', { ...payload, id: uid(), createdAt: new Date().toISOString() });
        await writeAudit('investment.create', label);
        toast('Investment recorded.');
      }
      setFormOpen(false);
    } catch {
      toast('Could not save the investment.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await deleteDocById('investments', toDelete.id);
      await writeAudit('investment.delete', `${toDelete.investorName} · ${fmtMoney(Number(toDelete.amount), currency)}`);
      toast('Investment deleted.');
    } catch {
      toast('Could not delete the investment.', 'error');
    } finally {
      setBusy(false);
      setToDelete(null);
    }
  };

  return (
    <>
      <PageHead title="Investments" sub="Capital committed to PSE businesses — by investor, business and status.">
        <button type="button" className="btn btn-primary btn-sm" onClick={openAdd}>
          <Plus size={16} /> Record investment
        </button>
      </PageHead>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Confirmed investments</span><span className="kpi-icon green"><HandCoins size={19} /></span></div>
          <span className="kpi-value">{fmtMoney(stats.confirmed, currency)}</span>
          <span className="muted small">{db.investments.filter((i) => i.status === 'confirmed').length} records</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Pending</span><span className="kpi-icon"><HandCoins size={19} /></span></div>
          <span className="kpi-value">{fmtMoney(stats.pending, currency)}</span>
          <span className="muted small">Awaiting confirmation</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Returned</span><span className="kpi-icon"><HandCoins size={19} /></span></div>
          <span className="kpi-value">{fmtMoney(stats.returned, currency)}</span>
          <span className="muted small">Closed investments</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Total records</span><span className="kpi-icon"><HandCoins size={19} /></span></div>
          <span className="kpi-value">{stats.count}</span>
          <span className="muted small">Across all businesses</span>
        </div>
      </div>

      <div className="toolbar">
        <div className="search-box">
          <Search size={18} />
          <input className="input" placeholder="Search investments…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search investments" />
        </div>
        <span className="muted small">{filtered.length} investments</span>
      </div>

      {filtered.length > 0 ? (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Investor</th>
                <th>Business</th>
                <th>Type</th>
                <th style={{ textAlign: 'right' }}>Amount</th>
                <th>Status</th>
                <th>Date</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((inv) => (
                <tr key={inv.id}>
                  <td>
                    <strong>{inv.investorName}</strong>
                    {inv.notes && <div className="muted small">{inv.notes}</div>}
                  </td>
                  <td>{bizName(inv.businessId)}</td>
                  <td>{inv.type}</td>
                  <td style={{ textAlign: 'right' }}><strong>{fmtMoney(Number(inv.amount), currency)}</strong></td>
                  <td><InvestmentBadge status={inv.status} /></td>
                  <td>{fmtDate(inv.date)}</td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="icon-btn" onClick={() => openEdit(inv)} aria-label="Edit investment"><Pencil size={16} /></button>
                      <button type="button" className="icon-btn danger" onClick={() => setToDelete(inv)} aria-label="Delete investment"><Trash2 size={16} /></button>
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
            icon={<HandCoins size={44} />}
            title="No investments recorded yet"
            message="Record investments as they are agreed so confirmed, pending and returned capital stays clear."
          >
            <button type="button" className="btn btn-primary btn-sm" onClick={openAdd}>
              <Plus size={15} /> Record investment
            </button>
          </EmptyState>
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit investment' : 'Record an investment'}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setFormOpen(false)} disabled={busy}>Cancel</button>
            <button type="submit" form="inv-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Record investment'}</button>
          </>
        }
      >
        <form id="inv-form" onSubmit={handleSave}>
          <div className="form-grid">
            <TextField label="Investor name" required value={form.investorName} onChange={set('investorName')} placeholder="Person or organisation" />
            <SelectField label="Business" required value={form.businessId} onChange={set('businessId')}>
              {db.businesses.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </SelectField>
            <TextField label={`Amount (${currency})`} required type="number" min="0" step="0.01" value={form.amount} onChange={set('amount')} placeholder="0.00" />
            <div className="field">
              <label htmlFor="inv-type">Type</label>
              <input id="inv-type" className="input" value={form.type} onChange={set('type')} list="inv-types" />
              <datalist id="inv-types">
                {TYPES.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </div>
            <SelectField label="Status" value={form.status} onChange={set('status')}>
              <option value="pending">Pending</option>
              <option value="confirmed">Confirmed</option>
              <option value="returned">Returned</option>
            </SelectField>
            <TextField label="Date" type="date" value={form.date} onChange={set('date')} />
            <div className="span-2">
              <TextAreaField label="Notes (optional)" value={form.notes} onChange={set('notes')} rows={3} placeholder="Terms, reference, follow-ups…" />
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete investment"
        message={`Delete the ${fmtMoney(Number(toDelete?.amount || 0), currency)} investment from ${toDelete?.investorName}?`}
        confirmLabel="Delete investment"
        danger
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}
