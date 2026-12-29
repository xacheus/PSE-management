import { useMemo, useState } from 'react';
import { Ban, CheckCircle2, Search, ShieldAlert, ShieldCheck, UserCog, Users } from 'lucide-react';
import { usePSE } from '../../lib/store';
import { fmtDate, initials } from '../../lib/format';
import type { Role, UserProfile } from '../../lib/types';
import { ConfirmDialog, EmptyState, PageHead, RoleBadge } from '../../components/ui';

type PendingAction =
  | { kind: 'role'; target: UserProfile; role: Role }
  | { kind: 'suspend'; target: UserProfile; suspended: boolean }
  | null;

export default function UsersPage() {
  const { db, user, setUserRole, setUserSuspended, writeAudit, toast } = usePSE();
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<PendingAction>(null);
  const [busy, setBusy] = useState(false);

  const users = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...db.users]
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
      .filter((u) => !q || u.email.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q));
  }, [db.users, query]);

  const stats = {
    total: db.users.length,
    admins: db.users.filter((u) => u.role === 'admin' && !u.suspended).length,
    customers: db.users.filter((u) => u.role === 'user' && !u.suspended).length,
    suspended: db.users.filter((u) => u.suspended).length,
  };

  const confirm = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      if (pending.kind === 'role') {
        await setUserRole(pending.target.id, pending.role);
        toast(
          pending.role === 'admin'
            ? `${pending.target.displayName} is now an administrator.`
            : `${pending.target.displayName} is now a standard user.`,
        );
      } else {
        await setUserSuspended(pending.target.id, pending.suspended);
        toast(
          pending.suspended
            ? `${pending.target.displayName}’s account has been suspended.`
            : `${pending.target.displayName}’s account has been reactivated.`,
        );
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  const pendingMessage = () => {
    if (!pending) return '';
    if (pending.kind === 'role') {
      return pending.role === 'admin'
        ? `Promote ${pending.target.displayName} (${pending.target.email}) to administrator? They will gain full access to the management dashboard, finances, customers and user management. This change is verified by the backend and written to the audit log.`
        : `Demote ${pending.target.displayName} (${pending.target.email}) to a standard user? They will immediately lose dashboard access.`;
    }
    return pending.suspended
      ? `Suspend ${pending.target.displayName} (${pending.target.email})? They will be signed out and blocked from signing in until reactivated.`
      : `Reactivate ${pending.target.displayName} (${pending.target.email})? They will be able to sign in again with their current role.`;
  };

  return (
    <>
      <PageHead title="User management" sub="Accounts on PSE Businesses. New registrations always receive the standard user role — only administrators can promote accounts.">
        <span className="badge badge-black">
          <Users size={13} /> {stats.total} accounts
        </span>
      </PageHead>

      <div className="alert alert-info" role="status">
        <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          <strong>How roles work:</strong> every registration starts as <strong>user</strong>. Promoting an
          account to <strong>admin</strong> is verified by the secure backend and recorded in the audit log.
          Nobody can change their own role — the button is disabled for your own account, the backend rejects
          the request, and Firestore Security Rules block it at the database level too.
        </span>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Total accounts</span><span className="kpi-icon"><Users size={19} /></span></div>
          <span className="kpi-value">{stats.total}</span>
          <span className="muted small">Registered on PSE Businesses</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Administrators</span><span className="kpi-icon red"><ShieldCheck size={19} /></span></div>
          <span className="kpi-value">{stats.admins}</span>
          <span className="muted small">Can access this dashboard</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Standard users</span><span className="kpi-icon"><UserCog size={19} /></span></div>
          <span className="kpi-value">{stats.customers}</span>
          <span className="muted small">Customer accounts (role: user)</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Suspended</span><span className="kpi-icon red"><Ban size={19} /></span></div>
          <span className="kpi-value">{stats.suspended}</span>
          <span className="muted small">Blocked from signing in</span>
        </div>
      </div>

      <div className="toolbar">
        <div className="search-box">
          <Search size={18} />
          <input className="input" placeholder="Search by name or email…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search users" />
        </div>
        <span className="muted small">Privileged actions require confirmation and are audit-logged.</span>
      </div>

      {users.length > 0 ? (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>User</th>
                <th>Role</th>
                <th>Status</th>
                <th>Joined</th>
                <th>Last sign-in</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isSelf = user?.id === u.id;
                return (
                  <tr key={u.id} style={isSelf ? { background: '#F0F7F9' } : undefined}>
                    <td>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 220 }}>
                        <span className="avatar">{initials(u.displayName || u.email)}</span>
                        <span>
                          <strong>
                            {u.displayName}
                            {isSelf && <span className="badge badge-brand-soft" style={{ marginLeft: 8 }}>You</span>}
                          </strong>
                          <div className="muted small">{u.email}</div>
                        </span>
                      </div>
                    </td>
                    <td><RoleBadge role={u.role} /></td>
                    <td>
                      {u.suspended ? (
                        <span className="badge badge-red-soft">Suspended</span>
                      ) : (
                        <span className="badge badge-green">Active</span>
                      )}
                    </td>
                    <td>{fmtDate(u.createdAt)}</td>
                    <td>{u.lastLoginAt ? fmtDate(u.lastLoginAt) : '—'}</td>
                    <td>
                      <div className="row-actions">
                        {u.role === 'user' ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={isSelf}
                            title={isSelf ? 'You cannot promote yourself' : 'Promote to administrator'}
                            onClick={() => setPending({ kind: 'role', target: u, role: 'admin' })}
                          >
                            <ShieldCheck size={14} /> Make admin
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-outline-dark btn-sm"
                            disabled={isSelf}
                            title={isSelf ? 'You cannot change your own role' : 'Demote to standard user'}
                            onClick={() => setPending({ kind: 'role', target: u, role: 'user' })}
                          >
                            Demote to user
                          </button>
                        )}
                        {u.suspended ? (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={isSelf}
                            onClick={() => setPending({ kind: 'suspend', target: u, suspended: false })}
                          >
                            <CheckCircle2 size={14} /> Reactivate
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="icon-btn danger"
                            disabled={isSelf}
                            title={isSelf ? 'You cannot suspend yourself' : 'Suspend account'}
                            aria-label={`Suspend ${u.displayName}`}
                            onClick={() => setPending({ kind: 'suspend', target: u, suspended: true })}
                          >
                            <Ban size={16} />
                          </button>
                        )}
                      </div>
                      {isSelf && <div className="muted small" style={{ textAlign: 'right', marginTop: 6 }}>Role actions disabled for your own account</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card">
          <EmptyState
            icon={<Users size={44} />}
            title="No user accounts found"
            message="Accounts appear here as soon as customers register through the public website."
          />
        </div>
      )}

      <div className="panel mt-24">
        <h3 style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
          <ShieldAlert size={18} style={{ color: 'var(--brand)' }} /> Bootstrapping the first administrator (Firebase mode)
        </h3>
        <p className="muted mb-0">
          In production (Firebase connected) there is deliberately no default admin password. Create the
          owner account through normal registration, then promote it once from the Firebase console
          (Firestore → users → your document → set <code>role</code> to <code>admin</code>) or with the
          bundled <code>setUserRole</code> Cloud Function — see <strong>Firebase integrations</strong>.
          After that, all promotions happen here.
        </p>
      </div>

      <ConfirmDialog
        open={Boolean(pending)}
        title={
          pending?.kind === 'role'
            ? pending.role === 'admin'
              ? 'Promote to administrator?'
              : 'Demote to standard user?'
            : pending?.suspended
              ? 'Suspend account?'
              : 'Reactivate account?'
        }
        message={pendingMessage()}
        confirmLabel={pending?.kind === 'role' ? (pending.role === 'admin' ? 'Promote user' : 'Demote user') : pending?.suspended ? 'Suspend account' : 'Reactivate account'}
        danger={pending?.kind === 'suspend' && pending.suspended}
        busy={busy}
        onConfirm={confirm}
        onCancel={() => setPending(null)}
      />
    </>
  );
}
