import { useState } from 'react';
import {
  Bot,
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
} from 'lucide-react';
import { usePSE } from '../../lib/store';
import { firebaseConfig, maskSecret } from '../../lib/firebase';
import { aiSecretaryConfig, getAiSecretaryStatus, isAiSecretaryFirebaseConfigured } from '../../lib/aiSecretary';
import { isAiSecretaryFirebaseReady, getAiSecretaryAnalytics } from '../../lib/aiSecretaryFirebase';
import { PageHead } from '../../components/ui';

interface PingResult {
  ok: boolean;
  latencyMs: number;
  detail: string;
}

export default function IntegrationsPage() {
  const { firebaseConfigured, projectId, db, pingBackend, writeAudit, toast } = usePSE();
  const [ping, setPing] = useState<PingResult | null>(null);
  const [pinging, setPinging] = useState(false);

  const isFirebase = firebaseConfigured;
  const aiSecretaryStatus = getAiSecretaryStatus();
  const consoleBase = projectId
    ? `https://console.firebase.google.com/project/${projectId}`
    : 'https://console.firebase.google.com';

  const runPing = async () => {
    setPinging(true);
    try {
      const result = await pingBackend();
      setPing(result);
      await writeAudit('integration.ping', `Firestore (${projectId})`, result.detail);
    } finally {
      setPinging(false);
    }
  };

  const steps = [
    {
      title: 'Create a Firebase project',
      body: 'Create a Firebase project, then register a web application to obtain its client configuration.',
    },
    {
      title: 'Enable Authentication (Email/Password)',
      body: 'Authentication → Sign-in method → enable “Email/Password”. Every registration through the site automatically receives role "user".',
    },
    {
      title: 'Create Cloud Firestore',
      body: 'Firestore Database → Create database (production mode). Records are stored in these collections: businesses, services, transactions, subscriptions, investments, customers, announcements, messages, notifications, auditLogs, users, settings.',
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
      body: 'Run “firebase deploy --only functions” (requires the Blaze plan). setUserRole enforces role changes server-side and synchronises the admin claim. onMessageCreated creates contact-message notifications. If functions are unavailable, role updates use the Firestore rules-enforced fallback.',
    },
    {
      title: 'Bootstrap the first administrator',
      body: 'Register the owner account on the public site, then in Firestore → users set that document’s role field to "admin" once. From then on, promotions happen securely in User management.',
    },
    {
      title: 'Add your real business records',
      body: 'Use Businesses and Services to add verified business information. Financial and customer records start empty until real activity is entered.',
    },
  ];

  return (
    <>
      <PageHead title="Firebase integrations" sub="Live Firebase configuration and connection checks for PSE Businesses.">
        <button type="button" className="btn btn-dark btn-sm" onClick={runPing} disabled={pinging}>
          {pinging ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
          Test connection
        </button>
      </PageHead>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Backend mode</span><span className="kpi-icon"><Flame size={19} /></span></div>
          <span className="kpi-value" style={{ fontSize: '1.15rem', paddingTop: 4 }}>
            {isFirebase ? 'Firebase configured' : 'Firebase required'}
          </span>
          <span className="muted small">
            {isFirebase ? 'Firebase SDK is initialised in this build.' : 'Sign-in and database operations are disabled.'}
          </span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Firebase project</span><span className="kpi-icon"><Database size={19} /></span></div>
          <span className="kpi-value" style={{ fontSize: '1.15rem', paddingTop: 4, overflowWrap: 'anywhere' }}>
            {projectId || 'Not configured'}
          </span>
          <span className="muted small">{isFirebase ? 'Configured in this build' : 'VITE_FIREBASE_PROJECT_ID is missing'}</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Authentication</span><span className="kpi-icon"><KeyRound size={19} /></span></div>
          <span className="kpi-value" style={{ fontSize: '1.15rem', paddingTop: 4 }}>
            {isFirebase ? 'Firebase Auth' : 'Not available'}
          </span>
          <span className="muted small">Email &amp; password · role-based</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span className="kpi-label">Database</span><span className="kpi-icon"><PlugZap size={19} /></span></div>
          <span className="kpi-value" style={{ fontSize: '1.15rem', paddingTop: 4 }}>
            {isFirebase ? 'Cloud Firestore' : 'Not available'}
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

          <p className="muted small" style={{ marginTop: 18, marginBottom: 0 }}>
            Add real businesses and services from the management dashboard. No sample records are created automatically.
          </p>
        </div>
      </div>

      <div className="panel mt-24">
        <h2 style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
          <Bot size={19} style={{ color: 'var(--brand)' }} /> AI Secretary — environment
        </h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Public client configuration for AI Secretary (Business Communication &amp; Automation) in this
          build. The provider API key is a server-only secret (<code>AI_SECRETARY_API_KEY</code> in{' '}
          <code>functions/.env</code>) and is deliberately never shown here or shipped to the browser.
        </p>
        <dl className="kv-grid" style={{ marginBottom: 16 }}>
          <div>
            <dt>Status</dt>
            <dd>
              {aiSecretaryStatus === 'configured' && <span className="badge badge-green">Configured</span>}
              {aiSecretaryStatus === 'missing-endpoint' && (
                <span className="badge badge-amber">Enabled — endpoint missing</span>
              )}
              {aiSecretaryStatus === 'disabled' && <span className="badge badge-black">Disabled</span>}
            </dd>
          </div>
          <div>
            <dt>Enabled (<code>VITE_AI_SECRETARY_ENABLED</code>)</dt>
            <dd>{aiSecretaryConfig.enabled ? 'true' : 'false'}</dd>
          </div>
          <div>
            <dt>Endpoint (<code>VITE_AI_SECRETARY_ENDPOINT_URL</code>)</dt>
            <dd style={{ overflowWrap: 'anywhere' }}>{aiSecretaryConfig.endpointUrl || '— not set —'}</dd>
          </div>
          <div>
            <dt>Model (<code>VITE_AI_SECRETARY_MODEL</code>)</dt>
            <dd>{aiSecretaryConfig.model || 'Server default (AI_SECRETARY_MODEL)'}</dd>
          </div>
          <div>
            <dt>Firebase project (<code>VITE_AI_SECRETARY_FIREBASE_*</code>)</dt>
            <dd>
              {isAiSecretaryFirebaseConfigured
                ? `${aiSecretaryConfig.firebase.projectId}${aiSecretaryConfig.firebase.dedicated ? ' (dedicated)' : ' (main project fallback)'}`
                : '— not set —'}
            </dd>
          </div>
          <div>
            <dt>Firebase app / Analytics</dt>
            <dd>
              {isAiSecretaryFirebaseReady()
                ? `Initialised${getAiSecretaryAnalytics() ? ' · Analytics on' : ' · Analytics off'}`
                : 'Not initialised'}
            </dd>
          </div>
          <div>
            <dt>API key (masked)</dt>
            <dd>{maskSecret(aiSecretaryConfig.firebase.apiKey)}</dd>
          </div>
        </dl>
        <p className="muted small" style={{ margin: 0 }}>
          Set the three <code>VITE_AI_SECRETARY_*</code> values in <code>.env.local</code> (see{' '}
          <code>.env.example</code>), or in your host&apos;s environment settings, then restart/redeploy —
          Vite embeds them at build time. Server-side provider settings live in{' '}
          <code>functions/.env.example</code>; see <code>docs/AI_SECRETARY_SETUP.md</code>.
        </p>
      </div>

      <div className="panel mt-24">
        <h2 style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
          <ShieldCheck size={19} style={{ color: 'var(--brand)' }} /> Going live — step by step
        </h2>
        <p className="muted">
          Firebase Authentication and Cloud Firestore are required. Missing or invalid configuration
          disables sign-in and database operations; it never creates browser-only accounts or records.
          See <code>docs/FIREBASE_SETUP.md</code> for setup and troubleshooting.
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
