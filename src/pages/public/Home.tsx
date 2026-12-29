import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Layers,
  Megaphone,
  Network,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Bot,
  Wrench,
} from 'lucide-react';
import { usePSE } from '../../lib/store';
import { fmtDate } from '../../lib/format';
import { BusinessStatusBadge, Reveal, SafeImg } from '../../components/ui';

const SECTOR_ICONS: Record<string, React.ReactNode> = {
  'Social Networking': <Network size={22} />,
  'Online Marketplace': <ShoppingBag size={22} />,
  'Transportation & Delivery': <Truck size={22} />,
  'Business Communication & Automation': <Bot size={22} />,
};

export default function Home() {
  const { db } = usePSE();
  const businesses = [...db.businesses].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const services = db.services.filter((s) => s.status === 'active');
  const announcements = db.announcements
    .filter((a) => a.published)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || +new Date(b.createdAt) - +new Date(a.createdAt))
    .slice(0, 3);
  const sectors = new Set(businesses.map((b) => b.sector)).size;

  return (
    <>
      {/* ---------------------------------------------------------------- hero */}
      <section className="hero">
        <img className="hero-bg" fetchPriority="high" src="/images/hero.jpg" alt="PSE Businesses team collaborating in a modern office" />
        <div className="container">
          <div className="hero-content">
            <span className="eyebrow" style={{ color: '#7FD1E3' }}>Pilots Sales Enterprise</span>
            <h1>
              One headquarters.<br />
              <span className="accent">Every PSE business.</span>
            </h1>
            <p>
              PSE Businesses is the central home for everything Pilots Sales Enterprise builds and runs —
              from social networking and marketplaces to delivery and AI-powered communication. Explore
              the portfolio and meet the companies behind it.
            </p>
            <div className="hero-actions">
              <Link to="/businesses" className="btn btn-primary">
                Explore our businesses <ArrowRight size={17} />
              </Link>
              <Link to="/about" className="btn btn-outline">
                About PSE Businesses
              </Link>
            </div>
            <div className="hero-meta">
              <span><Building2 size={16} /> {businesses.length} businesses in the portfolio</span>
              <span><ShieldCheck size={16} /> Secure, role-protected management</span>
              <span><Layers size={16} /> Independent brands, shared standards</span>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- stats */}
      <section style={{ padding: '56px 0 0' }}>
        <div className="container">
          <Reveal>
            <div className="stat-strip">
              <div className="stat-cell">
                <div className="num">{businesses.length}<span>+</span></div>
                <div className="label">Businesses in portfolio</div>
              </div>
              <div className="stat-cell">
                <div className="num">{sectors}</div>
                <div className="label">Sectors we operate in</div>
              </div>
              <div className="stat-cell">
                <div className="num">{services.length}</div>
                <div className="label">Services available</div>
              </div>
              <div className="stat-cell">
                <div className="num">1</div>
                <div className="label">Central management platform</div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ------------------------------------------------------- portfolio */}
      <section className="section">
        <div className="container">
          <Reveal>
            <span className="eyebrow">Business portfolio</span>
            <h2 className="section-title">Our businesses</h2>
            <p className="section-sub">
              Every PSE business keeps its own brand, product and customers — while PSE Businesses
              provides the shared headquarters for operations, finance and growth.
            </p>
          </Reveal>

          <div className="grid grid-2 mt-32">
            {businesses.map((b, i) => (
              <Reveal key={b.id} delay={(i % 2) * 90}>
                <article className="card biz-card" style={{ height: '100%' }}>
                  <SafeImg src={b.image} alt={`${b.name} — ${b.sector}`} className="biz-card-img" />
                  <div className="biz-card-body">
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <span className="badge badge-black">{b.sector}</span>
                      <BusinessStatusBadge status={b.status} />
                    </div>
                    <h3>{b.name}</h3>
                    <div className="tagline">{b.tagline}</div>
                    <p>{b.description}</p>
                    <div>
                      <Link to={`/businesses/${b.slug}`} className="btn btn-dark btn-sm">
                        Discover {b.name} <ArrowRight size={15} />
                      </Link>
                    </div>
                  </div>
                </article>
              </Reveal>
            ))}
          </div>

          {businesses.length === 0 && (
            <p className="muted mt-24">Our business portfolio is being prepared. Please check back shortly.</p>
          )}
        </div>
      </section>

      {/* --------------------------------------------------------- pillars */}
      <section className="section section-grey" style={{ paddingTop: 64, paddingBottom: 64 }}>
        <div className="container">
          <Reveal>
            <div className="center">
              <span className="eyebrow">How PSE Businesses works</span>
              <h2 className="section-title">Built as a headquarters, not a maze</h2>
            </div>
          </Reveal>
          <div className="grid grid-3 mt-32">
            <Reveal>
              <div className="card card-pad" style={{ height: '100%' }}>
                <span className="icon-tile brand"><Layers size={24} /></span>
                <h3>Independent businesses</h3>
                <p className="muted mb-0">
                  Xacheus, SeedwelHub, CMT and AI Secretary each run as their own platform with their
                  own customers. PSE Businesses connects them through one secure management layer —
                  never by merging them into one product.
                </p>
              </div>
            </Reveal>
            <Reveal delay={90}>
              <div className="card card-pad" style={{ height: '100%' }}>
                <span className="icon-tile"><ShieldCheck size={24} /></span>
                <h3>Security-first administration</h3>
                <p className="muted mb-0">
                  The management dashboard is private. Every account starts with a standard user role,
                  and only authorised administrators — verified through Firebase — can reach financial,
                  customer and user-management tools.
                </p>
              </div>
            </Reveal>
            <Reveal delay={180}>
              <div className="card card-pad" style={{ height: '100%' }}>
                <span className="icon-tile"><Wrench size={24} /></span>
                <h3>Room to grow</h3>
                <p className="muted mb-0">
                  New businesses and services can be added to the portfolio at any time from the
                  dashboard. Announcements, subscriptions, investments and customer records sit
                  alongside them in the same controlled system.
                </p>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------- services */}
      <section className="section">
        <div className="container">
          <Reveal>
            <span className="eyebrow">What we offer</span>
            <h2 className="section-title">Services across the portfolio</h2>
            <p className="section-sub">
              A snapshot of what you can do with each PSE business today.
            </p>
          </Reveal>
          <div className="grid grid-2 mt-32">
            {businesses.map((b, i) => {
              const bizServices = services.filter((s) => s.businessId === b.id).slice(0, 3);
              return (
                <Reveal key={b.id} delay={(i % 2) * 90}>
                  <div className="card card-pad" style={{ height: '100%' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                      <span className="icon-tile" style={{ margin: 0, width: 46, height: 46 }}>
                        {SECTOR_ICONS[b.sector] ?? <Building2 size={22} />}
                      </span>
                      <div>
                        <h3 className="mb-0" style={{ fontSize: '1.08rem' }}>{b.name}</h3>
                        <div className="muted small">{b.sector}</div>
                      </div>
                    </div>
                    {bizServices.length > 0 ? (
                      <ul className="list-plain">
                        {bizServices.map((s) => (
                          <li key={s.id}>
                            <span>
                              <strong>{s.name}</strong>
                              <br />
                              <span className="muted small">{s.priceLabel}</span>
                            </span>
                            <Link to="/services" className="btn btn-ghost btn-sm">
                              Details <ArrowRight size={14} />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="muted mb-0">Services for {b.name} are being prepared.</p>
                    )}
                  </div>
                </Reveal>
              );
            })}
          </div>
          <div className="center mt-32">
            <Link to="/services" className="btn btn-outline-dark">
              View all services <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------- announcements */}
      {announcements.length > 0 && (
        <section className="section section-grey" style={{ paddingTop: 64, paddingBottom: 64 }}>
          <div className="container">
            <Reveal>
              <span className="eyebrow">Stay informed</span>
              <h2 className="section-title">Latest announcements</h2>
            </Reveal>
            <div className="grid grid-3 mt-24">
              {announcements.map((a, i) => (
                <Reveal key={a.id} delay={i * 90}>
                  <article className="card card-pad" style={{ height: '100%' }}>
                    <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                      <span className="badge badge-brand-soft">{a.category}</span>
                      <span className="muted small">{fmtDate(a.createdAt)}</span>
                    </div>
                    <h3 style={{ fontSize: '1.05rem' }}>{a.title}</h3>
                    <p className="muted small mb-0">
                      {a.body.length > 140 ? `${a.body.slice(0, 140)}…` : a.body}
                    </p>
                  </article>
                </Reveal>
              ))}
            </div>
            <div className="center mt-24">
              <Link to="/announcements" className="btn btn-dark">
                <Megaphone size={16} /> All announcements
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------- CTA */}
      <section className="section-dark section">
        <div className="container center">
          <Reveal>
            <span className="eyebrow" style={{ color: '#7FD1E3' }}>Work with PSE</span>
            <h2 className="section-title">Talk to Pilots Sales Enterprise</h2>
            <p className="section-sub" style={{ margin: '0 auto' }}>
              Questions about a business, a service, delivery, selling or automation? Send us a message
              and the right PSE team will respond.
            </p>
            <div className="hero-actions" style={{ justifyContent: 'center' }}>
              <Link to="/contact" className="btn btn-primary">
                Contact us <ArrowRight size={16} />
              </Link>
              <Link to="/register" className="btn btn-outline">
                Create a customer account
              </Link>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
