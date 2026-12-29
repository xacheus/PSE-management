import { useMemo, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Megaphone, Pencil, Pin, Plus, Search, Trash2 } from 'lucide-react';
import { usePSE } from '../../lib/store';
import { fmtDate, uid } from '../../lib/format';
import type { Announcement } from '../../lib/types';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHead,
  TextAreaField,
  TextField,
} from '../../components/ui';

interface AnnForm {
  title: string;
  body: string;
  category: string;
  published: boolean;
  pinned: boolean;
}

const CATEGORIES = ['Platform', 'Xacheus', 'SeedwelHub', 'CMT', 'AI Secretary', 'Company news', 'Offers'];
const blank = (): AnnForm => ({ title: '', body: '', category: 'Platform', published: true, pinned: false });

export default function AnnouncementsPage() {
  const { db, createDoc, updateDocById, deleteDocById, writeAudit, toast } = usePSE();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<AnnForm>(blank());
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState<Announcement | null>(null);

  const announcements = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...db.announcements]
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || +new Date(b.createdAt) - +new Date(a.createdAt))
      .filter((a) => !q || a.title.toLowerCase().includes(q) || a.body.toLowerCase().includes(q) || a.category.toLowerCase().includes(q));
  }, [db.announcements, query]);

  const openAdd = () => {
    setEditing(null);
    setForm(blank());
    setFormOpen(true);
  };

  const openEdit = (a: Announcement) => {
    setEditing(a);
    setForm({ title: a.title, body: a.body, category: a.category, published: a.published, pinned: a.pinned });
    setFormOpen(true);
  };

  const set = (key: keyof AnnForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.target.type === 'checkbox') {
      const checked = (e.target as HTMLInputElement).checked;
      setForm((f) => ({ ...f, [key]: checked }));
    } else {
      setForm((f) => ({ ...f, [key]: e.target.value }));
    }
  };

  const handleSave = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        title: form.title.trim(),
        body: form.body.trim(),
        category: form.category.trim() || 'Platform',
        published: form.published,
        pinned: form.pinned,
      };
      if (editing) {
        await updateDocById('announcements', editing.id, payload);
        await writeAudit('announcement.update', payload.title as string);
        toast('Announcement updated.');
      } else {
        await createDoc('announcements', { ...payload, id: uid(), createdAt: new Date().toISOString() });
        await writeAudit('announcement.create', payload.title as string);
        toast(form.published ? 'Announcement published.' : 'Announcement saved as draft.');
      }
      setFormOpen(false);
    } catch {
      toast('Could not save the announcement.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const togglePublished = async (a: Announcement) => {
    try {
      await updateDocById('announcements', a.id, { published: !a.published });
      await writeAudit(a.published ? 'announcement.unpublish' : 'announcement.publish', a.title);
      toast(a.published ? 'Announcement unpublished.' : 'Announcement is now live.');
    } catch {
      toast('Could not update the announcement.', 'error');
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await deleteDocById('announcements', toDelete.id);
      await writeAudit('announcement.delete', toDelete.title);
      toast('Announcement deleted.');
    } catch {
      toast('Could not delete the announcement.', 'error');
    } finally {
      setBusy(false);
      setToDelete(null);
    }
  };

  return (
    <>
      <PageHead title="Announcements" sub="Public news published to the website. Drafts stay private until published.">
        <button type="button" className="btn btn-primary btn-sm" onClick={openAdd}>
          <Plus size={16} /> New announcement
        </button>
      </PageHead>

      <div className="toolbar">
        <div className="search-box">
          <Search size={18} />
          <input className="input" placeholder="Search announcements…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search announcements" />
        </div>
        <span className="muted small">
          {db.announcements.filter((a) => a.published).length} published · {db.announcements.filter((a) => !a.published).length} drafts
        </span>
      </div>

      {announcements.length > 0 ? (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Announcement</th>
                <th>Category</th>
                <th>Status</th>
                <th>Created</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {announcements.map((a) => (
                <tr key={a.id}>
                  <td>
                    <strong>{a.title}</strong>
                    {a.pinned && (
                      <span className="badge badge-black" style={{ marginLeft: 8 }}>
                        <Pin size={11} /> Pinned
                      </span>
                    )}
                    <div className="muted small">{a.body.length > 90 ? `${a.body.slice(0, 90)}…` : a.body}</div>
                  </td>
                  <td>{a.category}</td>
                  <td>
                    {a.published ? <span className="badge badge-green">Published</span> : <span className="badge badge-amber">Draft</span>}
                  </td>
                  <td>{fmtDate(a.createdAt)}</td>
                  <td>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => togglePublished(a)}
                        aria-label={a.published ? 'Unpublish announcement' : 'Publish announcement'}
                        title={a.published ? 'Unpublish' : 'Publish'}
                      >
                        {a.published ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                      <button type="button" className="icon-btn" onClick={() => openEdit(a)} aria-label="Edit announcement"><Pencil size={16} /></button>
                      <button type="button" className="icon-btn danger" onClick={() => setToDelete(a)} aria-label="Delete announcement"><Trash2 size={16} /></button>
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
            icon={<Megaphone size={44} />}
            title="No announcements yet"
            message="Publish your first announcement — launches, offers and company news appear on the public website instantly."
          >
            <button type="button" className="btn btn-primary btn-sm" onClick={openAdd}>
              <Plus size={15} /> New announcement
            </button>
          </EmptyState>
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit announcement' : 'New announcement'}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setFormOpen(false)} disabled={busy}>Cancel</button>
            <button type="submit" form="ann-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save announcement'}</button>
          </>
        }
      >
        <form id="ann-form" onSubmit={handleSave}>
          <TextField label="Title" required value={form.title} onChange={set('title')} placeholder="e.g. CMT now delivers in Kitwe" />
          <div className="field">
            <label htmlFor="ann-cat">Category</label>
            <input id="ann-cat" className="input" value={form.category} onChange={set('category')} list="ann-cats" />
            <datalist id="ann-cats">
              {CATEGORIES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <TextAreaField label="Announcement text" required value={form.body} onChange={set('body')} rows={6} placeholder="Write the announcement…" />
          <label className="check-row">
            <input type="checkbox" checked={form.published} onChange={set('published')} />
            Published (visible on the public website)
          </label>
          <label className="check-row">
            <input type="checkbox" checked={form.pinned} onChange={set('pinned')} />
            Pin to the top of the announcements page
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete announcement"
        message={`Delete “${toDelete?.title}”? If it is published it will disappear from the website immediately.`}
        confirmLabel="Delete announcement"
        danger
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}
