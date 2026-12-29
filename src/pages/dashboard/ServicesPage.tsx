import { useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, Trash2, Wrench } from 'lucide-react';
import { usePSE } from '../../lib/store';
import { uid } from '../../lib/format';
import type { Service } from '../../lib/types';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHead,
  SelectField,
  TextAreaField,
  TextField,
} from '../../components/ui';

interface ServiceForm {
  businessId: string;
  name: string;
  description: string;
  priceLabel: string;
  status: Service['status'];
}

const blank = (firstBusinessId = ''): ServiceForm => ({
  businessId: firstBusinessId,
  name: '',
  description: '',
  priceLabel: '',
  status: 'active',
});

export default function ServicesPage() {
  const { db, createDoc, updateDocById, deleteDocById, writeAudit, toast } = usePSE();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Service | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<ServiceForm>(blank());
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState<Service | null>(null);

  const bizName = (id: string) => db.businesses.find((b) => b.id === id)?.name ?? '(no business)';
  const services = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...db.services]
      .sort((a, b) => bizName(a.businessId).localeCompare(bizName(b.businessId)) || a.name.localeCompare(b.name))
      .filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          bizName(s.businessId).toLowerCase().includes(q),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db.services, db.businesses, query]);

  const openAdd = () => {
    setEditing(null);
    setForm(blank(db.businesses[0]?.id ?? ''));
    setFormOpen(true);
  };

  const openEdit = (s: Service) => {
    setEditing(s);
    setForm({
      businessId: s.businessId,
      name: s.name,
      description: s.description,
      priceLabel: s.priceLabel,
      status: s.status,
    });
    setFormOpen(true);
  };

  const set = (key: keyof ServiceForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSave = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        businessId: form.businessId,
        name: form.name.trim(),
        description: form.description.trim(),
        priceLabel: form.priceLabel.trim() || 'Quoted',
        status: form.status,
      };
      if (editing) {
        await updateDocById('services', editing.id, payload);
        await writeAudit('service.update', `${bizName(form.businessId)} · ${payload.name as string}`);
        toast('Service updated.');
      } else {
        await createDoc('services', { ...payload, id: uid(), createdAt: new Date().toISOString() });
        await writeAudit('service.create', `${bizName(form.businessId)} · ${payload.name as string}`);
        toast('Service added.');
      }
      setFormOpen(false);
    } catch {
      toast('Could not save the service.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await deleteDocById('services', toDelete.id);
      await writeAudit('service.delete', `${bizName(toDelete.businessId)} · ${toDelete.name}`);
      toast('Service deleted.');
    } catch {
      toast('Could not delete the service.', 'error');
    } finally {
      setBusy(false);
      setToDelete(null);
    }
  };

  return (
    <>
      <PageHead title="Services management" sub="Services shown on the public website, grouped under their business.">
        <button type="button" className="btn btn-primary btn-sm" onClick={openAdd} disabled={db.businesses.length === 0}>
          <Plus size={16} /> Add service
        </button>
      </PageHead>

      {db.businesses.length === 0 && (
        <div className="alert alert-info">
          Add a business first — services belong to a business in the portfolio.
        </div>
      )}

      <div className="toolbar">
        <div className="search-box">
          <Search size={18} />
          <input
            className="input"
            placeholder="Search services…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search services"
          />
        </div>
        <span className="muted small">{services.length} services</span>
      </div>

      {services.length > 0 ? (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Service</th>
                <th>Business</th>
                <th>Price label</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {services.map((s) => (
                <tr key={s.id}>
                  <td>
                    <strong>{s.name}</strong>
                    <div className="muted small">{s.description}</div>
                  </td>
                  <td>{bizName(s.businessId)}</td>
                  <td>{s.priceLabel}</td>
                  <td>
                    {s.status === 'active' ? (
                      <span className="badge badge-green">Published</span>
                    ) : (
                      <span className="badge badge-amber">Draft</span>
                    )}
                  </td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="icon-btn" onClick={() => openEdit(s)} aria-label={`Edit ${s.name}`}>
                        <Pencil size={16} />
                      </button>
                      <button type="button" className="icon-btn danger" onClick={() => setToDelete(s)} aria-label={`Delete ${s.name}`}>
                        <Trash2 size={16} />
                      </button>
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
            icon={<Wrench size={44} />}
            title="No services found"
            message="Add the first service for a PSE business, or adjust your search."
          >
            <button type="button" className="btn btn-primary btn-sm" onClick={openAdd} disabled={db.businesses.length === 0}>
              <Plus size={15} /> Add service
            </button>
          </EmptyState>
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit “${editing.name}”` : 'Add a service'}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setFormOpen(false)} disabled={busy}>
              Cancel
            </button>
            <button type="submit" form="service-form" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Add service'}
            </button>
          </>
        }
      >
        <form id="service-form" onSubmit={handleSave}>
          <SelectField label="Business" required value={form.businessId} onChange={set('businessId')}>
            {db.businesses.map((b) => (
              <option key={b.id} value={b.id}>{b.name} — {b.sector}</option>
            ))}
          </SelectField>
          <TextField label="Service name" required value={form.name} onChange={set('name')} placeholder="e.g. Parcel delivery" />
          <TextAreaField label="Description" value={form.description} onChange={set('description')} rows={3} />
          <div className="form-grid">
            <TextField label="Price label" value={form.priceLabel} onChange={set('priceLabel')} placeholder="e.g. From K50 · Quoted per parcel" hint="shown publicly" />
            <SelectField label="Visibility" value={form.status} onChange={set('status')}>
              <option value="active">Published (public)</option>
              <option value="draft">Draft (hidden)</option>
            </SelectField>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete service"
        message={`Delete the service “${toDelete?.name}”? It will disappear from the public website immediately.`}
        confirmLabel="Delete service"
        danger
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}
