import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock3, Mail, MessageSquareText, Send } from 'lucide-react';
import { usePSE } from '../../lib/store';
import { Reveal, SelectField, TextAreaField, TextField } from '../../components/ui';

export default function Contact() {
  const { db, submitContactMessage } = usePSE();
  const [form, setForm] = useState({ name: '', email: '', subject: 'General enquiry', body: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const businesses = [...db.businesses].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    setError('');
    setBusy(true);
    try {
      await submitContactMessage(form);
      setSent(true);
      setForm({ name: '', email: '', subject: 'General enquiry', body: '' });
    } catch {
      setError('Sorry — your message could not be sent right now. Please try again, or email us directly.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="page-hero-inner">
            <span className="eyebrow" style={{ color: '#7FD1E3' }}>Contact</span>
            <h1>Talk to PSE Businesses</h1>
            <p>Questions about Xacheus, SeedwelHub, CMT delivery or AI Secretary? Send a message and we will route it to the right team.</p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container two-col" style={{ alignItems: 'start' }}>
          <Reveal>
            <div className="contact-card">
              <span className="icon-tile brand" style={{ margin: 0 }}><Mail size={22} /></span>
              <div>
                <h3 style={{ fontSize: '1.02rem' }}>Email us</h3>
                <p className="muted mb-0">
                  <a href={`mailto:${db.settings.supportEmail}`}>{db.settings.supportEmail}</a>
                </p>
              </div>
            </div>
            <div className="contact-card">
              <span className="icon-tile" style={{ margin: 0 }}><Clock3 size={22} /></span>
              <div>
                <h3 style={{ fontSize: '1.02rem' }}>Response time</h3>
                <p className="muted mb-0">We aim to reply to every message within one business day.</p>
              </div>
            </div>
            <div className="contact-card">
              <span className="icon-tile" style={{ margin: 0 }}><MessageSquareText size={22} /></span>
              <div>
                <h3 style={{ fontSize: '1.02rem' }}>Which business is this about?</h3>
                <p className="muted" style={{ marginBottom: 10 }}>Pick the business in the form so your message reaches the right team first time.</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {businesses.map((b) => (
                    <Link key={b.id} to={`/businesses/${b.slug}`} className="badge badge-black" style={{ textDecoration: 'none' }}>
                      {b.name}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </Reveal>

          <Reveal delay={120}>
            <div className="card card-pad">
              <h2 style={{ fontSize: '1.3rem' }}>Send a message</h2>
              {sent && (
                <div className="alert alert-success" role="status">
                  <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Thank you — your message has been received. The PSE team will get back to you shortly.</span>
                </div>
              )}
              {error && (
                <div className="alert alert-error" role="alert">
                  {error}
                </div>
              )}
              <form onSubmit={handleSubmit} noValidate={false}>
                <div className="form-grid">
                  <TextField
                    label="Your name"
                    required
                    value={form.name}
                    onChange={set('name')}
                    placeholder="Full name"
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
                </div>
                <SelectField label="Subject" value={form.subject} onChange={set('subject')}>
                  <option>General enquiry</option>
                  {businesses.map((b) => (
                    <option key={b.id} value={`${b.name} enquiry`}>
                      {b.name} enquiry
                    </option>
                  ))}
                  <option>Delivery / logistics</option>
                  <option>Selling on SeedwelHub</option>
                  <option>AI Secretary for my business</option>
                  <option>Partnerships & investments</option>
                  <option>Other</option>
                </SelectField>
                <TextAreaField
                  label="Message"
                  required
                  value={form.body}
                  onChange={set('body')}
                  placeholder="How can PSE Businesses help?"
                  rows={6}
                />
                <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
                  <Send size={16} /> {busy ? 'Sending…' : 'Send message'}
                </button>
                <p className="muted small center" style={{ marginTop: 12, marginBottom: 0 }}>
                  Messages are stored securely and only PSE administrators can read them.
                </p>
              </form>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
