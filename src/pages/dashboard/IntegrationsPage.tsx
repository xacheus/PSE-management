import { useState } from 'react';
import {
  CheckCircle2,
  Database,
  ExternalLink,
  Flame,
  KeyRound,
  Loader2,
  LockKeyhole,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { usePSE } from '../../lib/store';
import { firebaseConfig, maskSecret } from '../../lib/firebase';
import { PageHead } from '../../components/ui';

interface PingResult {
  ok: boolean;
  latencyMs: number;
  detail: string;
}

export default function IntegrationsPage() {
  const { mode, projectId, db, pingBackend, seedPortfolio, writeAudit, toast } = usePSE();
  const [ping, setPing] = useState<PingResult | null>(null);
  const [pinging, setPinging] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const isFirebase = mode === 'firebase';
  const consoleBase = projectId
    ? `https://console.firebase.google.com/project/${projectId}`
    : 'https://console.firebase.google.com';

  const runPing = async () => {
    setPinging(true);
    try {
      const result = await pingBackend();
      setPing(result);
      await writeAudit('integration.ping', isFirebase ? `Firestore (${projectId})` : 'Local storage', result.detail);
    } finally {
      setPinging(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await seedPortfolio();
      await writeAudit('business.seed', 'Initial PSE portfolio via Integrations');
      toast('Founding portfolio added to Firestore.');
    } catch {
      toast('Seeding failed — check your Firestore rules are deployed.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const steps = [
    {
      title: 'Create a Firebase project',
      body: 'The PSE Businesses Firebase project (pse-management) has been created and its web config is connected to this site. Enable Google Analytics optionally.',
    },
    {
      title: 'Enable Authentication (Email/Password)',
      body: 'Authentication → Sign-in method → enable “Email/Password”. Every registration through the site automatically receives role "user".',
    },
    {
      title: 'Create Cloud Firestore',
      body: 'Firestore Database → Create database (production mode). Collections are created automatically by the app: businesses, services, transactions, subscriptions, investments, customers, announcements, messages, notifications, auditLogs, users, settings.',
    },
    {
      title: 'Copy the web app config into .env.local',
      body: 'Project settings → “Your apps” → Web app. Copy apiKey, authDomain, projectId, storageBucket, messagingSenderId and appId into .env.local (see .env.example), then restart/redeploy the site.',
    },
    {
      title: 'Deploy the security rules in this repo',
      body: 'Run “firebase deploy --only firestore:rules”. The bundled firestore.rules make portfolio content publicly readable, restrict finance/customer data to admins, and block users from changing their own role.',
    },
    {
      title: 'Deploy the Cloud Functions (recommended)',
      body: 'Run “firebase deploy --only functions” (needs the Blaze plan for callable functions). setUserRole verifies admin rights server-side, guards against self-promotion and syncs the custom claim; onMessageCreated turns contact-form submissions into admin notifications.',
    },
    {
      title: 'Bootstrap the first administrator',
      body: 'Register the owner account on the public site, then in Firestore → users set that document’s role field to "admin" once. From then on, promotions happen securely in User management.',
    },
    {
      title: 'Seed the founding portfolio',
      body: 'In this dashboard (Businesses page or the button below) add Xacheus, SeedwelHub, CMT and AI Secretary to Firestore in one click.',
    },
  ];

  return (
    <>
      <PageHead title="Firebase integrations" sub="Backend status for PSE Businesses. The public website works without Firebase; management data needs it for production.">
        <button type="button" className="btn btn-dark btn-sm" onClick={runPing} disabled={pinging}>
          {pinging ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
          Test connection
        </button>
      </PageHead>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Backend mode</span><span className="kpi-icon"><Flame size={19} /></span></div>
          <span className="kpi-value" style={{ fontSize: '1.15rem', paddingTop: 4 }}>
            {isFirebase ? 'Firebase (live)' : 'Local demo mode'}
          </span>
          <span className="muted small">
            {isFirebase ? 'Auth + Firestore are backing this session.' : 'Add .env.local config to go live.'}
          </span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Firebase project</span><span className="kpi-icon"><Database size={19} /></span></div>
          <span className="kpi-value" style={{ fontSize: '1.15rem', paddingTop: 4, overflowWrap: 'anywhere' }}>
            {projectId || 'Not configured'}
          </span>
          <span className="muted small">{isFirebase ? 'Connected from this build' : 'VITE_FIREBASE_PROJECT_ID is empty'}</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Authentication</span><span className="kpi-icon"><KeyRound size={19} /></span></div>
          <span className="kpi-value" style={{ fontSize: '1.15rem', paddingTop: 4 }}>
            {isFirebase ? 'Firebase Auth' : 'Browser demo auth'}
          </span>
          <span className="muted small">Email &amp; password · role-based</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Database</span><span className="kpi-icon"><PlugZap size={19} /></span></div>
          <span className="kpi-value" style={{ fontSize: '1.15rem', paddingTop: 4 }}>
            {isFirebase ? 'Cloud Firestore' : 'localStorage'}
          </span>
          <span className="muted small">
            {db.businesses.length} businesses · {db.transactions.length} transactions loaded
          </span>
        </div>
      </div>

      {ping && (
        <div className={`alert ${ping.ok ? 'alert-success' : 'alert-error'}`} role="status">
          <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            <strong>{ping.ok ? 'Connection healthy' : 'Connection problem'}</strong> — {ping.detail}
            {ping.latencyMs > 0 ? ` (round trip ${ping.latencyMs} ms)` : ''}
          </span>
        </div>
      )}

      <div className="split-grid">
        <div className="panel" style={{ marginBottom: 0 }}>
          <h2>Configuration in this build</h2>
          <dl className="kv-grid">
            <div>
              <dt>API key</dt>
              <dd><code>{maskSecret(firebaseConfig.apiKey)}</code></dd>
            </div>
            <div>
              <dt>Auth domain</dt>
              <dd style={{ overflowWrap: 'anywhere' }}>{firebaseConfig.authDomain || '— not set —'}</dd>
            </div>
            <div>
              <dt>Project ID</dt>
              <dd>{firebaseConfig.projectId || '— not set —'}</dd>
            </div>
            <div>
              <dt>Storage bucket</dt>
              <dd style={{ overflowWrap: 'anywhere' }}>{firebaseConfig.storageBucket || '— not set —'}</dd>
            </div>
            <div>
              <dt>Messaging sender</dt>
              <dd>{firebaseConfig.messagingSenderId || '— not set —'}</dd>
            </div>
            <div>
              <dt>App ID</dt>
              <dd style={{ overflowWrap: 'anywhere' }}>{maskSecret(firebaseConfig.appId)}</dd>
            </div>
          </dl>
          <p className="muted small" style={{ marginTop: 16, marginBottom: 0 }}>
            Values come from <code>.env.local</code> at build time (see <code>.env.example</code>). They are
            identifiers, not privileged secrets — real protection comes from Firestore Security Rules and
            verified admin roles. Never commit service-account keys to this repository.
          </p>
        </div>

        <div className="panel" style={{ marginBottom: 0 }}>
          <h2>Firebase console</h2>
          <p className="muted">Jump straight into your project:</p>
          <div style={{ display: 'grid', gap: 10 }}>
            <a className="btn btn-outline-dark btn-sm" href={`${consoleBase}/authentication/users`} target="_blank" rel="noreferrer">
              Authentication — users <ExternalLink size={14} />
            </a>
            <a className="btn btn-outline-dark btn-sm" href={`${consoleBase}/firestore/data`} target="_blank" rel="noreferrer">
              Firestore — data &amp; rules <ExternalLink size={14} />
            </a>
            <a className="btn btn-outline-dark btn-sm" href={`${consoleBase}/functions`} target="_blank" rel="noreferrer">
              Cloud Functions <ExternalLink size={14} />
            </a>
            <a className="btn btn-outline-dark btn-sm" href={`${consoleBase}/settings/general`} target="_blank" rel="noreferrer">
              Project settings <ExternalLink size={14} />
            </a>
          </div>

          {isFirebase && db.businesses.length === 0 && (
            <div style={{ marginTop: 18 }}>
              <button type="button" className="btn btn-primary btn-block" onClick={handleSeed} disabled={seeding}>
                <Sparkles size={16} /> {seeding ? 'Adding portfolio…' : 'Add founding portfolio to Firestore'}
              </button>
              <p className="muted small center" style={{ marginTop: 8, marginBottom: 0 }}>
                Xacheus · SeedwelHub · CMT · AI Secretary + starter services &amp; welcome announcement.
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="panel mt-24">
        <h2 style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
          <ShieldCheck size={19} style={{ color: 'var(--brand)' }} /> Going live — step by step
        </h2>
        <p className="muted">
          Until step 4 is complete, this deployment stays in clearly-labelled local demo mode. The full
          guide (including rule behaviour and troubleshooting) is in <code>docs/FIREBASE_SETUP.md</code> in
          the repository.
        </p>
        <ol style={{ display: 'grid', gap: 16, paddingLeft: 20, margin: '18px 0 0' }}>
          {steps.map((s, i) => (
            <li key={s.title}>
              <strong>
                <span className="badge badge-brand" style={{ marginRight: 8 }}>{i + 1}</span>
                {s.title}
              </strong>
              <p className="muted" style={{ margin: '4px 0 0' }}>{s.body}</p>
            </li>
          ))}
        </ol>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 22 }}>
          <span className="badge badge-green"><LockKeyhole size={12} /> Rules block self-promotion</span>
          <span className="badge badge-black">Admin-only finance &amp; customer data</span>
          <span className="badge">Public read: portfolio, services, announcements</span>
          <span className="badge">Contact messages: anyone can send, admins read</span>
        </div>
      </div>
    </>
  );
}
