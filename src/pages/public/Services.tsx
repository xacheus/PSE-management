import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Wrench } from 'lucide-react';
import { usePSE } from '../../lib/store';
import { EmptyState, Reveal, SafeImg } from '../../components/ui';

export default function Services() {
  const { db } = usePSE();
  const [businessFilter, setBusinessFilter] = useState('all');

  const businesses = useMemo(
    () => [...db.businesses].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    [db.businesses],
  );
  const services = db.services.filter((s) => s.status === 'active');
  const bizName = (id: string) => businesses.find((b) => b.id === id)?.name ?? 'PSE Businesses';

  const filtered = businessFilter === 'all' ? services : services.filter((s) => s.businessId === businessFilter);

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="page-hero-inner">
            <span className="eyebrow" style={{ color: '#7FD1E3' }}>Services</span>
            <h1>Services across PSE</h1>
            <p>
              Practical services from every business in the Pilots Sales Enterprise portfolio — social,
              commerce, delivery and automation.
            </p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="filter-row">
            <button type="button" className={`chip ${businessFilter === 'all' ? 'active' : ''}`} onClick={() => setBusinessFilter('all')}>
              All services
            </button>
            {businesses.map((b) => (
              <button
                key={b.id}
                type="button"
                className={`chip ${businessFilter === b.id ? 'active' : ''}`}
                onClick={() => setBusinessFilter(b.id)}
              >
                {b.name}
              </button>
            ))}
          </div>

          {filtered.length > 0 ? (
            <div className="grid grid-3">
              {filtered.map((s, i) => {
                const biz = businesses.find((b) => b.id === s.businessId);
                return (
                  <Reveal key={s.id} delay={(i % 3) * 80}>
                    <article className="card" style={{ height: '100%' }}>
                      {biz && <SafeImg src={biz.image} alt={biz.name} className="biz-card-img" />}
                      <div className="biz-card-body">
                        <span className="badge badge-brand-soft" style={{ alignSelf: 'flex-start' }}>
                          {bizName(s.businessId)}
                        </span>
                        <h3 style={{ fontSize: '1.08rem' }}>{s.name}</h3>
                        <p>{s.description}</p>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          <strong style={{ color: 'var(--brand)' }}>{s.priceLabel}</strong>
                          <Link to="/contact" className="btn btn-dark btn-sm">
                            Enquire <ArrowRight size={14} />
                          </Link>
                        </div>
                      </div>
                    </article>
                  </Reveal>
                );
              })}
            </div>
          ) : (
            <div className="card">
              <EmptyState
                icon={<Wrench size={44} />}
                title="No services listed here yet"
                message="Services for this part of the portfolio are being prepared. Contact us to ask about availability."
              >
                <Link to="/contact" className="btn btn-primary">
                  Contact PSE Businesses
                </Link>
              </EmptyState>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
