import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, ShieldCheck, UserPlus } from 'lucide-react';
import { usePSE } from '../../lib/store';
import { TextField } from '../../components/ui';
import FirebaseRequired from '../../components/FirebaseRequired';

export default function Register() {
  const { register, firebaseConfigured } = usePSE();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [doneName, setDoneName] = useState('');

  if (!firebaseConfigured) return <FirebaseRequired />;

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    setError('');
    if (form.password.length < 6) {
      setError('Please choose a password of at least 6 characters.');
      return;
    }
    if (form.password !== form.confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const profile = await register(form.name, form.email, form.password);
      setDoneName(profile.displayName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (doneName) {
    return (
      <div className="auth-shell">
        <div className="auth-card page-transition" style={{ textAlign: 'center' }}>
          <span className="icon-tile brand" style={{ margin: '0 auto 18px' }}>
            <CheckCircle2 size={26} />
          </span>
          <h1>Account created</h1>
          <p className="muted">
            Welcome to PSE Businesses, <strong>{doneName}</strong>. Your account has been created with the
            standard <strong>user</strong> role.
          </p>
          <div className="alert alert-info" style={{ textAlign: 'left' }}>
            <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              Customer accounts can browse the public platform. The private management dashboard is
              restricted to authorised PSE administrators.
            </span>
          </div>
          <button type="button" className="btn btn-primary btn-block" onClick={() => navigate('/')}>
            Continue to the website
          </button>
          <p className="muted small mt-16 mb-0">
            Already exploring? <Link to="/businesses">Meet our businesses</Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-shell">
      <div className="auth-card page-transition">
        <img src="/images/logo.webp" alt="PSE Businesses logo" width={72} height={72} decoding="async" className="auth-logo" />
        <h1>Create your account</h1>
        <p className="muted mb-24">
          Register once for PSE Businesses. New accounts always start with the standard user role.
        </p>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <TextField
            label="Full name"
            required
            value={form.name}
            onChange={set('name')}
            placeholder="Your name"
            autoComplete="name"
          />
          <TextField
            label="Email address"
            required
            type="email"
            value={form.email}
            onChange={set('email')}
            placeholder="you@example.com"
            autoComplete="email"
          />
          <div className="field">
            <label htmlFor="reg-password">Password</label>
            <div style={{ position: 'relative' }}>
              <input
                id="reg-password"
                className="input"
                required
                type={showPw ? 'text' : 'password'}
                value={form.password}
                onChange={set('password')}
                placeholder="At least 6 characters"
                autoComplete="new-password"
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
          <TextField
            label="Confirm password"
            required
            type={showPw ? 'text' : 'password'}
            value={form.confirm}
            onChange={set('confirm')}
            placeholder="Repeat your password"
            autoComplete="new-password"
          />
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            <UserPlus size={17} /> {busy ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <p className="center muted small mt-16">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
