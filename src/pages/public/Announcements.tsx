import { Link } from 'react-router-dom';
import { CalendarDays, Megaphone, Pin } from 'lucide-react';
import { usePSE } from '../../lib/store';
import { EmptyState, Reveal } from '../../components/ui';
import { fmtDate } from '../../lib/format';

export default function Announcements() {
  const { db } = usePSE();
  const announcements = db.announcements
    .filter((a) => a.published)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || +new Date(b.createdAt) - +new Date(a.createdAt));

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="page-hero-inner">
            <span className="eyebrow" style={{ color: '#7FD1E3' }}>Newsroom</span>
            <h1>Announcements</h1>
            <p>Official news from PSE Businesses and every business in the Pilots Sales Enterprise portfolio.</p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container" style={{ maxWidth: 880 }}>
          {announcements.length > 0 ? (
            announcements.map((a, i) => (
              <Reveal key={a.id} delay={Math.min(i, 3) * 80}>
                <article className="announcement-item">
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
                    <span className="badge badge-brand">{a.category}</span>
                    {a.pinned && (
                      <span className="badge badge-black">
                        <Pin size={12} /> Pinned
                      </span>
                    )}
                    <span className="muted small" style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}>
                      <CalendarDays size={14} /> {fmtDate(a.createdAt)}
                    </span>
                  </div>
                  <h2 style={{ fontSize: '1.3rem' }}>{a.title}</h2>
                  {a.body.split('\n').map((para, pi) => (
                    <p key={pi} className="muted" style={{ whiteSpace: 'pre-wrap' }}>{para}</p>
                  ))}
                </article>
              </Reveal>
            ))
          ) : (
            <div className="card">
              <EmptyState
                icon={<Megaphone size={44} />}
                title="No announcements yet"
                message="There is nothing new to announce right now. Check back soon — or follow your favourite PSE business."
              >
                <Link to="/businesses" className="btn btn-primary">
                  Explore our businesses
                </Link>
              </EmptyState>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
