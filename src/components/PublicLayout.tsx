import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { ArrowRight, LayoutDashboard, LogOut, Menu, X } from 'lucide-react';
import { usePSE } from '../lib/store';

const NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/about', label: 'About' },
  { to: '/businesses', label: 'Our Businesses' },
  { to: '/services', label: 'Services' },
  { to: '/announcements', label: 'Announcements' },
  { to: '/contact', label: 'Contact' },
];

export function Brand({ dark = false }: { dark?: boolean }) {
  return (
    <span className="brand-lockup" aria-label="PSE Businesses">
      <img src="/images/logo-transparent.webp" alt="" width={42} height={42} decoding="async" className="brand-logo" />
      <span className="brand-mark">
        <span className="pse" style={dark ? { color: '#171717' } : undefined}>
          PSE<span> Businesses</span>
        </span>
        <span className="sub" style={dark ? { color: '#777' } : undefined}>
          Pilots Sales Enterprise
        </span>
      </span>
    </span>
  );
}

export default function PublicLayout() {
  const { db, user, isAdmin, logout, toast } = usePSE();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();
  const year = new Date().getFullYear();
  const businesses = [...db.businesses].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const publishedCount = db.announcements.filter((a) => a.published).length;

  const handleLogout = async () => {
    await logout();
    toast('You have been signed out.', 'info');
    navigate('/');
  };

  return (
    <>
      <header className="site-header">
        <div className="container nav-inner">
          <Link to="/" className="brand" aria-label="PSE Businesses, home">
            <Brand />
          </Link>

          <nav className="nav-links" aria-label="Main navigation">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                {item.label}
                {item.to === '/announcements' && publishedCount > 0 ? (
                  <span
                    style={{
                      marginLeft: 6,
                      background: '#fff',
                      color: 'var(--brand)',
                      borderRadius: 999,
                      padding: '0 7px',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                    }}
                  >
                    {publishedCount}
                  </span>
                ) : null}
              </NavLink>
            ))}

            {user ? (
              <>
                {isAdmin && (
                  <Link to="/dashboard" className="btn btn-primary btn-sm nav-cta">
                    <LayoutDashboard size={16} /> Dashboard
                  </Link>
                )}
                <button type="button" className="btn btn-outline btn-sm nav-cta" onClick={handleLogout}>
                  <LogOut size={16} /> Sign out
                </button>
              </>
            ) : (
              <Link to="/login" className="btn btn-primary btn-sm nav-cta">
                Sign in <ArrowRight size={16} />
              </Link>
            )}
          </nav>

          <button
            type="button"
            className="burger"
            aria-label="Toggle menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>

        <nav className={`mobile-nav ${menuOpen ? 'open' : ''}`} aria-label="Mobile navigation">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              onClick={() => setMenuOpen(false)}
            >
              {item.label}
            </NavLink>
          ))}
          {user ? (
            <>
              {isAdmin && (
                <Link to="/dashboard" className="nav-link" onClick={() => setMenuOpen(false)}>
                  Management dashboard
                </Link>
              )}
              <button
                type="button"
                className="nav-link"
                style={{ textAlign: 'left', background: 'none', border: 'none', cursor: 'pointer' }}
                onClick={() => {
                  setMenuOpen(false);
                  void handleLogout();
                }}
              >
                Sign out ({user.email})
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className="nav-link" onClick={() => setMenuOpen(false)}>
                Sign in
              </NavLink>
              <NavLink to="/register" className="nav-link" onClick={() => setMenuOpen(false)}>
                Create account
              </NavLink>
            </>
          )}
        </nav>
      </header>

      <main>
        <Outlet />
      </main>

      <footer className="site-footer">
        <div className="container">
          <div className="footer-grid">
            <div>
              <Brand />
              <p style={{ marginTop: 16, maxWidth: 340 }}>
                Pilots Sales Enterprise, one headquarters for our social, marketplace, logistics and
                AI automation businesses.
              </p>
            </div>
            <div>
              <h4>Explore</h4>
              <ul className="footer-links">
                <li><Link to="/about">About PSE Businesses</Link></li>
                <li><Link to="/services">Services</Link></li>
                <li><Link to="/announcements">Announcements</Link></li>
                <li><Link to="/contact">Contact us</Link></li>
              </ul>
            </div>
            <div>
              <h4>Our businesses</h4>
              <ul className="footer-links">
                {businesses.slice(0, 6).map((b) => (
                  <li key={b.id}>
                    <Link to={`/businesses/${b.slug}`}>{b.name}</Link>
                  </li>
                ))}
                {businesses.length === 0 && <li>Portfolio loading…</li>}
              </ul>
            </div>
            <div>
              <h4>Accounts</h4>
              <ul className="footer-links">
                <li><Link to="/login">Sign in</Link></li>
                <li><Link to="/register">Create an account</Link></li>
                {isAdmin && <li><Link to="/dashboard">Management dashboard</Link></li>}
                <li><Link to="/contact">Support: {db.settings.supportEmail}</Link></li>
              </ul>
            </div>
          </div>
          <div className="footer-bottom">
            <span>
              © {year} PSE Businesses · Pilots Sales Enterprise. All rights reserved.
            </span>
            <span>Official branding and logo arriving in a later phase.</span>
          </div>
        </div>
      </footer>
    </>
  );
}
