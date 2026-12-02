import { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { Button, Field, Input, Modal } from './ui.jsx';
import { closeModal } from '../lib/hooks.js';

/**
 * Password prompt used for encrypting (mode="set", asks twice) and decrypting (mode="enter").
 * onSubmit(password) may be async and may throw; the error is shown in place.
 */
export default function PasswordModal({ mode = 'enter', title, description, onSubmit }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e?.preventDefault();
    if (mode === 'set') {
      if (pw.length < 8) return setError('Use at least 8 characters.');
      if (pw !== pw2) return setError('The two passwords do not match.');
    } else if (!pw) return setError('Enter the password.');
    setBusy(true);
    setError('');
    try {
      await onSubmit(pw);
      closeModal();
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={title}
      onClose={closeModal}
      width="max-w-md"
      footer={
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={closeModal}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={busy}>
            <Lock size={14} /> {busy ? 'Working…' : mode === 'set' ? 'Encrypt & download' : 'Decrypt'}
          </Button>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        {description && <p className="text-sm text-muted">{description}</p>}
        <Field label="Password">
          <div className="relative">
            <Input data-autofocus type={show ? 'text' : 'password'} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete={mode === 'set' ? 'new-password' : 'current-password'} className="pr-9" />
            <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-fg" aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </Field>
        {mode === 'set' && (
          <Field label="Confirm password" hint="There is no way to recover this password. Without it the backup cannot be opened.">
            <Input type={show ? 'text' : 'password'} value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
          </Field>
        )}
        {error && <p className="text-sm text-neg">{error}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
