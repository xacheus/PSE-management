import { useState, type FormEvent } from 'react';
import { Download, KeyRound, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { usePSE } from '../../lib/store';
import { downloadJson } from '../../lib/format';
import {
  ConfirmDialog,
  PageHead,
  RoleBadge,
  TextField,
} from '../../components/ui';

const COMMON_CURRENCIES = ['ZMW', 'USD', 'EUR', 'GBP', 'ZAR', 'KES', 'NGN', 'GHS', 'AED'];

export default function SettingsPage() {
  const {
    db,
    user,
    mode,
    updateSettings,
    updateMyProfile,
    changeMyPassword,
    writeAudit,
    resetLocalDemoData,
    toast,
  } = usePSE();

  const [platform, setPlatform] = useState({ ...db.settings });
  const [savingPlatform, setSavingPlatform] = useState(false);

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [confirmReset, setConfirmReset] = useState(false);

  const savePlatform = async (ev: FormEvent) => {
    ev.preventDefault();
    setSavingPlatform(true);
    try {
      await updateSettings({
        platformName: platform.platformName.trim() || 'PSE Businesses',
        tagline: platform.tagline.trim(),
        supportEmail: platform.supportEmail.trim(),
        currency: (platform.currency.trim().toUpperCase() || 'ZMW').slice(0, 3),
      });
      await writeAudit('settings.update', 'Platform settings');
      toast('Platform settings saved.');
    } catch {
      toast('Could not save settings.', 'error');
    } finally {
      setSavingPlatform(false);
    }
  };

  const saveProfile = async (ev: FormEvent) => {
    ev.preventDefault();
    setSavingProfile(true);
    try {
      await updateMyProfile(displayName.trim());
      await writeAudit('profile.update', user?.email || '');
      toast('Profile updated.');
    } catch {
      toast('Could not update your profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async (ev: FormEvent) => {
    ev.preventDefault();
    if (newPassword.length < 6) {
      toast('Password must be at least 6 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast('Passwords do not match.', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      await changeMyPassword(newPassword);
      await writeAudit('profile.password_change', user?.email || '');
      setNewPassword('');
      setConfirmPassword('');
      toast('Password changed.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not change password.', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const exportBackup = async () => {
    downloadJson(`pse-backup-${new Date().toISOString().slice(0, 10)}.json`, {
      exportedAt: new Date().toISOString(),
      exportedBy: user?.email,
      data: db,
    });
    await writeAudit('settings.backup_export', 'Full JSON backup');
    toast('Backup downloaded.');
  };

  return (
    <>
      <PageHead title="Settings" sub="Platform-wide settings, your administrator profile and data controls." />

      <div className="split-grid">
        <div>
          <form className="panel" onSubmit={savePlatform}>
            <h2>Platform settings</h2>
            <p className="muted small">
              These values appear across the public website (footer, contact page) and in financial formatting.
            </p>
            <TextField
              label="Platform name"
              value={platform.platformName}
              onChange={(e) => setPlatform((p) => ({ ...p, platformName: e.target.value }))}
              hint="officially PSE Businesses"
            />
            <TextField
              label="Full company name / tagline"
              value={platform.tagline}
              onChange={(e) => setPlatform((p) => ({ ...p, tagline: e.target.value }))}
              placeholder="Pilots Sales Enterprise"
            />
            <div className="form-grid">
              <TextField
                label="Support email"
                type="email"
                value={platform.supportEmail}
                onChange={(e) => setPlatform((p) => ({ ...p, supportEmail: e.target.value }))}
              />
              <div className="field">
                <label htmlFor="set-currency">Reporting currency</label>
                <input
                  id="set-currency"
                  className="input"
                  value={platform.currency}
                  onChange={(e) => setPlatform((p) => ({ ...p, currency: e.target.value.toUpperCase() }))}
                  list="currencies"
                  maxLength={3}
                />
                <datalist id="currencies">
                  {COMMON_CURRENCIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                <span className="hint">ISO code, e.g. ZMW — changes money formatting everywhere</span>
              </div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={savingPlatform}>
              {savingPlatform ? 'Saving…' : 'Save platform settings'}
            </button>
          </form>

          <div className="panel" style={{ marginBottom: 0 }}>
            <h2 style={{ color: '#8f1d1d' }}>Data controls</h2>
            <p className="muted small">
              Export a complete JSON backup of PSE Businesses data (all collections) at any time. In Firebase
              mode this is a convenience copy — Firestore remains the source of truth.
            </p>
            <div className="toolbar-group">
              <button type="button" className="btn btn-dark btn-sm" onClick={exportBackup}>
                <Download size={15} /> Download full backup (JSON)
              </button>
              {mode === 'local' && (
                <button
                  type="button"
                  className="btn btn-outline-dark btn-sm"
                  style={{ borderColor: '#D62828', color: '#D62828' }}
                  onClick={() => setConfirmReset(true)}
                >
                  <Trash2 size={15} /> Reset local demo data
                </button>
              )}
            </div>
            {mode === 'firebase' ? (
              <p className="muted small" style={{ marginTop: 12, marginBottom: 0 }}>
                <ShieldCheck size={14} style={{ verticalAlign: '-2px' }} /> Production data lives in Cloud
                Firestore and cannot be wiped from this screen — use the Firebase console retention tools if
                ever required.
              </p>
            ) : (
              <p className="muted small" style={{ marginTop: 12, marginBottom: 0 }}>
                Local demo mode only: resetting restores the founding portfolio and the demo admin account,
                and removes everything you added in this browser.
              </p>
            )}
          </div>
        </div>

        <div>
          <form className="panel" onSubmit={saveProfile}>
            <h2 style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
              <UserRound size={19} style={{ color: 'var(--brand)' }} /> My administrator profile
            </h2>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
              <span className="muted small">Signed in as</span>
              <strong>{user?.email}</strong>
              {user && <RoleBadge role={user.role} />}
            </div>
            <TextField
              label="Display name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
              autoComplete="name"
            />
            <button type="submit" className="btn btn-dark" disabled={savingProfile}>
              {savingProfile ? 'Saving…' : 'Update profile'}
            </button>
          </form>

          <form className="panel" onSubmit={savePassword} style={{ marginBottom: 0 }}>
            <h2 style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
              <KeyRound size={19} style={{ color: 'var(--brand)' }} /> Change password
            </h2>
            <TextField
              label="New password"
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              placeholder="At least 6 characters"
            />
            <TextField
              label="Confirm new password"
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
            />
            <button type="submit" className="btn btn-primary" disabled={savingPassword}>
              {savingPassword ? 'Changing…' : 'Change password'}
            </button>
            {mode === 'firebase' && (
              <p className="muted small" style={{ marginTop: 12, marginBottom: 0 }}>
                For security, Firebase may ask you to sign out and back in before a password change if your
                session is older than a few minutes.
              </p>
            )}
          </form>
        </div>
      </div>

      <ConfirmDialog
        open={confirmReset}
        title="Reset local demo data?"
        message="This permanently deletes everything stored in this browser for PSE Businesses and restores the founding portfolio plus the demo admin account. This cannot be undone."
        confirmLabel="Reset demo data"
        danger
        busy={false}
        onConfirm={() => {
          setConfirmReset(false);
          resetLocalDemoData();
        }}
        onCancel={() => setConfirmReset(false)}
      />
    </>
  );
}
