import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Building2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { usePSE } from '../../lib/store';
import {
  CONNECTED_BUSINESSES,
  connectionStatusLabel,
  freshnessLabel,
  monitoringApi,
  type MonitoringOverview,
} from '../../lib/monitoring';
import { slugify, uid } from '../../lib/format';
import type { Business } from '../../lib/types';
import {
  BusinessStatusBadge,
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHead,
  SafeImg,
  SelectField,
  TextAreaField,
  TextField,
} from '../../components/ui';

const IMAGE_PRESETS = [
  { label: 'Corporate team (hero)', value: '/images/hero.webp' },
  { label: 'Xacheus community', value: '/images/xacheus.webp' },
  { label: 'SeedwelHub marketplace', value: '/images/seedwelhub.webp' },
  { label: 'CMT delivery & logistics', value: '/images/cmt.webp' },
  { label: 'AI Secretary automation', value: '/images/ai-secretary.webp' },
];

interface BusinessForm {
  name: string;
  slug: string;
  sector: string;
  tagline: string;
  description: string;
  image: string;
  customImage: string;
  status: Business['status'];
  website: string;
  email: string;
  sortOrder: number;
  features: string;
}

const blankForm = (): BusinessForm => ({
  name: '',
  slug: '',
  sector: '',
  tagline: '',
  description: '',
  image: '',
  customImage: '',
  status: 'active',
  website: '',
  email: '',
  sortOrder: 10,
  features: '',
});

export default function BusinessesPage() {
  const { db, createDoc, updateDocById, deleteDocById, writeAudit, toast } = usePSE();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Business | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<BusinessForm>(blankForm());
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState<Business | null>(null);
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

  const monitored = CONNECTED_BUSINESSES.map((entry) => ({
    ...entry,
    connection: monitoring?.connections.find((c) => c.slug === entry.slug) || null,
  }));

  const businesses = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...db.businesses]
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .filter(
        (b) =>
          !q ||
          b.name.toLowerCase().includes(q) ||
          b.sector.toLowerCase().includes(q) ||
          b.tagline.toLowerCase().includes(q),
      );
  }, [db.businesses, query]);

  const openAdd = () => {
    setEditing(null);
    setForm(blankForm());
    setFormOpen(true);
  };

  const openEdit = (b: Business) => {
    setEditing(b);
    const isPreset = IMAGE_PRESETS.some((p) => p.value === b.image);
    setForm({
      name: b.name,
      slug: b.slug,
      sector: b.sector,
      tagline: b.tagline,
      description: b.description,
      image: isPreset ? b.image : '__custom__',
      customImage: isPreset ? '' : b.image,
      status: b.status,
      website: b.website || '',
      email: b.email || '',
      sortOrder: b.sortOrder ?? 0,
      features: (b.features || []).join('\n'),
    });
    setFormOpen(true);
  };

  const set = (key: keyof BusinessForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => {
      const next = { ...f, [key]: e.target.value };
      if (key === 'name' && !editing) next.slug = slugify(e.target.value);
      return next;
    });

  const handleSave = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    try {
      const image = form.image === '__custom__' ? form.customImage.trim() : form.image;
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        slug: slugify(form.slug || form.name),
        sector: form.sector.trim(),
        tagline: form.tagline.trim(),
        description: form.description.trim(),
        image: image.trim(),
        status: form.status,
        website: form.website.trim(),
        email: form.email.trim(),
        sortOrder: Number(form.sortOrder) || 0,
        features: form.features.split('\n').map((x) => x.trim()).filter(Boolean),
      };
      if (editing) {
        await updateDocById('businesses', editing.id, payload);
        await writeAudit('business.update', payload.name as string);
        toast(`“${payload.name}” updated.`);
      } else {
        const id = await createDoc('businesses', { ...payload, id: uid(), createdAt: new Date().toISOString() });
        void id;
        await writeAudit('business.create', payload.name as string);
        toast(`“${payload.name}” added to the portfolio.`);
      }
      setFormOpen(false);
    } catch {
      toast('Could not save the business. Please try again.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await deleteDocById('businesses', toDelete.id);
      await writeAudit('business.delete', toDelete.name);
      toast(`“${toDelete.name}” removed from the portfolio.`);
    } catch {
      toast('Could not delete the business.', 'error');
    } finally {
      setBusy(false);
      setToDelete(null);
    }
  };

  return (
    <>
      <PageHead title="Business management" sub="Control the public portfolio, and open any connected business to monitor its genuine records.">
        <button type="button" className="btn btn-primary btn-sm" onClick={openAdd}>
          <Plus size={16} /> Add business
        </button>
      </PageHead>

      <div className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>Connected business monitoring</h2>
          <Link to="/dashboard/integrations" className="btn btn-ghost btn-sm">Connection details</Link>
        </div>
        <div className="grid grid-4" style={{ marginTop: 16 }}>
          {monitored.map((entry) => (
            <Link
              key={entry.slug}
              to={`/dashboard/businesses/${entry.slug}`}
              className="stat-cell"
              style={{ textDecoration: 'none', color: 'inherit' }}
            >
              <Activity size={20} style={{ color: 'var(--brand)' }} />
              <strong>{entry.shortName}</strong>
              <span className="muted small">
                {connectionStatusLabel(entry.connection?.status)} · {freshnessLabel(entry.connection?.freshnessMinutes)}
              </span>
            </Link>
          ))}
        </div>
      </div>

      <div className="toolbar">
        <div className="search-box">
          <Search size={18} />
          <input
            className="input"
            placeholder="Search businesses…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search businesses"
          />
        </div>
        <span className="muted small">{businesses.length} businesses</span>
      </div>

      {businesses.length > 0 ? (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Business</th>
                <th>Sector</th>
                <th>Status</th>
                <th>Services</th>
                <th>Order</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {businesses.map((b) => (
                <tr key={b.id}>
                  <td>
                    <div style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 220 }}>
                      <SafeImg src={b.image} alt={b.name} className="avatar dark" />
                      <span>
                        <strong>{b.name}</strong>
                        <div className="muted small">{b.tagline}</div>
                      </span>
                    </div>
                  </td>
                  <td>{b.sector}</td>
                  <td><BusinessStatusBadge status={b.status} /></td>
                  <td>{db.services.filter((s) => s.businessId === b.id).length}</td>
                  <td>{b.sortOrder}</td>
                  <td>
                    <div className="row-actions">
                      {CONNECTED_BUSINESSES.some((entry) => entry.slug === b.slug) && (
                        <Link
                          to={`/dashboard/businesses/${b.slug}`}
                          className="icon-btn"
                          aria-label={`Monitor ${b.name}`}
                          title="Open monitoring"
                        >
                          <Activity size={16} />
                        </Link>
                      )}
                      <button type="button" className="icon-btn" onClick={() => openEdit(b)} aria-label={`Edit ${b.name}`}>
                        <Pencil size={16} />
                      </button>
                      <button type="button" className="icon-btn danger" onClick={() => setToDelete(b)} aria-label={`Delete ${b.name}`}>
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
            icon={<Building2 size={44} />}
            title="No businesses found"
            message="Adjust your search, or add a new business to the PSE portfolio."
          >
            <button type="button" className="btn btn-primary btn-sm" onClick={openAdd}>
              <Plus size={15} /> Add business
            </button>
          </EmptyState>
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add a business'}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setFormOpen(false)} disabled={busy}>
              Cancel
            </button>
            <button type="submit" form="business-form" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Add business'}
            </button>
          </>
        }
      >
        <form id="business-form" onSubmit={handleSave}>
          <div className="form-grid">
            <TextField label="Business name" required value={form.name} onChange={set('name')} placeholder="e.g. Xacheus" />
            <TextField label="URL slug" required value={form.slug} onChange={set('slug')} placeholder="xacheus" hint="used in /businesses/…" />
            <TextField label="Sector" required value={form.sector} onChange={set('sector')} placeholder="e.g. Online Marketplace" />
            <SelectField label="Status" value={form.status} onChange={set('status')}>
              <option value="active">Active</option>
              <option value="coming-soon">Coming soon</option>
              <option value="paused">Paused</option>
            </SelectField>
            <div className="span-2">
              <TextField label="Tagline" value={form.tagline} onChange={set('tagline')} placeholder="One short, memorable line" />
            </div>
            <div className="span-2">
              <SelectField label="Image" value={form.image} onChange={set('image')}>
                {IMAGE_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
                <option value="__custom__">Custom image URL…</option>
              </SelectField>
            </div>
            {form.image === '__custom__' && (
              <div className="span-2">
                <TextField label="Custom image URL" value={form.customImage} onChange={set('customImage')} placeholder="https://…" />
              </div>
            )}
            <div className="span-2">
              <TextAreaField label="Description" value={form.description} onChange={set('description')} rows={4} placeholder="What does this business do?" />
            </div>
            <TextField label="Website (optional)" value={form.website} onChange={set('website')} placeholder="https://…" />
            <TextField label="Public email (optional)" type="email" value={form.email} onChange={set('email')} placeholder="hello@…" />
            <TextField label="Display order" type="number" value={String(form.sortOrder)} onChange={set('sortOrder')} hint="lower shows first" />
            <div className="span-2">
              <TextAreaField label="Key features" value={form.features} onChange={set('features')} rows={4} hint="one feature per line" />
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete business"
        message={`Delete “${toDelete?.name}” from the PSE portfolio? Related services will remain in the system but will no longer appear under a business. This cannot be undone.`}
        confirmLabel="Delete business"
        danger
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}
