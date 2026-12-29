import {
  useEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { AlertTriangle, X } from 'lucide-react';

/* ------------------------------------------------------------------ images */
export function SafeImg({
  src,
  alt,
  className,
  width,
  height,
}: {
  src?: string;
  alt: string;
  className?: string;
  width?: number;
  height?: number;
}) {
  const [current, setCurrent] = useState(src || '/images/hero.webp');
  useEffect(() => setCurrent(src || '/images/hero.webp'), [src]);
  return (
    <img
      src={current}
      alt={alt}
      className={className}
      width={width}
      height={height}
      loading="lazy"
      decoding="async"
      onError={() => {
        if (current !== '/images/hero.webp') setCurrent('/images/hero.webp');
      }}
    />
  );
}

/* ------------------------------------------------------------------ reveal-on-scroll */
export function Reveal({
  children,
  delay = 0,
  className = '',
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            el.classList.add('in');
            obs.disconnect();
          }
        });
      },
      { threshold: 0.12 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return (
    <div ref={ref} className={`reveal ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ page head */
export function PageHead({
  title,
  sub,
  children,
}: {
  title: string;
  sub?: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub ? <p className="sub">{sub}</p> : null}
      </div>
      {children ? <div className="toolbar-group">{children}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ fields */
export function TextField({
  label,
  hint,
  ...props
}: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="field">
      <label>
        {label} {hint ? <span className="hint">· {hint}</span> : null}
      </label>
      <input {...props} className={props.className || 'input'} />
    </div>
  );
}

export function SelectField({
  label,
  hint,
  children,
  ...props
}: { label: string; hint?: string; children: ReactNode } & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="field">
      <label>
        {label} {hint ? <span className="hint">· {hint}</span> : null}
      </label>
      <select {...props} className={props.className || 'select'}>
        {children}
      </select>
    </div>
  );
}

export function TextAreaField({
  label,
  hint,
  ...props
}: { label: string; hint?: string } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <div className="field">
      <label>
        {label} {hint ? <span className="hint">· {hint}</span> : null}
      </label>
      <textarea {...props} className={props.className || 'textarea'} />
    </div>
  );
}

/* ------------------------------------------------------------------ modal */
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  small = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  small?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${small ? 'small-modal' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      small
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn-primary' : 'btn-dark'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
        <span className="icon-tile red" style={{ margin: 0, width: 44, height: 44, flexShrink: 0 }}>
          <AlertTriangle size={20} />
        </span>
        <p style={{ margin: 0 }}>{message}</p>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ misc */
export function EmptyState({
  icon,
  title,
  message,
  children,
}: {
  icon: ReactNode;
  title: string;
  message: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      {icon}
      <h3>{title}</h3>
      <p style={{ maxWidth: 440, margin: '0 auto 16px' }}>{message}</p>
      {children}
    </div>
  );
}

export function Spinner() {
  return <div className="spinner" aria-label="Loading" />;
}

/* ------------------------------------------------------------------ badges */
export function BusinessStatusBadge({ status }: { status: string }) {
  if (status === 'active') return <span className="badge badge-green">Active</span>;
  if (status === 'coming-soon') return <span className="badge badge-amber">Coming soon</span>;
  return <span className="badge">Paused</span>;
}

export function RoleBadge({ role }: { role: string }) {
  return role === 'admin' ? <span className="badge badge-brand">Admin</span> : <span className="badge">User</span>;
}

export function SubscriptionBadge({ status }: { status: string }) {
  switch (status) {
    case 'active':
      return <span className="badge badge-green">Active</span>;
    case 'trial':
      return <span className="badge badge-amber">Trial</span>;
    case 'past-due':
      return <span className="badge badge-red-soft">Past due</span>;
    default:
      return <span className="badge">Cancelled</span>;
  }
}

export function InvestmentBadge({ status }: { status: string }) {
  switch (status) {
    case 'confirmed':
      return <span className="badge badge-green">Confirmed</span>;
    case 'returned':
      return <span className="badge badge-black">Returned</span>;
    default:
      return <span className="badge badge-amber">Pending</span>;
  }
}

export function TxnTypeBadge({ type }: { type: string }) {
  return type === 'revenue' ? (
    <span className="badge badge-green">Revenue</span>
  ) : (
    <span className="badge badge-red-soft">Expense</span>
  );
}
