import { useMemo, useState, type FormEvent } from 'react';
import {
  CheckCheck,
  Mail,
  MailOpen,
  Pencil,
  Plus,
  Reply,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { usePSE } from '../../lib/store';
import { fmtDate, fmtDateTime, uid } from '../../lib/format';
import type { ContactMessage, Customer } from '../../lib/types';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHead,
  SelectField,
  TextAreaField,
  TextField,
} from '../../components/ui';

interface CustomerForm {
  name: string;
  email: string;
  phone: string;
  businessId: string;
  type: Customer['type'];
  status: Customer['status'];
  joinedAt: string;
  notes: string;
}

const today = () => new Date().toISOString().slice(0, 10);
const blank = (): CustomerForm => ({
  name: '',
  email: '',
  phone: '',
  businessId: '',
  type: 'individual',
  status: 'active',
  joinedAt: today(),
  notes: '',
});

export default function CustomersPage() {
  const { db, createDoc, updateDocById, deleteDocById, writeAudit, toast } = usePSE();
  const [tab, setTab] = useState<'customers' | 'messages'>('customers');
  const [query, setQuery] = useState('');

  const [editing, setEditing] = useState<Customer | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<CustomerForm>(blank());
  const [busy, setBusy] = useState(false);
  const [toDeleteCustomer, setToDeleteCustomer] = useState<Customer | null>(null);
  const [toDeleteMessage, setToDeleteMessage] = useState<ContactMessage | null>(null);

  const bizName = (id?: string) => (id ? db.businesses.find((b) => b.id === id)?.name ?? '—' : '—');

  const customers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...db.customers]
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          (c.phone || '').toLowerCase().includes(q),
      );
  }, [db.customers, query]);

  const messages = useMemo(
    () => [...db.messages].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)),
    [db.messages],
  );
  const unreadMessages = messages.filter((m) => !m.read).length;

  const openAdd = (prefill?: Partial<CustomerForm>) => {
    setEditing(null);
    setForm({ ...blank(), ...prefill });
    setFormOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setForm({
      name: c.name,
      email: c.email,
      phone: c.phone || '',
      businessId: c.businessId || '',
      type: c.type,
      status: c.status,
      joinedAt: c.joinedAt || today(),
      notes: c.notes || '',
    });
    setFormOpen(true);
  };

  const set = (key: keyof CustomerForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSave = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        businessId: form.businessId || '',
        type: form.type,
        status: form.status,
        joinedAt: form.joinedAt || today(),
        notes: form.notes.trim(),
      };
      if (editing) {
        await updateDocById('customers', editing.id, payload);
        await writeAudit('customer.update', `${payload.name as string} · ${payload.email as string}`);
        toast('Customer updated.');
      } else {
        await createDoc('customers', { ...payload, id: uid(), createdAt: new Date().toISOString() });
        await writeAudit('customer.create', `${payload.name as string} · ${payload.email as string}`);
        toast('Customer added.');
      }
      setFormOpen(false);
    } catch {
      toast('Could not save the customer.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCustomer = async () => {
    if (!toDeleteCustomer) return;
    setBusy(true);
    try {
      await deleteDocById('customers', toDeleteCustomer.id);
      await writeAudit('customer.delete', `${toDeleteCustomer.name} · ${toDeleteCustomer.email}`);
      toast('Customer deleted.');
    } catch {
      toast('Could not delete the customer.', 'error');
    } finally {
      setBusy(false);
      setToDeleteCustomer(null);
    }
  };

  const toggleMessageRead = async (m: ContactMessage) => {
    try {
      await updateDocById('messages', m.id, { read: !m.read });
      if (!m.read) await writeAudit('message.read', `${m.name} · ${m.subject}`);
    } catch {
      toast('Could not update the message.', 'error');
    }
  };

  const markAllRead = async () => {
    try {
      await Promise.all(messages.filter((m) => !m.read).map((m) => updateDocById('messages', m.id, { read: true })));
      await writeAudit('message.read_all', `${unreadMessages} messages`);
      toast('All messages marked as read.');
    } catch {
      toast('Could not update messages.', 'error');
    }
  };

  const handleDeleteMessage = async () => {
    if (!toDeleteMessage) return;
    setBusy(true);
    try {
      await deleteDocById('messages', toDeleteMessage.id);
      await writeAudit('message.delete', `${toDeleteMessage.name} · ${toDeleteMessage.subject}`);
      toast('Message deleted.');
    } catch {
      toast('Could not delete the message.', 'error');
    } finally {
      setBusy(false);
      setToDeleteMessage(null);
    }
  };

  const addAsCustomer = async (m: ContactMessage) => {
    if (!m.read) await updateDocById('messages', m.id, { read: true }).catch(() => undefined);
    setTab('customers');
    openAdd({ name: m.name, email: m.email });
  };

  return (
    <>
      <PageHead
        title="Customers & messages"
        sub="Everyone PSE businesses serve — customer records plus enquiries sent through the public contact form."
      >
        {tab === 'customers' ? (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => openAdd()}>
            <Plus size={16} /> Add customer
          </button>
        ) : unreadMessages > 0 ? (
          <button type="button" className="btn btn-dark btn-sm" onClick={markAllRead}>
            <CheckCheck size={15} /> Mark all read
          </button>
        ) : null}
      </PageHead>

      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'customers'} className={`tab-btn ${tab === 'customers' ? 'active' : ''}`} onClick={() => setTab('customers')}>
          Customers ({db.customers.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'messages'} className={`tab-btn ${tab === 'messages' ? 'active' : ''}`} onClick={() => setTab('messages')}>
          Contact messages ({messages.length}){unreadMessages > 0 ? ` · ${unreadMessages} unread` : ''}
        </button>
      </div>

      {tab === 'customers' && (
        <>
          <div className="toolbar">
            <div className="search-box">
              <Search size={18} />
              <input className="input" placeholder="Search customers…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search customers" />
            </div>
            <span className="muted small">
              {db.customers.filter((c) => c.status === 'active').length} active · {db.customers.filter((c) => c.type === 'business').length} business accounts
            </span>
          </div>

          {customers.length > 0 ? (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Type</th>
                    <th>Business</th>
                    <th>Status</th>
                    <th>Joined</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <strong>{c.name}</strong>
                        <div className="muted small">
                          <a href={`mailto:${c.email}`}>{c.email}</a>
                          {c.phone ? ` · ${c.phone}` : ''}
                        </div>
                      </td>
                      <td>{c.type === 'business' ? 'Business' : 'Individual'}</td>
                      <td>{bizName(c.businessId)}</td>
                      <td>
                        {c.status === 'active' ? <span className="badge badge-green">Active</span> : <span className="badge">Inactive</span>}
                      </td>
                      <td>{fmtDate(c.joinedAt)}</td>
                      <td>
                        <div className="row-actions">
                          <button type="button" className="icon-btn" onClick={() => openEdit(c)} aria-label={`Edit ${c.name}`}><Pencil size={16} /></button>
                          <button type="button" className="icon-btn danger" onClick={() => setToDeleteCustomer(c)} aria-label={`Delete ${c.name}`}><Trash2 size={16} /></button>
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
                icon={<Users size={44} />}
                title="No customers yet"
                message="Add customers manually, or convert a contact-form message into a customer record from the Messages tab."
              >
                <button type="button" className="btn btn-primary btn-sm" onClick={() => openAdd()}>
                  <Plus size={15} /> Add customer
                </button>
              </EmptyState>
            </div>
          )}
        </>
      )}

      {tab === 'messages' && (
        <>
          {messages.length > 0 ? (
            <div style={{ display: 'grid', gap: 14 }}>
              {messages.map((m) => (
                <article
                  key={m.id}
                  className="card card-pad"
                  style={{ borderLeft: m.read ? undefined : '4px solid var(--brand)', padding: 20 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                    <div style={{ minWidth: 0 }}>
                      <strong>{m.subject}</strong>{' '}
                      {!m.read && <span className="badge badge-brand">New</span>}
                      <div className="muted small">
                        {m.name} · <a href={`mailto:${m.email}`}>{m.email}</a> · {fmtDateTime(m.createdAt)}
                      </div>
                    </div>
                    <div className="toolbar-group">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggleMessageRead(m)}>
                        {m.read ? <Mail size={15} /> : <MailOpen size={15} />} {m.read ? 'Mark unread' : 'Mark read'}
                      </button>
                      <a
                        className="btn btn-dark btn-sm"
                        href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.subject}`)}`}
                      >
                        <Reply size={15} /> Reply
                      </a>
                      <button type="button" className="btn btn-outline-dark btn-sm" onClick={() => addAsCustomer(m)}>
                        <UserPlus size={15} /> Add as customer
                      </button>
                      <button type="button" className="icon-btn danger" onClick={() => setToDeleteMessage(m)} aria-label="Delete message">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                  <p className="muted" style={{ margin: '12px 0 0', whiteSpace: 'pre-wrap' }}>{m.body}</p>
                </article>
              ))}
            </div>
          ) : (
            <div className="card">
              <EmptyState
                icon={<Mail size={44} />}
                title="No contact messages yet"
                message="Enquiries sent through the public contact form will appear here, newest first."
              />
            </div>
          )}
        </>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add a customer'}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setFormOpen(false)} disabled={busy}>Cancel</button>
            <button type="submit" form="customer-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add customer'}</button>
          </>
        }
      >
        <form id="customer-form" onSubmit={handleSave}>
          <div className="form-grid">
            <TextField label="Full name / company" required value={form.name} onChange={set('name')} placeholder="Customer name" />
            <TextField label="Email" required type="email" value={form.email} onChange={set('email')} placeholder="name@example.com" />
            <TextField label="Phone (optional)" value={form.phone} onChange={set('phone')} placeholder="+260 …" />
            <SelectField label="Main business (optional)" value={form.businessId} onChange={set('businessId')}>
              <option value="">Not linked</option>
              {db.businesses.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </SelectField>
            <SelectField label="Type" value={form.type} onChange={set('type')}>
              <option value="individual">Individual</option>
              <option value="business">Business</option>
            </SelectField>
            <SelectField label="Status" value={form.status} onChange={set('status')}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </SelectField>
            <TextField label="Joined date" type="date" value={form.joinedAt} onChange={set('joinedAt')} />
            <div className="span-2">
              <TextAreaField label="Notes (optional)" value={form.notes} onChange={set('notes')} rows={3} placeholder="Preferences, history, follow-ups…" />
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(toDeleteCustomer)}
        title="Delete customer"
        message={`Delete the customer record for ${toDeleteCustomer?.name}? This does not affect any login account.`}
        confirmLabel="Delete customer"
        danger
        busy={busy}
        onConfirm={handleDeleteCustomer}
        onCancel={() => setToDeleteCustomer(null)}
      />
      <ConfirmDialog
        open={Boolean(toDeleteMessage)}
        title="Delete message"
        message={`Delete the message from ${toDeleteMessage?.name} (“${toDeleteMessage?.subject}”)?`}
        confirmLabel="Delete message"
        danger
        busy={busy}
        onConfirm={handleDeleteMessage}
        onCancel={() => setToDeleteMessage(null)}
      />
    </>
  );
}
