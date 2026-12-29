import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, LockKeyhole, LogIn } from 'lucide-react';
import { DEMO_ADMIN, usePSE } from '../../lib/store';
import { TextField } from '../../components/ui';

export default function Login() {
  const { login, mode, toast } = usePSE();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    setError('');
    setBusy(true);
    try {
      const profile = await login(email, password);
      if (profile.role === 'admin') {
        toast(`Welcome back, ${profile.displayName}.`);
        navigate('/dashboard', { replace: true });
      } else {
        toast(`Welcome, ${profile.displayName}. The management dashboard is restricted to administrators.`, 'info');
        navigate('/', { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const fillDemo = () => {
    setEmail(DEMO_ADMIN.email);
    setPassword(DEMO_ADMIN.password);
    setError('');
  };

  return (
    <div className="auth-shell">
      <div className="auth-card page-transition">
        <span className="icon-tile red" style={{ marginBottom: 18 }}>
          <LockKeyhole size={24} />
        </span>
        <h1>Sign in to PSE Businesses</h1>
        <p className="muted mb-24">
          Customers sign in here for their account. Authorised administrators use the same sign-in to reach
          the management dashboard.
        </p>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <TextField
            label="Email address"
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
          />
          <div className="field">
            <label htmlFor="login-password">Password</label>
            <div style={{ position: 'relative' }}>
              <input
                id="login-password"
                className="input"
                required
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password"
                autoComplete="current-password"
                style={{ paddingRight: 46 }}
              />
              <button
                type="button"
                className="icon-btn"
                style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', border: 'none' }}
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? 'Hide password' : 'Show password'}
              >
                {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            <LogIn size={17} /> {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p className="center muted small mt-16">
          New to PSE Businesses? <Link to="/register">Create a customer account</Link>
        </p>

        {mode === 'local' && (
          <div className="demo-box" role="status">
            <strong style={{ display: 'flex', gap: 7, alignItems: 'center', marginBottom: 6 }}>
              <KeyRound size={15} /> Local demo mode — try the dashboard
            </strong>
            <div>
              Admin email: <code>{DEMO_ADMIN.email}</code>
              <br />
              Password: <code>{DEMO_ADMIN.password}</code>
            </div>
            <button type="button" className="btn btn-dark btn-sm mt-16" onClick={fillDemo}>
              Fill in demo admin details
            </button>
            <p style={{ margin: '10px 0 0' }}>
              This shortcut only exists while Firebase is not connected. In production, accounts are real
              Firebase users and only an owner-promoted admin can sign in here successfully.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
