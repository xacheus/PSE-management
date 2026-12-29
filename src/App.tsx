import { useEffect, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, Info, LockKeyhole, LogOut, X, XCircle } from 'lucide-react';
import { PSEProvider, usePSE } from './lib/store';
import PublicLayout from './components/PublicLayout';
import DashboardLayout from './components/DashboardLayout';
import { Spinner } from './components/ui';

/* Public pages */
import Home from './pages/public/Home';
import About from './pages/public/About';
import Businesses from './pages/public/Businesses';
import BusinessDetail from './pages/public/BusinessDetail';
import Services from './pages/public/Services';
import Announcements from './pages/public/Announcements';
import Contact from './pages/public/Contact';
import Login from './pages/public/Login';
import Register from './pages/public/Register';

/* Dashboard pages */
import Overview from './pages/dashboard/Overview';
import BusinessesPage from './pages/dashboard/BusinessesPage';
import ServicesPage from './pages/dashboard/ServicesPage';
import FinancePage from './pages/dashboard/FinancePage';
import SubscriptionsPage from './pages/dashboard/SubscriptionsPage';
import InvestmentsPage from './pages/dashboard/InvestmentsPage';
import CustomersPage from './pages/dashboard/CustomersPage';
import AnnouncementsPage from './pages/dashboard/AnnouncementsPage';
import UsersPage from './pages/dashboard/UsersPage';
import NotificationsPage from './pages/dashboard/NotificationsPage';
import AuditLogsPage from './pages/dashboard/AuditLogsPage';
import ReportsPage from './pages/dashboard/ReportsPage';
import MonitoringPage from './pages/dashboard/MonitoringPage';
import IntegrationsPage from './pages/dashboard/IntegrationsPage';
import SettingsPage from './pages/dashboard/SettingsPage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);
  return null;
}

function Toasts() {
  const { toasts, dismissToast } = usePSE();
  return (
    <div className="toast-wrap" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          {t.kind === 'success' ? (
            <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 1 }} />
          ) : t.kind === 'error' ? (
            <XCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
          ) : (
            <Info size={18} style={{ flexShrink: 0, marginTop: 1 }} />
          )}
          <span style={{ flex: 1 }}>{t.message}</span>
          <button type="button" onClick={() => dismissToast(t.id)} aria-label="Dismiss notification">
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}

function AdminGuard({ children }: { children: ReactNode }) {
  const { user, authLoading, isAdmin, logout } = usePSE();
  const navigate = useNavigate();

  if (authLoading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;

  if (!isAdmin) {
    return (
      <div className="container">
        <div className="access-denied page-transition">
          <span className="icon-tile red">
            <LockKeyhole size={26} />
          </span>
          <h1>Administrators only</h1>
          <p className="muted">
            You are signed in as <strong>{user.email}</strong> with the standard{' '}
            <strong>user</strong> role. The PSE Businesses management dashboard — finances, customers,
            user roles and settings — is restricted to authorised administrators.
          </p>
          <p className="muted small">
            Accounts can never promote themselves. If you should be an administrator, ask an authorised
            PSE owner to promote your account (User management after promotion).
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 20 }}>
            <Link to="/" className="btn btn-dark">
              Back to website
            </Link>
            <button
              type="button"
              className="btn btn-primary"
              onClick={async () => {
                await logout();
                navigate('/login');
              }}
            >
              <LogOut size={16} /> Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <PSEProvider>
      <ScrollToTop />
      <Toasts />
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Home />} />
          <Route path="about" element={<About />} />
          <Route path="businesses" element={<Businesses />} />
          <Route path="businesses/:slug" element={<BusinessDetail />} />
          <Route path="services" element={<Services />} />
          <Route path="announcements" element={<Announcements />} />
          <Route path="contact" element={<Contact />} />
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />
        </Route>

        <Route
          path="dashboard"
          element={
            <AdminGuard>
              <DashboardLayout />
            </AdminGuard>
          }
        >
          <Route index element={<Overview />} />
          <Route path="businesses" element={<BusinessesPage />} />
          <Route path="services" element={<ServicesPage />} />
          <Route path="finance" element={<FinancePage />} />
          <Route path="subscriptions" element={<SubscriptionsPage />} />
          <Route path="investments" element={<InvestmentsPage />} />
          <Route path="customers" element={<CustomersPage />} />
          <Route path="announcements" element={<AnnouncementsPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="audit-logs" element={<AuditLogsPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="monitoring" element={<MonitoringPage />} />
          <Route path="integrations" element={<IntegrationsPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </PSEProvider>
  );
}
