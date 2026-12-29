import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, Info, LockKeyhole, LogOut, X, XCircle } from 'lucide-react';
import { PSEProvider, usePSE } from './lib/store';
import FirebaseRequired from './components/FirebaseRequired';
import PublicLayout from './components/PublicLayout';
const DashboardLayout = lazy(() => import('./components/DashboardLayout'));
import { Spinner } from './components/ui';

/* Public pages, Home stays eager (landing route); the rest load on demand */
import Home from './pages/public/Home';
const About = lazy(() => import('./pages/public/About'));
const Businesses = lazy(() => import('./pages/public/Businesses'));
const BusinessDetail = lazy(() => import('./pages/public/BusinessDetail'));
const Services = lazy(() => import('./pages/public/Services'));
const Announcements = lazy(() => import('./pages/public/Announcements'));
const Contact = lazy(() => import('./pages/public/Contact'));
const Login = lazy(() => import('./pages/public/Login'));
const Register = lazy(() => import('./pages/public/Register'));

/* Dashboard pages, lazy, so Recharts + admin code never blocks first load */
const Overview = lazy(() => import('./pages/dashboard/Overview'));
const BusinessesPage = lazy(() => import('./pages/dashboard/BusinessesPage'));
const BusinessMonitorPage = lazy(() => import('./pages/dashboard/BusinessMonitorPage'));
const GroupFinancePage = lazy(() => import('./pages/dashboard/GroupFinancePage'));
const ServicesPage = lazy(() => import('./pages/dashboard/ServicesPage'));
const FinancePage = lazy(() => import('./pages/dashboard/FinancePage'));
const SubscriptionsPage = lazy(() => import('./pages/dashboard/SubscriptionsPage'));
const InvestmentsPage = lazy(() => import('./pages/dashboard/InvestmentsPage'));
const CustomersPage = lazy(() => import('./pages/dashboard/CustomersPage'));
const AnnouncementsPage = lazy(() => import('./pages/dashboard/AnnouncementsPage'));
const UsersPage = lazy(() => import('./pages/dashboard/UsersPage'));
const NotificationsPage = lazy(() => import('./pages/dashboard/NotificationsPage'));
const AuditLogsPage = lazy(() => import('./pages/dashboard/AuditLogsPage'));
const ReportsPage = lazy(() => import('./pages/dashboard/ReportsPage'));
const MonitoringPage = lazy(() => import('./pages/dashboard/MonitoringPage'));
const IntegrationsPage = lazy(() => import('./pages/dashboard/IntegrationsPage'));
const SettingsPage = lazy(() => import('./pages/dashboard/SettingsPage'));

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
  const { user, authLoading, isAdmin, firebaseConfigured, logout } = usePSE();
  const navigate = useNavigate();

  if (authLoading) return <Spinner />;
  if (!firebaseConfigured) return <FirebaseRequired />;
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
            <strong>user</strong> role. The PSE Businesses management dashboard, finances, customers,
            user roles and settings, is restricted to authorised administrators.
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
      <Suspense fallback={<div className="container"><Spinner /></div>}>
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
          <Route path="businesses/:slug" element={<BusinessMonitorPage />} />
          <Route path="services" element={<ServicesPage />} />
          <Route path="finance" element={<FinancePage />} />
          <Route path="group-finance" element={<GroupFinancePage />} />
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
      </Suspense>
    </PSEProvider>
  );
}
