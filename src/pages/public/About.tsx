import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Eye,
  Layers,
  LockKeyhole,
  ShieldCheck,
  Sprout,
  Users,
} from 'lucide-react';
import { usePSE } from '../../lib/store';
import { Reveal, SafeImg } from '../../components/ui';

const VALUES = [
  {
    icon: <Building2 size={24} />,
    title: 'Independent brands',
    text: 'Each PSE business keeps its own name, product and audience. Xacheus is a social platform, SeedwelHub a marketplace, CMT a delivery company and AI Secretary an automation service, all connected, never confused with one another.',
  },
  {
    icon: <ShieldCheck size={24} />,
    title: 'Protected administration',
    text: 'Public information is open for everyone to read. Management (finance, customers, users and settings) sits behind verified administrator accounts with role-based access controls.',
  },
  {
    icon: <Eye size={24} />,
    title: 'Honest numbers',
    text: 'PSE Businesses reports only real recorded figures. Empty dashboards stay empty until genuine transactions, subscriptions and investments are entered. Long-term trust beats invented statistics.',
  },
  {
    icon: <Sprout size={24} />,
    title: 'Built to grow',
    text: 'The portfolio is designed to expand. New businesses, services and announcements can be added by administrators without rebuilding the platform.',
  },
];

export default function About() {
  const { db } = usePSE();
  const businesses = [...db.businesses].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="page-hero-inner">
            <span className="eyebrow" style={{ color: '#7FD1E3' }}>About us</span>
            <h1>Pilots Sales Enterprise</h1>
            <p>
              PSE Businesses is the official headquarters platform of Pilots Sales Enterprise, the
              company behind Xacheus, SeedwelHub, CMT and AI Secretary.
            </p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container two-col">
          <Reveal>
            <SafeImg
              src="/images/seedwelhub.webp"
              alt="A PSE entrepreneur running an online business"
              className="about-img"
            />
          </Reveal>
          <Reveal delay={120}>
            <span className="eyebrow">Our story</span>
            <h2 className="section-title">Many businesses. One enterprise.</h2>
            <p className="muted">
              Pilots Sales Enterprise was founded on a simple idea: great online businesses need a
              strong company behind them. As our products grew (a social network, a marketplace, a transportation
              and delivery operation, and an AI communication service), we needed one
              place to run them all well.
            </p>
            <p className="muted">
              PSE Businesses is that place. It is where the portfolio is presented to the public, where
              announcements are published, and where authorised administrators manage businesses,
              services, customers, subscriptions, investments and finances through a secure dashboard.
              The same dashboard monitors the live performance of every business we operate.
            </p>
            <p className="muted">
              Customers always interact with the individual business they chose. Behind the scenes,
              PSE standards for security, record-keeping and service apply across everything we run.
            </p>
            <div className="hero-actions" style={{ marginTop: 8 }}>
              <Link to="/businesses" className="btn btn-primary">
                Meet our businesses <ArrowRight size={16} />
              </Link>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="section section-grey" style={{ paddingTop: 64, paddingBottom: 64 }}>
        <div className="container">
          <Reveal>
            <div className="center">
              <span className="eyebrow">What we stand for</span>
              <h2 className="section-title">The PSE way</h2>
            </div>
          </Reveal>
          <div className="grid grid-2 mt-32">
            {VALUES.map((v, i) => (
              <Reveal key={v.title} delay={(i % 2) * 90}>
                <div className="card card-pad" style={{ height: '100%', display: 'flex', gap: 18 }}>
                  <span className="icon-tile" style={{ margin: 0, flexShrink: 0 }}>{v.icon}</span>
                  <div>
                    <h3 style={{ fontSize: '1.1rem' }}>{v.title}</h3>
                    <p className="muted mb-0">{v.text}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <Reveal>
            <span className="eyebrow">The portfolio today</span>
            <h2 className="section-title">Businesses under the PSE roof</h2>
          </Reveal>
          <div className="grid grid-4 mt-24">
            {businesses.map((b, i) => (
              <Reveal key={b.id} delay={i * 80}>
                <Link to={`/businesses/${b.slug}`} style={{ textDecoration: 'none' }}>
                  <article className="card biz-card" style={{ height: '100%' }}>
                    <SafeImg src={b.image} alt={b.name} className="biz-card-img" />
                    <div className="biz-card-body">
                      <span className="badge badge-black" style={{ alignSelf: 'flex-start' }}>{b.sector}</span>
                      <h3>{b.name}</h3>
                      <p className="mb-0">{b.tagline}</p>
                    </div>
                  </article>
                </Link>
              </Reveal>
            ))}
          </div>
          {businesses.length === 0 && <p className="muted mt-24">Portfolio details are being prepared.</p>}
        </div>
      </section>

      <section className="section-dark section" style={{ paddingTop: 64, paddingBottom: 64 }}>
        <div className="container">
          <div className="two-col">
            <Reveal>
              <span className="icon-tile brand" style={{ width: 58, height: 58 }}>
                <LockKeyhole size={27} />
              </span>
              <h2 className="section-title">Security &amp; access, explained</h2>
              <p style={{ color: '#c9c9c9' }}>
                Anyone can browse PSE Businesses and optionally register a customer account. Registration
                always creates a standard <strong style={{ color: '#fff' }}>user</strong> account, never an
                administrator. Access to the management dashboard is granted only when an authorised owner
                promotes a user, and that change is verified and enforced by the platform's security layer,
                so no one can promote themselves.
              </p>
              <Link to="/contact" className="btn btn-primary">
                Talk to the PSE team <ArrowRight size={16} />
              </Link>
            </Reveal>
            <Reveal delay={120}>
              <div className="card card-pad" style={{ background: '#222', borderColor: '#333' }}>
                <h3 style={{ color: '#fff', display: 'flex', gap: 10, alignItems: 'center' }}>
                  <Users size={20} style={{ color: '#7FD1E3' }} /> Access at a glance
                </h3>
                <ul className="list-plain" style={{ color: '#d8d8d8' }}>
                  <li style={{ borderColor: '#333' }}>
                    <span>Public visitors</span>
                    <span className="badge badge-black" style={{ background: '#333' }}>Browse &amp; contact</span>
                  </li>
                  <li style={{ borderColor: '#333' }}>
                    <span>Registered customers</span>
                    <span className="badge">Role: user</span>
                  </li>
                  <li style={{ borderColor: '#333' }}>
                    <span>Authorised administrators</span>
                    <span className="badge badge-brand">Role: admin</span>
                  </li>
                  <li style={{ borderColor: '#333' }}>
                    <span>Self-promotion</span>
                    <span className="badge badge-red-soft">Blocked by rules</span>
                  </li>
                </ul>
                <p className="small" style={{ color: '#9a9a9a', marginTop: 14, marginBottom: 0 }}>
                  <Layers size={14} style={{ verticalAlign: '-2px' }} /> Each business application stays
                  independent and connects through secure integrations.
                </p>
              </div>
            </Reveal>
          </div>
        </div>
      </section>
    </>
  );
}
