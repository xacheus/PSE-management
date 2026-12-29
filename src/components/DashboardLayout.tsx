import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  Building2,
  ChevronRight,
  Database,
  FileBarChart2,
  Globe,
  HandCoins,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Repeat,
  ScrollText,
  Settings as SettingsIcon,
  ShieldCheck,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { usePSE } from '../lib/store';
import { initials } from '../lib/format';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  end?: boolean;
  badge?: number;
}

export default function DashboardLayout() {
  const { user, logout, db, mode, firebaseConfigured, toast } = usePSE();
  const [sideOpen, setSideOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setSideOpen(false);
  }, [location.pathname]);

  const unread = db.notifications.filter((n) => !n.read).length;
  const unreadMessages = db.messages.filter((m) => !m.read).length;

  const sections: Array<{ label?: string; items: NavItem[] }> = useMemo(
    () => [
      {
        items: [
          { to: '/dashboard', label: 'Executive overview', icon: <LayoutDashboard size={18} />, end: true },
        ],
      },
      {
        label: 'Manage',
        items: [
          { to: '/dashboard/businesses', label: 'Businesses', icon: <Building2 size={18} /> },
          { to: '/dashboard/services', label: 'Services', icon: <Wrench size={18} /> },
          {
            to: '/dashboard/customers',
            label: 'Customers & messages',
            icon: <Users size={18} />,
            badge: unreadMessages || undefined,
          },
          { to: '/dashboard/announcements', label: 'Announcements', icon: <Megaphone size={18} /> },
        ],
      },
      {
        label: 'Finance',
        items: [
          { to: '/dashboard/finance', label: 'Revenue, expenses & transactions', icon: <Wallet size={18} /> },
          { to: '/dashboard/subscriptions', label: 'Subscriptions', icon: <Repeat size={18} /> },
          { to: '/dashboard/investments', label: 'Investments', icon: <HandCoins size={18} /> },
          { to: '/dashboard/reports', label: 'Reports', icon: <FileBarChart2 size={18} /> },
        ],
      },
      {
        label: 'System',
        items: [
          { to: '/dashboard/users', label: 'User management', icon: <ShieldCheck size={18} /> },
          {
            to: '/dashboard/notifications',
            label: 'Notifications',
            icon: <Bell size={18} />,
            badge: unread || undefined,
          },
          { to: '/dashboard/audit-logs', label: 'Audit logs', icon: <ScrollText size={18} /> },
          { to: '/dashboard/monitoring', label: 'System monitoring', icon: <Activity size={18} /> },
          { to: '/dashboard/integrations', label: 'Firebase integrations', icon: <Database size={18} /> },
          { to: '/dashboard/settings', label: 'Settings', icon: <SettingsIcon size={18} /> },
        ],
      },
    ],
    [unread, unreadMessages],
  );

  const allItems = sections.flatMap((s) => s.items);
  const current =
    [...allItems].sort((a, b) => b.to.length - a.to.length).find((i) =>
      i.end ? location.pathname === i.to : location.pathname.startsWith(i.to),
    )?.label ?? 'Dashboard';

  const handleLogout = async () => {
    await logout();
    toast('You have been signed out.', 'info');
    navigate('/login');
  };

  return (
    <div className="dash-shell">
      {sideOpen && <div className="side-scrim" onClick={() => setSideOpen(false)} aria-hidden="true" />}

      <aside className={`sidebar ${sideOpen ? 'open' : ''}`} aria-label="Dashboard navigation">
        <div className="sidebar-brand">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
              <img src="/images/logo-transparent.png" alt="" className="brand-logo sm" />
              <div>
                <div className="pse">
                  PSE<span> Businesses</span>
                </div>
                <div className="sub">Pilots Sales Enterprise</div>
              </div>
            </div>
            <button
              type="button"
              className="icon-btn burger-dark"
              style={{ background: 'transparent', borderColor: 'rgba(255,255,255,.3)', color: '#fff' }}
              onClick={() => setSideOpen(false)}
              aria-label="Close menu"
            >
              <X size={18} />
            </button>
          </div>
          <div style={{ marginTop: 12 }}>
            <span
              className="badge"
              style={
                mode === 'firebase'
                  ? { background: 'rgba(47,191,113,.18)', color: '#7fe0ab' }
                  : { background: 'rgba(227,179,65,.18)', color: '#ffd95e' }
              }
            >
              {mode === 'firebase' ? 'Firebase connected' : 'Local demo mode'}
            </span>
          </div>
        </div>

        <nav className="side-nav">
          {sections.map((section, si) => (
            <div key={si}>
              {section.label && <div className="side-label">{section.label}</div>}
              {section.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge ? <span className="count-pill">{item.badge}</span> : null}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="side-user">
            <span className="avatar">{initials(user?.displayName || user?.email || '?')}</span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ color: '#fff', fontWeight: 600, fontSize: '0.9rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user?.displayName || 'Administrator'}
              </div>
              <div style={{ fontSize: '0.78rem', color: '#9a9a9a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user?.email}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <Link to="/" className="btn btn-outline btn-sm" style={{ flex: 1 }}>
              <Globe size={15} /> Website
            </Link>
            <button type="button" className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={handleLogout}>
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </div>
      </aside>

      <div className="dash-main">
        <div className="dash-topbar">
          <button
            type="button"
            className="burger-dark"
            onClick={() => setSideOpen(true)}
            aria-label="Open menu"
          >
            <Menu size={20} />
          </button>
          <span className="topbar-title">{current}</span>
          <span className="muted small" style={{ display: 'none' }}>
            <ChevronRight size={14} />
          </span>
          <div className="spacer" />
          <span className={`badge ${mode === 'firebase' ? 'badge-green' : 'badge-amber'}`}>
            {mode === 'firebase' ? 'Firebase · Cloud Firestore' : 'Browser storage · demo'}
          </span>
          <Link to="/dashboard/notifications" className="icon-btn" aria-label="Notifications">
            <Bell size={18} />
            {unread > 0 && (
              <span
                style={{
                  position: 'absolute',
                  marginLeft: 22,
                  marginTop: -22,
                  background: 'var(--brand)',
                  color: '#fff',
                  borderRadius: 999,
                  fontSize: '0.65rem',
                  fontWeight: 800,
                  padding: '1px 6px',
                }}
              >
                {unread}
              </span>
            )}
          </Link>
          <Link to="/" className="btn btn-dark btn-sm" style={{ display: 'inline-flex' }}>
            <Globe size={15} /> <span className="hide-mobile">View website</span>
          </Link>
        </div>

        {mode === 'local' && (
          <div className="mode-banner" role="status">
            <ShieldCheck size={17} style={{ flexShrink: 0 }} />
            <span>
              <strong>Local demo mode:</strong> Firebase is not connected yet, so data is stored only in
              this browser. Add your Firebase config from <code>.env.local</code> to go live — see
              Firebase integrations. <Link to="/dashboard/integrations" style={{ color: '#ffd95e', fontWeight: 700 }}>How to connect</Link>
            </span>
          </div>
        )}

        <div className="dash-content page-transition" key={location.pathname}>
          <Outlet />
        </div>
      </div>
      {!firebaseConfigured && <span hidden id="pse-mode-marker" />}
    </div>
  );
}
