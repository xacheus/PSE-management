import { Link, useParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ExternalLink, Mail, Wrench } from 'lucide-react';
import { usePSE } from '../../lib/store';
import { BusinessStatusBadge, EmptyState, Reveal, SafeImg } from '../../components/ui';

export default function BusinessDetail() {
  const { slug } = useParams();
  const { db } = usePSE();
  const business = db.businesses.find((b) => b.slug === slug);

  if (!business) {
    return (
      <section className="section">
        <div className="container">
          <EmptyState
            icon={<Wrench size={44} />}
            title="Business not found"
            message="This business is not part of the PSE portfolio (yet), or the link has changed."
          >
            <Link to="/businesses" className="btn btn-primary">
              View our businesses <ArrowRight size={16} />
            </Link>
          </EmptyState>
        </div>
      </section>
    );
  }

  const services = db.services.filter((s) => s.businessId === business.id && s.status === 'active');

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="page-hero-inner">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
              <span className="badge badge-brand">{business.sector}</span>
              <BusinessStatusBadge status={business.status} />
            </div>
            <h1>{business.name}</h1>
            <p>{business.tagline}</p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="two-col" style={{ alignItems: 'start' }}>
            <Reveal>
              <SafeImg src={business.image} alt={`${business.name} — ${business.sector}`} className="about-img" />
              <div className="hero-actions" style={{ marginTop: 20 }}>
                {business.website ? (
                  <a href={business.website} target="_blank" rel="noreferrer" className="btn btn-primary">
                    Visit {business.name} <ExternalLink size={16} />
                  </a>
                ) : null}
                <Link to="/contact" className="btn btn-dark">
                  <Mail size={16} /> Enquire about {business.name}
                </Link>
              </div>
            </Reveal>

            <Reveal delay={120}>
              <span className="eyebrow">About {business.name}</span>
              <h2 className="section-title" style={{ fontSize: '1.8rem' }}>{business.tagline}</h2>
              <p className="muted">{business.description}</p>

              {business.features.length > 0 && (
                <>
                  <h3 style={{ fontSize: '1.1rem', marginTop: 26 }}>What {business.name} offers</h3>
                  <ul className="feature-list">
                    {business.features.map((f) => (
                      <li key={f}>
                        <CheckCircle2 size={18} /> <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              <p className="muted small mt-24">
                {business.name} is a Pilots Sales Enterprise (PSE Businesses) company. It operates as an
                independent platform under its own brand, backed by PSE management standards.
              </p>
            </Reveal>
          </div>

          {services.length > 0 && (
            <div className="mt-32">
              <Reveal>
                <h2 className="section-title" style={{ fontSize: '1.6rem' }}>
                  {business.name} services
                </h2>
              </Reveal>
              <div className="grid grid-2 mt-16">
                {services.map((s, i) => (
                  <Reveal key={s.id} delay={(i % 2) * 90}>
                    <div className="card card-pad" style={{ height: '100%' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                        <h3 style={{ fontSize: '1.05rem', marginBottom: 0 }}>{s.name}</h3>
                        <span className="badge badge-brand-soft">{s.priceLabel}</span>
                      </div>
                      <p className="muted mt-16" style={{ marginBottom: 0 }}>{s.description}</p>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          )}

          <div className="center mt-32">
            <Link to="/businesses" className="btn btn-outline-dark">
              <ArrowRight size={16} style={{ transform: 'rotate(180deg)' }} /> Back to all businesses
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
