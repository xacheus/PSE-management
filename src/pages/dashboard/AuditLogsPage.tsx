import { useMemo, useState } from 'react';
import { Download, ScrollText, Search } from 'lucide-react';
import { usePSE } from '../../lib/store';
import { downloadCsv, fmtDateTime } from '../../lib/format';
import { EmptyState, PageHead } from '../../components/ui';

export default function AuditLogsPage() {
  const { db, writeAudit, toast } = usePSE();
  const [query, setQuery] = useState('');

  const logs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...db.auditLogs]
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
      .filter(
        (l) =>
          !q ||
          l.action.toLowerCase().includes(q) ||
          l.target.toLowerCase().includes(q) ||
          l.actorEmail.toLowerCase().includes(q) ||
          (l.details || '').toLowerCase().includes(q),
      );
  }, [db.auditLogs, query]);

  const exportCsv = async () => {
    downloadCsv(
      `pse-audit-logs.csv`,
      logs.map((l) => ({
        timestamp: l.createdAt,
        actor: l.actorEmail,
        action: l.action,
        target: l.target,
        details: l.details || '',
      })),
    );
    await writeAudit('audit.export', `${logs.length} entries`);
    toast('Audit log CSV downloaded.');
  };

  return (
    <>
      <PageHead title="Audit logs" sub="An immutable trail of administrative actions — who did what, and when. Records cannot be edited or deleted from the dashboard.">
        <button type="button" className="btn btn-dark btn-sm" onClick={exportCsv} disabled={logs.length === 0}>
          <Download size={15} /> Export CSV
        </button>
      </PageHead>

      <div className="toolbar">
        <div className="search-box">
          <Search size={18} />
          <input className="input" placeholder="Search actor, action or target…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search audit logs" />
        </div>
        <span className="muted small">{logs.length} of {db.auditLogs.length} entries</span>
      </div>

      {logs.length > 0 ? (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Administrator</th>
                <th>Action</th>
                <th>Target</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(l.createdAt)}</td>
                  <td>{l.actorEmail}</td>
                  <td>
                    <span className="badge badge-black">{l.action}</span>
                  </td>
                  <td>{l.target}</td>
                  <td className="muted">{l.details || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card">
          <EmptyState
            icon={<ScrollText size={44} />}
            title="No audit entries yet"
            message="Actions such as creating records, publishing announcements and changing user roles will be logged here automatically."
          />
        </div>
      )}
    </>
  );
}
