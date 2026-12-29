import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, Mail, ShieldCheck, Trash2 } from 'lucide-react';
import { usePSE } from '../../lib/store';
import { fmtDateTime } from '../../lib/format';
import { ConfirmDialog, EmptyState, PageHead } from '../../components/ui';

export default function NotificationsPage() {
  const { db, updateDocById, deleteDocById, writeAudit, toast } = usePSE();
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const notifications = [...db.notifications].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  const unread = notifications.filter((n) => !n.read).length;

  const markRead = async (id: string, read: boolean) => {
    await updateDocById('notifications', id, { read }).catch(() => toast('Could not update notification.', 'error'));
  };

  const markAllRead = async () => {
    setBusy(true);
    try {
      await Promise.all(notifications.filter((n) => !n.read).map((n) => updateDocById('notifications', n.id, { read: true })));
      await writeAudit('notification.read_all', `${unread} notifications`);
      toast('All notifications marked as read.');
    } catch {
      toast('Could not update notifications.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const removeOne = async (id: string, title: string) => {
    try {
      await deleteDocById('notifications', id);
      await writeAudit('notification.delete', title);
    } catch {
      toast('Could not delete notification.', 'error');
    }
  };

  const clearRead = async () => {
    setBusy(true);
    try {
      const readOnes = notifications.filter((n) => n.read);
      await Promise.all(readOnes.map((n) => deleteDocById('notifications', n.id)));
      await writeAudit('notification.clear_read', `${readOnes.length} notifications`);
      toast('Read notifications cleared.');
    } catch {
      toast('Could not clear notifications.', 'error');
    } finally {
      setBusy(false);
      setConfirmClear(false);
    }
  };

  const iconFor = (kind: string) => {
    if (kind === 'message') return <Mail size={18} />;
    if (kind === 'role' || kind === 'user') return <ShieldCheck size={18} />;
    return <Bell size={18} />;
  };

  return (
    <>
      <PageHead title="Notifications" sub={`Operational alerts for administrators. ${unread} unread.`}>
        {unread > 0 && (
          <button type="button" className="btn btn-dark btn-sm" onClick={markAllRead} disabled={busy}>
            <CheckCheck size={15} /> Mark all read
          </button>
        )}
        {notifications.some((n) => n.read) && (
          <button type="button" className="btn btn-outline-dark btn-sm" onClick={() => setConfirmClear(true)} disabled={busy}>
            Clear read
          </button>
        )}
      </PageHead>

      {notifications.length > 0 ? (
        <div style={{ display: 'grid', gap: 12 }}>
          {notifications.map((n) => (
            <article
              key={n.id}
              className="card card-pad"
              style={{ padding: 18, display: 'flex', gap: 14, alignItems: 'flex-start', opacity: n.read ? 0.75 : 1 }}
            >
              <span className="icon-tile" style={{ margin: 0, width: 42, height: 42, background: n.read ? '#ececec' : '#171717', color: n.read ? '#171717' : '#fff', flexShrink: 0 }}>
                {iconFor(n.kind)}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong>{n.title}</strong>
                {!n.read && <span className="badge badge-brand" style={{ marginLeft: 8 }}>New</span>}
                <p className="muted mb-0 mt-16" style={{ marginTop: 4 }}>{n.body}</p>
                <div className="muted small">{fmtDateTime(n.createdAt)}</div>
              </div>
              <div className="toolbar-group">
                {!n.read && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => markRead(n.id, true)}>
                    <CheckCheck size={15} /> Mark read
                  </button>
                )}
                {n.kind === 'message' && (
                  <Link to="/dashboard/customers" className="btn btn-dark btn-sm">
                    <Mail size={15} /> View messages
                  </Link>
                )}
                <button type="button" className="icon-btn danger" onClick={() => removeOne(n.id, n.title)} aria-label="Delete notification">
                  <Trash2 size={16} />
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="card">
          <EmptyState
            icon={<Bell size={44} />}
            title="No notifications"
            message="New contact messages and important system events will appear here."
          >
            <Link to="/dashboard/customers" className="btn btn-primary btn-sm">Go to messages</Link>
          </EmptyState>
        </div>
      )}

      <ConfirmDialog
        open={confirmClear}
        title="Clear read notifications"
        message="Delete all notifications you have already read? Unread notifications are kept."
        confirmLabel="Clear read notifications"
        danger
        busy={busy}
        onConfirm={clearRead}
        onCancel={() => setConfirmClear(false)}
      />
    </>
  );
}
