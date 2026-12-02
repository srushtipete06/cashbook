import { useEffect, useRef, useSyncExternalStore } from 'react';
import { CircleCheck, Circle, CircleCheckBig, Info, Repeat, TriangleAlert, X } from 'lucide-react';
import { formatCents } from '../lib/money.js';
import { categoryLook } from '../lib/categories.js';
import { dismissToast, useToasts } from '../lib/store.js';

export function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}

/* --------------------------------------------------------------- buttons */

const BTN = {
  primary: 'bg-accent text-accent-fg hover:brightness-110 border border-transparent',
  secondary: 'bg-surface text-fg border border-line hover:border-line-strong hover:bg-surface-2',
  ghost: 'text-fg hover:bg-surface-2 border border-transparent',
  danger: 'bg-neg text-white hover:brightness-110 border border-transparent',
  'danger-ghost': 'text-neg hover:bg-neg/10 border border-transparent',
};

export function Button({ variant = 'secondary', size = 'md', className, children, ...props }) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-[10px] font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none select-none',
        size === 'sm' ? 'h-7 px-2 text-xs' : size === 'icon' ? 'h-8 w-8 text-sm' : 'h-9 px-3 text-sm',
        BTN[variant],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Kbd({ children }) {
  return (
    <kbd className="ml-1 hidden rounded border border-current/30 px-1 text-[10px] leading-4 opacity-70 sm:inline">
      {children}
    </kbd>
  );
}

/* ---------------------------------------------------------------- inputs */

export function Field({ label, hint, error, children, className }) {
  return (
    <label className={cx('block', className)}>
      {label && <span className="mb-1 block text-xs font-medium text-muted">{label}</span>}
      {children}
      {error ? (
        <span className="mt-1 block text-xs text-neg">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-muted">{hint}</span>
      ) : null}
    </label>
  );
}

const inputCls =
  'w-full h-9 rounded-[10px] border border-line bg-surface px-2.5 text-sm text-fg placeholder:text-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25';

// Let a caller's width class (w-40, w-48 …) replace the default full width.
function withWidth(base, className) {
  return /(^|\s)(w-|min-w-|max-w-|flex-1)/.test(className || '') ? base.replace('w-full ', '') : base;
}

export function Input({ className, ...props }) {
  return <input className={cx(withWidth(inputCls, className), className)} {...props} />;
}

export function Select({ className, children, ...props }) {
  return (
    <select className={cx(withWidth(inputCls, className), 'pr-7', className)} {...props}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...props }) {
  return <textarea className={cx(inputCls, 'h-auto min-h-16 py-2', className)} {...props} />;
}

export function Toggle({ checked, onChange, label, description }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-1">
      <span>
        <span className="block text-sm">{label}</span>
        {description && <span className="block text-xs text-muted">{description}</span>}
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="h-5 w-9 rounded-full border border-line-strong bg-surface-2 transition-colors peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent/40" />
        <span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-muted transition-transform peer-checked:translate-x-4 peer-checked:bg-accent-fg" />
      </span>
    </label>
  );
}

export function Segmented({ value, onChange, options, size = 'md' }) {
  return (
    <div className="inline-flex rounded-md border border-line bg-surface-2 p-0.5" role="radiogroup">
      {options.map((o) => {
        const v = typeof o === 'object' ? o.value : o;
        const l = typeof o === 'object' ? o.label : o;
        const active = v === value;
        return (
          <button
            key={String(v)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(v)}
            className={cx(
              'rounded px-2.5 font-medium transition-colors',
              size === 'sm' ? 'h-6 text-xs' : 'h-7 text-xs sm:text-sm',
              active ? 'bg-surface text-fg shadow-sm ring-1 ring-line' : 'text-muted hover:text-fg'
            )}
          >
            {l}
          </button>
        );
      })}
    </div>
  );
}

export function Checkbox({ checked, indeterminate, onChange, label, className }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = Boolean(indeterminate);
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      onClick={(e) => e.stopPropagation()}
      className={cx('h-4 w-4 cursor-pointer rounded border-line-strong accent-[var(--c-accent)]', className)}
    />
  );
}

/* ----------------------------------------------------------------- money */

export function Money({ cents, currency, className, colored = false, sign = false }) {
  return (
    <span
      className={cx(
        'num',
        colored && cents < 0 && 'text-neg',
        colored && cents > 0 && 'text-pos',
        !colored && cents < 0 && 'text-neg',
        className
      )}
    >
      {formatCents(cents, currency, { sign })}
    </span>
  );
}

/* ---------------------------------------------------------------- status */

export function StatusChip({ status, onClick, projected, compact }) {
  if (projected) {
    return (
      <span className="inline-flex h-6 items-center gap-1 rounded-full border border-dashed border-line-strong px-2 text-[11px] font-medium text-muted">
        <Repeat size={11} />
        {!compact && 'Scheduled'}
      </span>
    );
  }
  const styles = {
    Uncleared: 'border-line-strong text-muted hover:border-cleared hover:text-cleared',
    Cleared: 'border-cleared bg-cleared/12 text-cleared',
    Reconciled: 'border-reconciled bg-reconciled/12 text-reconciled',
  };
  const Icon = status === 'Reconciled' ? CircleCheckBig : status === 'Cleared' ? CircleCheck : Circle;
  const letter = status === 'Reconciled' ? 'R' : status === 'Cleared' ? 'C' : '';
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      title={`${status} — click to change`}
      aria-label={`Status ${status}. Click to change.`}
      className={cx(
        'inline-flex h-6 items-center gap-1 rounded-full border px-2 text-[11px] font-semibold transition-colors',
        styles[status]
      )}
    >
      <Icon size={12} />
      {compact ? letter : status}
    </button>
  );
}

export function nextStatus(status) {
  return status === 'Uncleared' ? 'Cleared' : status === 'Cleared' ? 'Reconciled' : 'Uncleared';
}

/* ----------------------------------------------------------------- modal */

const modalStack = [];
let modalSeq = 0;

export function isModalOpen() {
  return modalStack.length > 0;
}

export function Modal({ title, onClose, children, footer, width = 'max-w-lg' }) {
  const panelRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const id = ++modalSeq;
    modalStack.push(id);
    const onKey = (e) => {
      if (e.key === 'Escape' && modalStack[modalStack.length - 1] === id) {
        e.stopPropagation();
        e.preventDefault();
        closeRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    const prev = document.activeElement;
    const panel = panelRef.current;
    const first =
      panel?.querySelector('[data-autofocus]') ||
      panel?.querySelector('.modal-body input:not([type=hidden]):not([disabled]), .modal-body select, .modal-body textarea') ||
      panel?.querySelector('.modal-footer button');
    first?.focus();
    return () => {
      window.removeEventListener('keydown', onKey, true);
      const i = modalStack.indexOf(id);
      if (i >= 0) modalStack.splice(i, 1);
      if (prev && prev.focus) prev.focus();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/45 backdrop-blur-[1px]" onClick={onClose} />
      <div
        ref={panelRef}
        className={cx(
          'animate-sheet relative flex max-h-[92vh] w-full flex-col rounded-t-xl border border-line bg-surface shadow-2xl sm:rounded-xl',
          width
        )}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="rounded p-1 text-muted hover:bg-surface-2 hover:text-fg" aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body scrollbar-thin flex-1 overflow-y-auto px-4 py-4">{children}</div>
        {footer && <div className="modal-footer flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}

/* ------------------------------------------------- promise-based confirm */

let confirmState = null;
const confirmListeners = new Set();

function setConfirm(v) {
  confirmState = v;
  confirmListeners.forEach((l) => l());
}

/**
 * confirmDialog({ title, message, choices: [{ label, value, variant }] }) -> Promise<value | null>
 */
export function confirmDialog({ title, message, choices, confirmLabel = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    setConfirm({
      title,
      message,
      choices: choices || [{ label: confirmLabel, value: true, variant: danger ? 'danger' : 'primary' }],
      resolve,
    });
  });
}

export function ConfirmHost() {
  const c = useSyncExternalStore(
    (fn) => {
      confirmListeners.add(fn);
      return () => confirmListeners.delete(fn);
    },
    () => confirmState
  );
  if (!c) return null;
  const close = (v) => {
    setConfirm(null);
    c.resolve(v);
  };
  return (
    <Modal
      title={c.title}
      onClose={() => close(null)}
      width="max-w-md"
      footer={
        <>
          <Button variant="ghost" onClick={() => close(null)} className="mr-auto">
            Cancel
          </Button>
          {c.choices.map((ch) => (
            <Button key={String(ch.value)} variant={ch.variant || 'secondary'} onClick={() => close(ch.value)}>
              {ch.label}
            </Button>
          ))}
        </>
      }
    >
      <div className="text-sm leading-relaxed text-fg/90">{c.message}</div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- toasts */

export function Toasts() {
  const list = useToasts();
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(0.75rem+env(safe-area-inset-top))] z-[60] flex flex-col items-center gap-2 px-4 sm:top-auto sm:bottom-6 sm:items-end">
      {list.map((t) => {
        const Icon = t.kind === 'error' ? TriangleAlert : t.kind === 'success' ? CircleCheck : Info;
        return (
          <div
            key={t.id}
            role="status"
            className={cx(
              'animate-sheet pointer-events-auto flex max-w-sm items-start gap-2 rounded-lg border bg-surface px-3 py-2 text-sm shadow-lg',
              t.kind === 'error' ? 'border-neg' : t.kind === 'success' ? 'border-pos' : 'border-line'
            )}
          >
            <Icon size={16} className={cx('mt-0.5 shrink-0', t.kind === 'error' ? 'text-neg' : t.kind === 'success' ? 'text-pos' : 'text-accent')} />
            <span className="flex-1">{t.message}</span>
            <button type="button" className="text-muted hover:text-fg" onClick={() => dismissToast(t.id)} aria-label="Dismiss">
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/* ----------------------------------------------------------------- misc */

export function Card({ className, children, ...props }) {
  return (
    <div className={cx('rounded-2xl border border-line bg-surface', className)} {...props}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, right }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <h2 className="font-display text-lg font-semibold leading-tight text-fg">{children}</h2>
      {right}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {Icon && (
        <div className="mb-3 rounded-full border border-line bg-surface-2 p-3 text-muted">
          <Icon size={22} />
        </div>
      )}
      <h3 className="text-sm font-semibold">{title}</h3>
      {children && <p className="mt-1 max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Round emoji badge for a transaction's category, tinted with a rupee-note colour. */
export function CategoryAvatar({ category, payee, amountCents, isTransfer, size = 'md', className }) {
  const { emoji, color } = categoryLook(category, { payee, amountCents, isTransfer });
  const dim = size === 'lg' ? 'h-11 w-11 text-xl' : size === 'sm' ? 'h-7 w-7 text-sm' : 'h-9 w-9 text-base';
  return (
    <span
      aria-hidden="true"
      className={cx('inline-flex shrink-0 items-center justify-center rounded-full', dim, className)}
      style={{ background: `color-mix(in srgb, var(--${color}) 24%, transparent)` }}
    >
      {emoji}
    </span>
  );
}
